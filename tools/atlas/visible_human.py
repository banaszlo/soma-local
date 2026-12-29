"""Rebuild nlm.json in an empty scratch directory with Python 3.12.

    python -m pip install numpy scipy Pillow
    python visible_human.py --fetch
    python visible_human.py  # repeat offline using the verified cache

Courtesy of the U.S. National Library of Medicine. These adapted historical
images may not reflect the latest data from NLM. No endorsement is implied.
Source and terms
https://www.nlm.nih.gov/research/visible/visible_human.html
https://www.nlm.nih.gov/databases/download/terms_and_conditions.html
https://data.lhncbc.nlm.nih.gov/public/Visible-Human/Male-Images/PNG_format/radiological/mri/index.html

Only nlm.json belongs in a viewer. The cache holds unmasked historical MRI
files. Keep it out of the viewer, repository and any public distribution.
This program uses one donated postmortem specimen and two MRI contrasts.
There is no longitudinal comparison, clinical report or annotated finding.
Rows in the JSON file are for educational navigation. Do not use for diagnosis,
measurement, precise registration, continuous 3D reconstruction or inference
about another person's anatomy.
"""

import argparse
import base64
import hashlib
import http.client
from io import BytesIO
import json
from pathlib import Path
import time

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HOST = "data.lhncbc.nlm.nih.gov"
BASE = "/public/Visible-Human/Male-Images/PNG_format/radiological/mri/"
CACHE = Path("cache")
SOURCE_DIGEST = "a43183e4d3b61b339b0b233bebff4299cf8ec448c43b374225e9ab424bc1471b"

# Station, region, first and last image/row (zero-based), number of samples,
# and the final normalized position in the tour. Station coverage can overlap
# and scanner table coordinates reset. No images are invented across joins.
TOUR = [
    (1, "Head",         1,  32, 32, .088),
    (3, "Head",        65, 103,  8, .113),
    (3, "Neck",       104, 164, 16, .170),
    (4, "Shoulders",   20,  56, 10, .205),
    (4, "Chest",       57, 125, 29, .307),
    (4, "Abdomen",    126, 243, 29, .406),
    (5, "Abdomen",     12,  57, 10, .442),
    (5, "Pelvis",      58, 164, 32, .555),
    (5, "Thighs",     165, 235, 17, .616),
    (6, "Thighs",      10, 125, 25, .705),
    (6, "Knees",      126, 189, 17, .765),
    (6, "Lower legs", 190, 247, 14, .814),
    (7, "Lower legs",  10, 121, 28, .913),
    (7, "Ankles",     122, 169, 16, .969),
    (7, "Feet",       170, 202, 11, 1.00),
]

# Field of view in mm and NLM plane numbers (start, end, step). GE header
# corner coordinates indicate radiological convention across stations, with
# the donor's right at image left and anterior at top of the axial previews.
WIDTH = {1: 260, 3: 300, 4: 480, 5: 480, 6: 480, 7: 480}
RANGES = {1: (1005, 1165, 5), 3: (3392, 3640, 4), 4: (4392, 4668, 4),
          5: (5380, 5672, 4), 6: (6378, 6598, 5), 7: (7405, 7625, 4)}


def files(group, suffix):
    """Suffix t is T1, 1 is T2. In station 5 every third T2 plane is absent."""
    start, end, step = RANGES[group]
    return {p: CACHE / f"mvm{p}{suffix}.png" for p in range(start, end + 1, step)
            if not (group == 5 and suffix == "1" and (p - start) % 12 == 0)}


def retrieve(connection, name):
    """Download only the expected MRI images, sequentially and with backoff."""
    for attempt in range(4):
        try:
            connection.request("GET", BASE + name, headers={"User-Agent": "Soma-Anatomy-Example/1.0"})
            response = connection.getresponse()
            raw = response.read(500000)
            if response.status != 200 or not raw or len(raw) >= 500000:
                raise ValueError(f"{name} returned HTTP {response.status}")
            time.sleep(.075)
            return raw
        except (http.client.HTTPException, OSError, ValueError):
            connection.close()
            if attempt == 3:
                raise
            time.sleep(2**attempt)


def prepare(fetch):
    """Pin all 341 T1 and 316 T2 input images by name and file content."""
    paths = sorted(path for group in RANGES for suffix in ("t", "1")
                   for path in files(group, suffix).values())
    digest = hashlib.sha256()
    connection = http.client.HTTPSConnection(HOST, timeout=16) if fetch else None
    if fetch:
        CACHE.mkdir(exist_ok=True)
    try:
        for i, path in enumerate(paths, 1):
            if not path.exists():
                if not fetch:
                    raise FileNotFoundError(f"Missing {path}. Run with --fetch first.")
                path.write_bytes(retrieve(connection, path.name))
            digest.update(path.name.encode("ascii"))
            digest.update(path.read_bytes())
            if i % 50 == 0:
                print(f"Checked {i} of {len(paths)}", flush=True)
    finally:
        if connection:
            connection.close()
    if digest.hexdigest() != SOURCE_DIGEST:
        raise ValueError("Check NLM inputs. The source has changed or the cache is incomplete.")


def stack(group, suffix):
    paths = files(group, suffix)
    planes = []
    for path in paths.values():
        with Image.open(path) as im:
            if im.format != "PNG" or im.size != (256, 256) or len(im.getbands()) != 1:
                raise ValueError("Unexpected NLM image format")
            planes.append(np.array(im, dtype=np.float32))
    data = np.stack(planes)
    white = np.percentile(data, 99.5)
    black = max(15, white * .05)
    if white <= black:
        raise ValueError("Unexpected NLM intensity range")
    data = np.clip((data - black) / (white - black), 0, 1)
    if group == 1:  # Native axial head MRI
        return data

    # Coronal series. Larger numbers are farther anterior. Use the same
    # physical coordinates for T1 and T2, accounting for missing T2 planes.
    # Only resample within each acquisition. Unscanned background stays black.
    start, end, _ = RANGES[group]
    distance = (127.5 - np.arange(256)) * WIDTH[group] / 256 + (start + end) * .5
    rows = np.interp(distance, list(paths), np.arange(len(paths)), left=-1, right=-1)
    coords = np.meshgrid(rows, np.arange(256), indexing="ij")
    need = [i for g, _, a, b, count, _ in TOUR if g == group
            for i in np.rint(np.linspace(a, b, count)).astype(int)]
    return {i: ndi.map_coordinates(data[:, i, :], coords, order=3, mode="constant", cval=0)
            for i in need}


def mask_area(group, i):
    # Boundaries align to JPEG blocks to avoid leaking detail at the edges.
    if group == 1 and i >= 13:
        return np.s_[:120, :]
    if group == 3 and i <= 117:
        return np.s_[:144, :]
    if (group == 5 and i >= 57) or (group == 6 and i <= 48):
        return np.s_[:168, 72:184]
    return None


def preview(data, mask):
    # Mild sharpening and display contrast only. Omit anterior face, orbits
    # and external pelvic structures identically in both contrasts.
    a = np.clip(data + .28 * (data - ndi.gaussian_filter(data, .92)), 0, 1)
    a = np.where(a < .055, 0, np.power(a, .93))
    if mask is not None:
        a[mask] = 0
    if np.count_nonzero(a > .08) < 100:
        raise ValueError("A source plane has insufficient coverage")
    buf = BytesIO()
    Image.fromarray(np.uint8(np.rint(a * 255))).save(buf, format="JPEG", quality=93, optimize=True)
    if mask is not None:
        buf.seek(0)
        with Image.open(buf) as im:
            if np.asarray(im)[mask].max() > 2:
                raise ValueError("Check privacy mask")
    return base64.b64encode(buf.getvalue()).decode("ascii")


def build():
    items = []
    level = 0.
    previous = None
    for group, region, a, b, count, end in TOUR:
        if group != previous:
            t1 = stack(group, "t")
            t2 = stack(group, "1")
            previous = group
        levels = np.linspace(level, end, count, endpoint=(end == 1))
        for fraction, i in zip(levels, np.rint(np.linspace(a, b, count)).astype(int)):
            mask = mask_area(group, i)
            if group == 1:
                desc = f"Axial MRI · head · slice {i+1} of 33"
            else:
                desc = f"Axial reformat · coronal station {group} · row {i+1}"
                if group == 5:
                    desc += " · T2 sampled at 4–8 mm"
            if mask is not None:
                desc += " · privacy mask"
            items.append(dict(region=region, level=round(float(fraction), 6), width=WIDTH[group],
                              source=desc, image=preview(t1[i], mask), image2=preview(t2[i], mask)))
        level = end
    if not all(x["level"] < y["level"] for x, y in zip(items, items[1:])):
        raise ValueError("Invalid order")
    return items


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Rebuild NLM MRI display previews, offline by default")
    parser.add_argument("--fetch", action="store_true", help="Download missing NLM images into cache/")
    print("Courtesy of the U.S. National Library of Medicine", flush=True)
    prepare(parser.parse_args().fetch)
    items = build()
    Path("nlm.json").write_text(json.dumps(items, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Created {len(items)} paired MRI previews.")
