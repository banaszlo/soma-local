"""Read trusted, private MRI exports. Nothing is written or sent anywhere."""

import logging
import os
import re
import warnings
from collections import Counter, defaultdict
from datetime import date
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

import numpy as np
from pydicom import dcmread
from pydicom.filereader import read_dataset
from pydicom.uid import (
    ExplicitVRBigEndian, ExplicitVRLittleEndian, ImplicitVRLittleEndian, MRImageStorage,
)

MIB = 1024 ** 2
MAX_PIXELS = 2048 * MIB
NATIVE = {ExplicitVRBigEndian, ExplicitVRLittleEndian, ImplicitVRLittleEndian}


class ScanError(ValueError):
    """Only these messages are safe for the console."""


def _inputs(folder, skipped):
    if folder.is_symlink() or not folder.is_dir():
        raise ScanError("Choose an existing scan folder, not a link.")
    count = total = 0

    def check(size):
        nonlocal count, total
        count += 1
        total += size
        if count > 20000 or total > 8192 * MIB:
            raise ScanError("Choose fewer files. The limit is 20,000 files or 8 GiB expanded.")
        if size > 64 * MIB:
            skipped["files larger than 64 MiB"] += 1
            return False
        return True

    def read(stream, size):
        data = stream.read(size + 1)
        if len(data) != size:
            raise ScanError("An input changed or is incomplete.")
        return data

    def fail(error):
        raise error

    for root, dirs, names in os.walk(folder, onerror=fail):
        dirs.sort()
        for name in dirs.copy():
            if (Path(root) / name).is_symlink():
                dirs.remove(name)
                skipped["linked folders"] += 1
        for name in sorted(names):
            path = Path(root) / name
            if path.is_symlink() or not path.is_file():
                skipped["links or special files"] += 1
                continue
            size = path.stat().st_size
            with path.open("rb") as stream:
                marker = stream.read(4)
                stream.seek(0)
                if path.suffix.lower() == ".zip" or marker in (b"PK\x03\x04", b"PK\x05\x06"):
                    if size > 8192 * MIB:
                        raise ScanError("Choose a ZIP smaller than 8 GiB.")
                    with ZipFile(stream) as archive:
                        for item in archive.infolist():
                            if item.is_dir():
                                continue
                            if item.flag_bits & 1 or item.compress_type not in (ZIP_STORED, ZIP_DEFLATED):
                                raise ScanError("Use an unencrypted ZIP with stored or deflated entries.")
                            if check(item.file_size):
                                # Read to the end for ZIP integrity checks. Never extract paths.
                                with archive.open(item) as member:
                                    yield read(member, item.file_size)
                elif check(size):
                    yield read(stream, size)


def _date(value):
    raw = str(value or "")
    if not raw:
        return ""
    if not re.fullmatch(r"[0-9]{8}", raw):
        raise ScanError("Check the date fields in the original MRI export.")
    return date(int(raw[:4]), int(raw[4:6]), int(raw[6:])).isoformat()


def _identity(ds):
    name = " ".join(str(ds.get("PatientName") or "").upper().replace("^", " ").split())
    return str(ds.get("PatientID") or "").strip().upper(), name, _date(ds.get("PatientBirthDate"))


def _check_people(identities, messages):
    by_id = defaultdict(set)
    names, births = set(), set()
    for study, entries in identities.items():
        for identity, name, birth in entries:
            if name:
                names.add(name)
            if birth:
                births.add(birth)
            if identity:
                by_id[identity].add(study)
    if len(names) > 1 or len(births) > 1:
        raise ScanError("Conflicting patient details. Choose studies for one person.")
    # Hospitals can assign different IDs. Each distinct identity must be linked
    # by the same full pair of name and date of birth in that study.
    if any(len({pid for pid, _, _ in group if pid}) > 1 for group in identities.values()):
        raise ScanError("Conflicting patient IDs within a study.")
    same_id = len(by_id) == 1 and len(next(iter(by_id.values()))) == len(identities)
    complete = all(name and birth for entries in identities.values() for _, name, birth in entries)
    if len(identities) > 1 and not (same_id or complete):
        raise ScanError("No matching patient ID or full name and birth date across studies. Verify the exports.")
    if not complete or not same_id:
        messages.append("Incomplete or different patient details. Check all dates and images belong to one person.")


def _label(ds):
    # Do not copy free-form DICOM text or patient identifiers into the AI inventory.
    tokens = set(re.findall(r"[A-Z0-9]+", str(ds.get("SeriesDescription") or "").upper()))
    allowed = ("FLAIR", "STIR", "DWI", "ADC", "SWI", "MRCP", "MPRAGE", "PD", "T1", "T2",
               "T1W", "T2W", "T1WI", "T2WI", "DIXON", "WATER", "FAT")
    return " ".join(name for name in allowed if name in tokens) or "MR"


def _vector(ds, field, size):
    values = np.asarray(ds.get(field), dtype=float)
    if values.shape == (size,) and np.all(np.isfinite(values)):
        return tuple(float(x) for x in values)
    return None


def _assemble(rows, direction, spacing, step):
    # DICOM's first direction follows increasing *column* indices. PixelSpacing
    # lists row spacing first. The array and the affine both use [slice, row, col].
    rows.sort(key=lambda r: (r[0] is None, r[0], r[1]))
    plane, affine = "Unknown", None
    if direction:
        col, row = np.reshape(direction, (2, 3))
        axes = np.array([col, row])
        if np.allclose(axes @ axes.T, np.eye(2), atol=0.001):
            normal = np.cross(col, row)
            normal /= np.linalg.norm(normal)
            axis = int(np.argmax(abs(normal)))
            plane = ("Sagittal", "Coronal", "Axial")[axis] if abs(normal[axis]) > .97 else "Oblique"
            if all(r[2] is not None for r in rows):
                rows.sort(key=lambda r: np.dot(r[2], normal))
                if len(rows) >= 3 and spacing and min(spacing) > 0 and max(spacing) <= 100:
                    pos = np.array([r[2] for r in rows])
                    dz = np.dot(pos[-1] - pos[0], normal) / (len(rows)-1)
                    expected = pos[0] + np.arange(len(rows))[:, None] * dz * normal
                    tolerance = min(.25, .05*dz)
                    if (.01 < dz < 100 and (step is None or abs(step-dz) < tolerance)
                            and np.all(np.linalg.norm(pos-expected, axis=1) < tolerance)):
                        affine = np.eye(4)
                        affine[:3] = np.column_stack((normal*dz, row*spacing[0], col*spacing[1], pos[0]))
    pixels = np.empty((len(rows), *rows[0][3].shape), dtype=np.float32)
    for i, (_, _, _, raw, slope, offset) in enumerate(rows):
        pixels[i] = raw
        pixels[i] *= slope
        pixels[i] += offset
        if not np.all(np.isfinite(pixels[i])):
            raise ScanError("Invalid MR pixel scaling.")
    return plane, affine, pixels, [r[0] for r in rows]


def _load(exams):
    skipped, messages, seen, dates = Counter(), [], {}, {}
    groups, identities = defaultdict(list), defaultdict(set)
    used = 0
    for blob in _inputs(exams, skipped):
        if blob[128:132] != b"DICM":
            skipped["non-DICOM files or missing preamble"] += 1
            continue
        stream = BytesIO(blob)
        stream.seek(132)
        # Reject deflated datasets before the general parser can inflate them.
        meta = read_dataset(stream, False, True, stop_when=lambda tag, *_: tag >> 16 != 2)
        if meta.get("TransferSyntaxUID") not in NATIVE:
            skipped["unsupported compressed DICOM objects (try tools/prepare for lossless JPEG 2000)"] += 1
            continue
        stream.seek(0)
        ds = dcmread(stream)
        if ds.get("Modality") != "MR":
            skipped["non-MR DICOM files"] += 1
            continue
        if (ds.get("SOPClassUID") != MRImageStorage or ds.get("NumberOfFrames", 1) != 1
                or ds.get("SamplesPerPixel") != 1 or ds.get("BitsAllocated") not in (8, 16)
                or ds.get("PhotometricInterpretation") not in ("MONOCHROME1", "MONOCHROME2")
                or any(k in ds for k in ("ModalityLUTSequence", "SharedFunctionalGroupsSequence",
                                        "PerFrameFunctionalGroupsSequence"))):
            skipped["unsupported MR image types"] += 1
            continue
        if not all(ds.get(k) and ds.get(k).is_valid for k in
                   ("StudyInstanceUID", "SeriesInstanceUID", "SOPInstanceUID")):
            raise ScanError("Missing or invalid MRI identifiers.")
        study, uid = ds.StudyInstanceUID, ds.SOPInstanceUID
        if meta.get("MediaStorageSOPInstanceUID") != uid or meta.get("MediaStorageSOPClassUID") != ds.SOPClassUID:
            raise ScanError("Conflicting file and image identifiers.")
        digest = sha256(blob).digest()
        if uid in seen:
            if seen[uid] != digest:
                raise ScanError("Different files use the same image identifier.")
            skipped["duplicate images"] += 1
            continue
        seen[uid] = digest
        identities[study].add(_identity(ds))
        day = _date(ds.get("StudyDate"))
        if day and dates.get(study) and dates[study] != day:
            raise ScanError("Conflicting dates within one study.")
        dates[study] = day or dates.get(study, "")
        if not (0 < ds.Rows <= 4096 and 0 < ds.Columns <= 4096 and ds.PixelRepresentation in (0, 1)
                and 0 < ds.BitsStored <= ds.BitsAllocated and ds.HighBit == ds.BitsStored - 1):
            raise ScanError("Invalid MR image dimensions or bit depth.")
        size = ds.Rows * ds.Columns * (ds.BitsAllocated // 8)
        if len(ds.PixelData) != size + size % 2:
            raise ScanError("Damaged MR image. Check for incomplete files.")
        used += ds.Rows * ds.Columns * 4
        if used > MAX_PIXELS:
            raise ScanError("Decoded pixels exceed 2 GiB. Select fewer series.")
        frame = ds.get("FrameOfReferenceUID")
        if frame and not frame.is_valid:
            raise ScanError("Invalid frame of reference.")
        slope, offset = float(ds.get("RescaleSlope", 1)), float(ds.get("RescaleIntercept", 0))
        if not slope or not np.isfinite([slope, offset]).all():
            raise ScanError("Invalid MR pixel scaling.")
        order = ds.get("InstanceNumber")
        number = ds.get("SeriesNumber")
        spacing = _vector(ds, "PixelSpacing", 2)
        direction = _vector(ds, "ImageOrientationPatient", 6)
        step = ds.get("SpacingBetweenSlices")
        key = (study, ds.SeriesInstanceUID, str(frame or ""), str(int(number)) if number is not None else "",
               _label(ds), ds.Rows, ds.Columns, ds.PhotometricInterpretation, spacing, direction,
               abs(float(step)) if step is not None else None, str(ds.get("EchoNumbers", "")),
               str(ds.get("TemporalPositionIdentifier", "")), str(ds.get("ImageType", "")),
               str(ds.get("EchoTime", "")), str(ds.get("AcquisitionNumber", "")))
        groups[key].append((int(order) if order is not None else None, uid,
                            _vector(ds, "ImagePositionPatient", 3), ds.pixel_array, slope, offset))
    if not groups:
        raise ScanError("No supported MRI images. Use uncompressed single-frame DICOM or tools/prepare.")
    _check_people(identities, messages)
    result = []
    for key in sorted(groups, key=lambda k: (dates[k[0]] or "9999", int(k[3] or 0), repr(k))):
        study, _, frame, number, description, _, _, photo, spacing, direction, step, *_ = key
        plane, affine, pixels, instances = _assemble(groups.pop(key), direction, spacing, step)
        sid = f"S{len(result)+1:03}"
        if affine is None:
            messages.append(f"{sid} has no reliable regular 3D geometry. Use individual slices only.")
        if not dates[study]:
            messages.append(f"{sid} has no study date. Do not infer its chronology.")
        result.append(dict(id=sid, date=dates[study], number=number, description=description,
                           plane=plane, frame=frame, instances=instances, pixels=pixels, affine=affine,
                           inverted=(photo == "MONOCHROME1")))
    messages.extend(f"Skipped {n} {reason}." for reason, n in sorted(skipped.items()))
    return result, messages


def load_scans(exams: Path):
    """Return local series and warnings. Frame UIDs and all output are private."""
    logger = logging.getLogger("pydicom")
    previous = logger.disabled
    try:
        logger.disabled = True
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            return _load(Path(exams))
    except ScanError:
        raise
    except Exception:
        # Third-party errors may contain identifying filenames or medical tags.
        raise ScanError("Cannot read the scans. Check permissions, ZIP integrity and DICOM data.") from None
    finally:
        logger.disabled = previous
