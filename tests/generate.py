"""Generate fictional MRI stacks from analytic fields. No external images or records."""
from io import BytesIO
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

import numpy as np
from pydicom import dcmread
from pydicom.dataset import FileDataset, FileMetaDataset
from pydicom.uid import ExplicitVRLittleEndian, ImplicitVRLittleEndian, MRImageStorage

OUTPUT = Path(__file__).resolve().parent / "fixtures"
N = 240
COUNT = 48
STEP = 3.6
YEARS = (2022, 2024, 2026)


def mix(a, b, weight):
    f = np.clip(weight, 0, 1)
    return a + (b - a) * f * f * (3 - 2*f)


def phantom(i):
    """Continuous 3D fields, sampled on the physical millimeter grid."""
    y, x = np.mgrid[:N, :N].astype("f") - (N-1)/2
    z = (i - COUNT//2)*STEP
    sin, cos, exp = np.sin, np.cos, np.exp
    rng = np.random.default_rng(540 + i)
    # Choose the outer shell and layered lining independently of the inner folds.
    u = x + 1.7*sin(y/36+z/47)
    v = y + 3.4*cos(z/35)
    r = np.sqrt((u/(92+.051*v))**2+(v/110)**2+(z/80)**2)
    d = 94*(1-r) + .6*sin(x/15+z/25)*cos(y/24)
    a = np.abs(u)
    # Warped bilateral trigonometric fields form continuous channels and gyri.
    s = a + 3*sin(v/8+z/14)+2*cos(x/12-z/9)+.85*sin(y/4+x/3+z/7)
    t = v + 3*cos(a/7+z/11)+1.2*sin(x/3+y/12-z/8)
    q = z + 4*cos(x/10+v/7)+2.5*sin(y/5+x/6)
    texture = sin(s/5+t/8+q/12)*sin(t/6-s/11)+.4*cos(q/8-s/7+t/5)
    folds = abs(sin(s/5.5+t/10+q/13)+.86*cos(t/4.5-s/9+q/10)+.47*sin(t/3+q/12))
    cortex = np.minimum(d-15, (folds-.21)*5 + np.maximum(0,(d-18-5*texture)*.55))
    fissure = a-.75+.38*sin(v/6+z/17)+np.maximum(0, .6*(d-31))
    cortex = np.minimum(cortex, fissure)
    p = mix(1880, 1220, (cortex+.8)/1.8)
    p = mix(p, 840, (cortex-1.6)/3.7)
    p += 55*texture + 56*sin(s/14+q/11)*cos(t/9)
    # Internal paired lobes, crescent spaces and small fluid-filled channels.
    def oval(cx, cy, cz, w, h, depth):
        return ((a-cx)/w)**2+((v-cy)/h)**2+((z-cz)/depth)**2
    p = mix(p, 1170+50*texture, 4*(1-oval(12,9,-3,10,14,13)))
    p = mix(p, 1070+70*texture, 6*(1-oval(25,-3,-5,9,20,13)))
    p = mix(p, 755, 10*(1-oval(23+.155*v,3,-4,2,19,10)))
    p = mix(p, 665, 5*(1-oval(0,-5,11,11,33,6)))
    cx = 9+.1*v+.007*v*v
    ventricle = ((a-cx)/(4.3+.06*v))**2 + ((v-4)/34)**4 + ((z-5+v*.08)/11)**2
    ventricle = np.minimum(ventricle, oval(10,-20,3,7,9,9))
    ventricle = np.minimum(ventricle, oval(19,24,1,6,8,9))
    ventricle = np.minimum(ventricle, oval(0,5,-4,1.3,9,5))
    p = mix(p, 1970+23*texture, 3*(1-ventricle))
    # Inferior region with closely spaced curving bands.
    lower = oval(20,43,-42,33,38,26)
    bands = sin(.96*v+.004*s*s+.26*z+.5*sin(s/7+q/7))
    p = mix(p, 1160+230*bands+70*texture, 6*(1-lower))
    p = mix(p, 870+65*texture, 4*(1-oval(0,5,-40,15,16,21)))
    p = mix(p, 1900, 2*(1-oval(0,29,-37,6,6,11)))
    # Shell layers run all the way around the phantom.
    for depth, value in [(13, 460), (11.8, 205), (10.4, 660), (7.5, 135),
                         (5.5, 1680), (2, 1070), (0, 10)]:
        p = mix(p, value+texture*61, (depth+.65-d)/1.3)
    p *= .98+.07*cos(.036*x+.01*z)*cos(.023*y)
    p += rng.normal(0, 37, p.shape).astype('f')
    p[d < -.65] = 0
    return p, np.sqrt((x+38)**2+(y-4)**2+z*z)


def pixels_for_year(fields, year):
    p, sphere = fields
    radius = {2022: 5, 2024: 9, 2026: 13}[year]
    p = mix(p, 510, (radius+2.2-sphere)/1.85)
    p = mix(p, 2310 - 165*(sphere/radius)**2, (radius+.9-sphere)/1.85)
    return np.clip(np.rint(p/24)*24, 0, 4095).astype("<u2")


def uid(value):
    return "2.25." + str(uuid5(NAMESPACE_URL, "urn:soma:phantom:" + value).int)


def encode(year, i, pixels, variant=""):
    key = str(year) + "/" + variant
    meta = FileMetaDataset()
    meta.MediaStorageSOPClassUID = MRImageStorage
    meta.MediaStorageSOPInstanceUID = uid(key + "/slice/" + str(i))
    meta.TransferSyntaxUID = ImplicitVRLittleEndian if variant == "implicit" else ExplicitVRLittleEndian
    meta.ImplementationClassUID = uid("writer")
    ds = FileDataset(None, {}, file_meta=meta, preamble=bytes(128))
    ds.is_implicit_VR = variant == "implicit"
    ds.is_little_endian = True
    ds.SOPClassUID, ds.SOPInstanceUID = meta.MediaStorageSOPClassUID, meta.MediaStorageSOPInstanceUID
    ds.StudyInstanceUID = uid(key + "/study")
    ds.SeriesInstanceUID = uid(key + "/series")
    ds.FrameOfReferenceUID = uid(key + "/frame")
    ds.Modality = "MR"
    ds.ImageType = ["DERIVED", "SECONDARY", "OTHER"]
    ds.PatientID = "PHANTOM-B" if variant == "other" else "PHANTOM-A"
    ds.PatientName = ds.PatientBirthDate = ds.PatientSex = ""
    ds.StudyDate = ds.SeriesDate = ds.AcquisitionDate = f"{year}0504"
    ds.StudyTime = "100000"
    ds.StudyDescription = "Synthetic phantom"
    ds.SeriesDescription = "Axial T2 phantom"
    ds.SeriesNumber, ds.InstanceNumber = 1, i+1
    ds.ImagePositionPatient = [-(N-1)/2, -(N-1)/2, round(STEP*(i-COUNT//2), 5)]
    ds.ImageOrientationPatient = [1, 0, 0, 0, 1, 0]
    ds.PixelSpacing = [1, 1]
    ds.SliceThickness = ds.SpacingBetweenSlices = STEP
    ds.Rows, ds.Columns = pixels.shape
    ds.PhotometricInterpretation = "MONOCHROME1" if variant == "inverse" else "MONOCHROME2"
    ds.SamplesPerPixel = 1
    ds.BitsAllocated, ds.BitsStored, ds.HighBit = 16, 12, 11
    ds.PixelRepresentation = 0
    ds.WindowCenter, ds.WindowWidth = 1200, 2400
    if variant == "signed":
        ds.PixelRepresentation = 1
        ds.RescaleIntercept, ds.RescaleSlope = -100, 2
        ds.WindowCenter, ds.WindowWidth = -100, 4800
        pixels = np.array([[-2048, -1], [1, 2047]], dtype="<i2")
        ds.Rows, ds.Columns = pixels.shape
        pixels = pixels.view("<u2") & 4095
    elif variant == "unsupported":
        ds.PhotometricInterpretation = "RGB"
        ds.SamplesPerPixel, ds.PlanarConfiguration = 3, 0
        pixels = np.repeat(pixels[:, :, None], 3, axis=2)
    ds.PixelData = pixels.tobytes()
    out = BytesIO()
    ds.save_as(out, write_like_original=False)
    return out.getvalue()


def bundle(path, items):
    with ZipFile(path, "w") as archive:
        for name, blob in items:
            info = ZipInfo(name, (2020, 1, 1, 0, 0, 0))
            info.create_system = 0
            archive.writestr(info, blob, ZIP_DEFLATED, compresslevel=6)


def generate():
    folder = OUTPUT/"folder"
    edges = OUTPUT/"edges"
    for dest in (folder, edges):
        dest.mkdir(parents=True, exist_ok=True)
    by_year = {year: [] for year in YEARS}
    for i in range(COUNT):
        fields = phantom(i)
        for year in YEARS:
            im = pixels_for_year(fields, year)
            blob = encode(year, i, im)
            name = f"MR{(i*19+5)%COUNT:06}"
            by_year[year].append((f"{year}/{name}", blob))
            if year == 2026:
                (folder/name).write_bytes(blob)
                if i == 24:
                    for case in ("other", "signed", "implicit", "unsupported", "inverse"):
                        (edges/(case+".dcm")).write_bytes(encode(year, i, im, case))
                    (edges/"truncated.dcm").write_bytes(blob[:-9999])
    (folder/"DICOMDIR").write_bytes(b"Mock catalogue placeholder")
    (folder/"README.txt").write_text("Simulated scanner export for reader tests. No patient data.\n")
    (edges/"invalid.dcm").write_bytes(b"Not a DICOM image")
    (edges/"empty.bin").write_bytes(b"")
    (edges/"bad.zip").write_bytes(b"PK\x03\x04truncated")
    for year, items in by_year.items():
        bundle(OUTPUT/f"{year}.zip", sorted(items))
    bundle(OUTPUT/"all.zip", [item for year in reversed(YEARS) for item in sorted(by_year[year])])


def verify():
    with ZipFile(OUTPUT/"all.zip") as archive:
        assert len(archive.namelist()) == len(YEARS)*COUNT and archive.testzip() is None
        seen = set()
        for year in YEARS:
            with ZipFile(OUTPUT/f"{year}.zip") as one:
                assert len(one.namelist()) == COUNT and one.testzip() is None
                for name in one.namelist():
                    blob = one.read(name)
                    assert archive.read(name) == blob
                    ds = dcmread(BytesIO(blob))
                    assert not ds.PatientName and ds.PatientID == "PHANTOM-A"
                    assert ds.SOPInstanceUID not in seen
                    seen.add(ds.SOPInstanceUID)
                    i = int(ds.InstanceNumber)-1
                    assert ds.StudyDate == f"{year}0504"
                    assert abs(ds.ImagePositionPatient[2] - STEP*(i-24)) < 1e-5
                    assert ds.pixel_array.shape == (N, N)
                    if i == 24:
                        assert ds.pixel_array[124,82] > 2200
                    if year == 2026:
                        assert blob == (OUTPUT/"folder"/Path(name).name).read_bytes()
        print(len(seen), "unique synthetic slices verified. ZIP bytes", (OUTPUT/"all.zip").stat().st_size)


if __name__ == "__main__":
    generate()
    verify()
