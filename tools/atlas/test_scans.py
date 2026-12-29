"""Use only mathematical test images. No scan exports or personal metadata."""

import unittest
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np
from pydicom import dcmread
from pydicom.encaps import encapsulate
from pydicom.uid import JPEG2000Lossless, generate_uid

if __package__:
    from . import scans
else:
    import scans


EXAMPLE = Path(__file__).resolve().parents[2] / "dist" / "example.zip"


def image(**fields):
    with ZipFile(EXAMPLE) as z:
        ds = dcmread(BytesIO(z.read(z.namelist()[0])))
    ds.SOPInstanceUID = generate_uid()
    ds.Rows, ds.Columns = 2, 3
    ds.PixelData = np.arange(6, dtype="<u2").tobytes()
    for key, value in fields.items():
        if value is None:
            del ds[key]
        else:
            setattr(ds, key, value)
    if "PixelData" in fields and ds.PixelData == b"compressed":
        ds.file_meta.TransferSyntaxUID = JPEG2000Lossless
        ds.PixelData = encapsulate([b"pretend JPEG 2000"])
    out = BytesIO()
    ds.save_as(out, enforce_file_format=True)
    return out.getvalue()


class ScanTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / "exams"
        self.root.mkdir()

    def load(self):
        return scans.load_scans(self.root)

    def test_examples(self):
        folder = self.root / "sample"
        folder.mkdir()
        (folder / "test.zip").write_bytes(EXAMPLE.read_bytes())
        series, messages = self.load()
        self.assertEqual([s["id"] for s in series], ["S001", "S002", "S003"])
        self.assertEqual([s["date"] for s in series], ["2022-05-04", "2024-05-04", "2026-05-04"])
        for s in series:
            self.assertEqual((s["plane"], s["description"], s["number"]), ("Axial", "T2", "1"))
            self.assertEqual(s["pixels"].shape, (48, 240, 240))
            self.assertFalse(s["inverted"])
            self.assertEqual(s["instances"], list(range(1, 49)))
            self.assertGreater(s["pixels"][24, 124, 82], 2200)
            np.testing.assert_allclose(s["affine"] @ [24, 124, 82, 1], [-37.5, 4.5, 0, 1], atol=1e-10)
        self.assertNotIn("PHANTOM", str(messages))

    def test_orientation_and_private_metadata(self):
        for i in [2, 0, 1]:
            (self.root / str(i)).write_bytes(image(
                InstanceNumber=12-i, SeriesNumber=4,
                ImageOrientationPatient=[0, 1, 0, 0, 0, -1],
                ImagePositionPatient=[40-i*3.6, 5, 12], PixelSpacing=[.5, .25],
                RescaleSlope=2, RescaleIntercept=-10,
                PhotometricInterpretation="MONOCHROME1",
                SeriesDescription="T1W PRIVATE LABEL", PatientID="PRIVATE"))
        (s,), _ = self.load()
        self.assertEqual((s["plane"], s["number"], s["description"]), ("Sagittal", "4", "T1W"))
        self.assertEqual(s["instances"], [12, 11, 10])
        self.assertTrue(s["inverted"])
        np.testing.assert_allclose(s["affine"] @ [1, 1, 2, 1], [36.4, 5.5, 11.5, 1])
        np.testing.assert_array_equal(s["pixels"][1], [[-10, -8, -6], [-4, -2, 0]])
        self.assertNotIn("PRIVATE", str(s))

    def test_series_separation_and_incomplete_geometry(self):
        for i, z in enumerate([0, 3.6, 3.6, 7.2]):
            (self.root / str(i)).write_bytes(image(InstanceNumber=i, ImagePositionPatient=[0, 0, z]))
        (self.root / "other").write_bytes(image(SeriesInstanceUID=generate_uid(), InstanceNumber=None))
        (self.root / "other-echo").write_bytes(image(EchoNumbers=2))
        series, messages = self.load()
        self.assertEqual(sorted(len(s["instances"]) for s in series), [1, 1, 4])
        self.assertTrue(all(s["affine"] is None for s in series))
        self.assertTrue(any("3D" in m for m in messages))
        self.assertIn([None], [s["instances"] for s in series])

    def test_identity_across_hospitals(self):
        identity = dict(PatientName="SYNTHETIC^TEST", PatientBirthDate="19700101")
        (self.root / "one").write_bytes(image(**identity))
        for changed in ({"PatientName": "OTHER"}, {"PatientBirthDate": "19700104"}, {"PatientName": ""}):
            (self.root / "two").write_bytes(image(StudyInstanceUID=generate_uid(), PatientID="OTHER",
                                                   **(identity | changed)))
            with self.assertRaisesRegex(ValueError, "patient"):
                self.load()
        (self.root / "two").write_bytes(image(StudyInstanceUID=generate_uid(), PatientID="OTHER", **identity))
        self.assertEqual(len(self.load()[0]), 2)

    def test_repeated_acquisitions_and_missing_slices(self):
        for acquisition in (1, 2):
            for i in range(3):
                (self.root / f"{acquisition}-{i}").write_bytes(image(
                    AcquisitionNumber=acquisition, InstanceNumber=4-i,
                    ImagePositionPatient=[0, 0, acquisition*3.6*i]))
        stacks, messages = self.load()
        self.assertEqual(len(stacks), 2)
        self.assertIsNotNone(stacks[0]["affine"])
        # Every other plane is missing. Do not invent a stack at twice the spacing.
        self.assertIsNone(stacks[1]["affine"])
        self.assertTrue(any("S002" in m for m in messages))

    def test_unknown_dates_and_conflicts(self):
        (self.root / "one").write_bytes(image(StudyDate=None, FrameOfReferenceUID=None))
        (s,), warnings = self.load()
        self.assertEqual((s["date"], s["frame"]), ("", ""))
        self.assertIn("no study date", str(warnings))
        (self.root / "two").write_bytes(image(StudyDate="20210320"))
        (self.root / "three").write_bytes(image(StudyDate="20210321"))
        with self.assertRaisesRegex(ValueError, "Conflicting dates"):
            self.load()

    def test_duplicate_and_conflict(self):
        uid = generate_uid()
        one = image(SOPInstanceUID=uid)
        (self.root / "one").write_bytes(one)
        (self.root / "two").write_bytes(one)
        self.assertIn("duplicate", str(self.load()[1]))
        (self.root / "two").write_bytes(image(SOPInstanceUID=uid, InstanceNumber=111))
        with self.assertRaisesRegex(ValueError, "same image"):
            self.load()
        (self.root / "two").write_bytes(image(PatientID="OTHER"))
        with self.assertRaisesRegex(ValueError, "patient"):
            self.load()

    def test_skipped_and_unsafe_input(self):
        path = self.root / "private.zip"
        with ZipFile(path, "w", ZIP_DEFLATED) as z:
            z.writestr("../../escaped", image())
            z.writestr("text", b"unrelated")
            z.writestr("compressed", image(PixelData=b"compressed"))
        (self.root / "file-link").symlink_to(path)
        (self.root / "dir-link").symlink_to(self.root)
        series, messages = self.load()
        self.assertEqual(len(series), 1)
        self.assertIn("compressed", str(messages))
        self.assertIn("links", str(messages))
        self.assertNotIn("private", str(messages))
        self.assertFalse((self.root.parent / "escaped").exists())
        path.write_bytes(b"PK\x03\x04broken")
        with self.assertRaisesRegex(ValueError, "integrity"):
            self.load()

    def test_bad_input_and_limits(self):
        with self.assertRaisesRegex(ValueError, "existing"):
            scans.load_scans(self.root / "missing")
        with self.assertRaisesRegex(ValueError, "No supported"):
            self.load()
        path = self.root / "file"
        path.write_bytes(image()[:-3])
        with self.assertRaises(ValueError):
            self.load()
        path.write_bytes(image())
        with patch.object(Path, "open", side_effect=PermissionError("PRIVATE")):
            with self.assertRaisesRegex(ValueError, "permissions") as problem:
                self.load()
            self.assertNotIn("PRIVATE", str(problem.exception))
        with patch.object(scans, "MAX_PIXELS", 8):
            with self.assertRaisesRegex(ValueError, "pixels"):
                self.load()


if __name__ == "__main__":
    unittest.main()
