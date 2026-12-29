"""Generate all images in temporary local storage, with no patient records."""

import subprocess
import sys
import unittest
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from zipfile import ZipFile

import numpy as np
from PIL import Image
from pydicom import dcmread
from pydicom.dataset import FileDataset, FileMetaDataset
from pydicom.encaps import encapsulate
from pydicom.uid import (
    ExplicitVRLittleEndian, JPEG2000Lossless, MRImageStorage, generate_uid,
)
import prepare

PIXELS = np.arange(64 * 64, dtype=np.uint16).reshape(64, 64) * 16


def synthetic(study, series, compressed=False, **fields):
    meta = FileMetaDataset()
    meta.TransferSyntaxUID = JPEG2000Lossless if compressed else ExplicitVRLittleEndian
    ds = FileDataset(None, {}, file_meta=meta, preamble=bytes(128))
    ds.StudyInstanceUID = study
    ds.SeriesInstanceUID = series
    ds.SOPInstanceUID = generate_uid()
    ds.SOPClassUID = MRImageStorage
    ds.Modality = "MR"
    ds.PhotometricInterpretation = "MONOCHROME2"
    ds.Rows, ds.Columns = PIXELS.shape
    ds.SamplesPerPixel = 1
    ds.BitsStored = ds.BitsAllocated = 16
    ds.HighBit = 15
    ds.PixelRepresentation = 0
    ds.RescaleIntercept = -7
    ds.RescaleSlope = 2
    ds.PixelSpacing = [1, 1]
    ds.ImageOrientationPatient = [1, 0, 0, 0, 1, 0]
    if compressed:
        frame = BytesIO()
        Image.fromarray(PIXELS).save(frame, "JPEG2000", no_jp2=True, irreversible=False)
        ds.PixelData = encapsulate([frame.getvalue()])
    else:
        ds.PixelData = PIXELS.tobytes()
    for key, value in fields.items():
        setattr(ds, key, value)
    result = BytesIO()
    ds.save_as(result, enforce_file_format=True)
    return result.getvalue()


class PrepareTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.source = self.root / "source"
        self.source.mkdir()
        self.output = self.root / "output"
        self.ids = (generate_uid(), generate_uid())

    def invoke(self, source=None, output=None, success=True):
        result = subprocess.run(
            [sys.executable, Path(__file__).with_name("prepare.py"),
             source or self.source, output or self.output],
            capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 0 if success else 1, result.stderr)
        self.assertNotIn(str(self.root), result.stdout + result.stderr)
        return result.stdout + result.stderr

    def test_lossless_zip(self):
        src = self.root / "test.zip"
        data = synthetic(*self.ids, compressed=True)
        with ZipFile(src, "w") as archive:
            archive.writestr("../../escaped", data)
            archive.writestr("duplicate", data)
        self.assertIn("duplicate", self.invoke(src))
        self.assertFalse((self.root / "escaped").exists())
        with ZipFile(self.output / "series-001.zip") as archive:
            self.assertEqual(archive.namelist(), ["00001.dcm"])
            result = dcmread(BytesIO(archive.read("00001.dcm")))
        self.assertEqual(result.file_meta.TransferSyntaxUID, ExplicitVRLittleEndian)
        self.assertEqual(result.SOPInstanceUID, dcmread(BytesIO(data)).SOPInstanceUID)
        self.assertEqual(result.RescaleIntercept, -7)
        np.testing.assert_array_equal(result.pixel_array, PIXELS)

    def test_folder_and_skips(self):
        sub = self.source / "disc"
        sub.mkdir()
        (sub / "A").write_bytes(synthetic(*self.ids))
        (sub / "B").write_bytes(synthetic(self.ids[0], generate_uid()))
        (sub / "C").write_bytes(synthetic(*self.ids, PhotometricInterpretation="RGB"))
        (sub / "D").write_bytes(b"other")
        (sub / "link").symlink_to(sub / "A")
        messages = self.invoke()
        for word in ("unsupported", "non-Part", "links"):
            self.assertIn(word, messages)
        self.assertEqual(len(list(self.output.glob("*.zip"))), 2)
        with ZipFile(self.output / "series-001.zip") as archive:
            self.assertEqual(archive.read("00001.dcm"), (sub / "A").read_bytes())

    def test_conflicts(self):
        (self.source / "A").write_bytes(synthetic(*self.ids, PatientID=generate_uid()))
        for study, value in ((generate_uid(), ""), (self.ids[0], generate_uid())):
            (self.source / "B").write_bytes(synthetic(study, generate_uid(), PatientID=value))
            self.assertIn("conflicting", self.invoke(success=False))
            self.assertFalse(self.output.exists())

    def test_limit_and_permissions(self):
        for i in range(7):
            (self.source / str(i)).write_bytes(synthetic(*self.ids))
        with patch.object(prepare, "MIB", 256):
            with self.assertRaisesRegex(prepare.Stop, "memory limit"):
                prepare.prepare(self.source, self.output)
        self.assertFalse(self.output.exists())
        with patch.object(Path, "open", side_effect=PermissionError):
            with self.assertRaises(PermissionError):
                prepare.prepare(self.source, self.output)
        self.assertFalse(self.output.exists())

    def test_bad_input_and_no_overwrite(self):
        self.invoke(source=self.root / "missing", success=False)
        self.invoke(success=False)
        self.invoke(output=self.source / "inside", success=False)
        (self.source / "A").write_bytes(synthetic(*self.ids)[:-8])
        self.invoke(success=False)
        self.assertFalse(self.output.exists())
        self.output.write_bytes(b"reserved")
        self.invoke(success=False)
        self.assertEqual(self.output.read_bytes(), b"reserved")
        broken = self.root / "broken.zip"
        broken.write_bytes(b"PK")
        self.invoke(source=broken, output=self.root / "new", success=False)


if __name__ == "__main__":
    unittest.main()
