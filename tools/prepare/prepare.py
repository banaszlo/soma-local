"""Prepare a single trusted local MR exam. Output still contains private data."""

import argparse
import logging
import os
import sys
import warnings
from collections import Counter
from contextlib import ExitStack
from io import BytesIO
from math import isfinite
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZIP_STORED, BadZipFile, ZipFile

from PIL import features
from pydicom import dcmread
from pydicom.uid import (
    ExplicitVRBigEndian, ExplicitVRLittleEndian, ImplicitVRLittleEndian,
    JPEG2000Lossless, MRImageStorage,
)

MIB = 1024**2
NATIVE = {ExplicitVRBigEndian, ExplicitVRLittleEndian, ImplicitVRLittleEndian}


class Stop(Exception):
    """Only user-safe messages without filenames or metadata."""


def inputs(source, skipped):
    if source.is_dir():
        def fail(exc):
            raise exc

        for root, _, names in os.walk(source, onerror=fail):
            for name in sorted(names):
                path = Path(root) / name
                if path.is_symlink() or not path.is_file():
                    skipped["links or special files"] += 1
                    continue
                yield path.stat().st_size, lambda path=path: path.open("rb")
    else:
        with ZipFile(source) as archive:
            for entry in archive.infolist():
                if entry.is_dir():
                    continue
                if entry.flag_bits & 1 or entry.compress_type not in (ZIP_STORED, ZIP_DEFLATED):
                    raise Stop("Use an unencrypted ZIP with stored or deflated entries.")
                # Never extract input members or use their names as output paths.
                yield entry.file_size, lambda entry=entry: archive.open(entry)


def convert(data, identity, seen, skipped):
    if data[128:132] != b"DICM":
        skipped["non-Part 10 files"] += 1
        return
    ds = dcmread(BytesIO(data))
    if ds.get("Modality") != "MR":
        skipped["non-MR files"] += 1
        return
    if not all(ds.get(key) and ds.get(key).is_valid for key in
               ("StudyInstanceUID", "SeriesInstanceUID", "SOPInstanceUID")):
        raise Stop("An MR file has missing or invalid identification fields.")
    for key in ("StudyInstanceUID", "PatientID", "PatientName", "PatientBirthDate"):
        value = str(ds.get(key) or "").strip().upper()
        if value and identity.setdefault(key, value) != value:
            raise Stop("Multiple studies or conflicting patient details. Choose one exam.")
    if ds.SOPInstanceUID in seen:
        skipped["duplicate images"] += 1
        return
    if (ds.get("SOPClassUID") != MRImageStorage or ds.get("NumberOfFrames", 1) != 1
            or ds.get("SamplesPerPixel") != 1
            or ds.get("PhotometricInterpretation") not in ("MONOCHROME1", "MONOCHROME2")
            or ds.get("BitsAllocated") not in (8, 16)
            or any(key in ds for key in ("ModalityLUTSequence", "SharedFunctionalGroupsSequence",
                                        "PerFrameFunctionalGroupsSequence"))):
        skipped["unsupported MR image types"] += 1
        return
    if not (0 < ds.Rows <= 4096 and 0 < ds.Columns <= 4096
            and 0 < ds.BitsStored <= ds.BitsAllocated and ds.HighBit == ds.BitsStored - 1
            and ds.PixelRepresentation in (0, 1)):
        raise Stop("Invalid or unsupported MR image dimensions or bit depth.")

    syntax = ds.file_meta.TransferSyntaxUID
    if syntax == JPEG2000Lossless:
        if not features.check("jpg_2000"):
            raise Stop("Install a Pillow build with JPEG 2000 support.")
        ds.decompress(decoding_plugin="pillow", generate_instance_uid=False)
        buf = BytesIO()
        ds.save_as(buf, enforce_file_format=True)
        data = buf.getvalue()
    elif syntax not in NATIVE:
        skipped["unsupported MR compression"] += 1
        return

    pixels = ds.Rows * ds.Columns
    size = pixels * (ds.BitsAllocated // 8)
    if len(ds.PixelData) != size + size % 2 or len(data) > 64 * MIB:
        raise Stop("Unexpected MR image length or file larger than 64 MiB after decoding.")
    slope, intercept = ds.get("RescaleSlope", 1), ds.get("RescaleIntercept", 0)
    if not (isfinite(slope) and slope and isfinite(intercept)):
        raise Stop("Invalid pixel scaling in an MR image.")
    if slope != 1 or intercept != 0:
        size = pixels * 4
    seen.add(ds.SOPInstanceUID)
    return ds.SeriesInstanceUID, size, data


def prepare(source, dest):
    if source.is_symlink() or not (source.is_dir() or source.is_file()):
        raise Stop("Choose an existing folder or ZIP, not a link.")
    if dest.exists() or dest.is_symlink():
        raise Stop("Output already exists. Choose a new folder name.")
    if source.is_dir() and source.resolve() in dest.resolve().parents:
        raise Stop("Choose an output location outside the source folder.")
    skipped, sizes, expanded, counts = Counter(), Counter(), Counter(), Counter()
    identity, seen, archives = {}, set(), {}
    total = 0
    with TemporaryDirectory(dir=dest.parent) as tmp:
        with ExitStack() as stack:
            for i, (length, opener) in enumerate(inputs(source, skipped), 1):
                total += length
                if i > 20000 or total > 8 * 1024 * MIB:
                    raise Stop("Input exceeds 20,000 files or 8 GiB. Choose a smaller folder.")
                if length > 64 * MIB:
                    skipped["files over 64 MiB"] += 1
                    continue
                with opener() as stream:
                    data = stream.read(length + 1)
                if len(data) != length:
                    raise Stop("The input changed or is incomplete.")
                result = convert(data, identity, seen, skipped)
                if not result:
                    continue
                key, size, image = result
                if key not in archives:
                    name = f"series-{len(archives)+1:03}.zip"
                    archive = ZipFile(Path(tmp) / name, "x", ZIP_DEFLATED, compresslevel=1)
                    archives[key] = stack.enter_context(archive)
                sizes[key] += size
                expanded[key] += len(image)
                counts[key] += 1
                # Leave room for the archive directory and deflate overhead.
                if sizes[key] > 384 * MIB or expanded[key] > 2044 * MIB:
                    raise Stop("A series exceeds the viewer's memory limit. Choose fewer slices.")
                archives[key].writestr(f"{counts[key]:05}.dcm", image)
                del image, result, data
        for reason, count in sorted(skipped.items()):
            print(f"Skipped {count} {reason}.")
        if not archives:
            raise Stop("No supported images found.")
        dest.mkdir(mode=0o700)
        for path in Path(tmp).iterdir():
            path.rename(dest / path.name)
    for i, count in enumerate(counts.values(), 1):
        print(f"series-{i:03}.zip  {count} images")
    print("Private output. Verify the patient and slice counts before viewing.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    # Third-party parser warnings and exception strings can contain patient details.
    logging.disable(logging.CRITICAL)
    warnings.simplefilter("ignore")
    try:
        prepare(args.source, args.output)
    except Stop as exc:
        sys.exit(str(exc))
    except (OSError, BadZipFile):
        sys.exit("Cannot read the input or write the output. Check ZIP integrity, permissions and free space.")
    except Exception:
        sys.exit("Could not read or decode a DICOM image. Check the original export.")


if __name__ == "__main__":
    main()
