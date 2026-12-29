# Synthetic MR fixtures

Run `python3 tests/generate.py` from the project root using NumPy and pydicom. Tested with Python 3.12, NumPy 2.3.5 and pydicom 2.4.4. Neither package is needed by the browser. The script creates or replaces only its named fixtures. It also checks that the ZIP archives open, the slice identifiers are unique, the dates and positions agree and all 144 images decode.

Every image comes from equations, geometric shapes and deterministic noise. No real images, clinical descriptions, dates or patient identifiers are inputs. The phantom is an imaginary layered object with a bright spherical insert. The signal has no clinical meaning. These files exercise a viewer, not a medical algorithm or DICOM conformance.

## Sample studies

- `fixtures/all.zip` contains only the 144 extensionless MR slices. The 2026 study is stored first. A date sorter must present 4 May 2022, 4 May 2024 and 4 May 2026 in chronological order.
- `fixtures/2022.zip`, `fixtures/2024.zip` and `fixtures/2026.zip` contain the same individual studies. Reimporting the combined archive and any individual study should not double the slice count.
- `fixtures/folder/` contains the unzipped 2026 study plus a text file and a deliberately non-image `DICOMDIR` placeholder. Both extra files should be ignored.
- For each study, the fictional patient key is `PHANTOM-A`, the name is blank, and the sole series is number 1, `Axial T2 phantom`. The 48 images are 240 by 240 pixels. Pixel spacing is 1 mm in both directions. Slice spacing is 3.6 mm. Each file has an explicit VR little-endian header, unsigned 12-bit values stored in 16 bits and MONOCHROME2 grayscale with center 1200 and width 2400.
- The physical order is z = −86.4 to +82.8 mm. For zero-based index i the instance number is i + 1 and filename is `MR` followed by six digits from `(19*i+5)%48`. Thus the first file by position is `MR000005`, and the central frame at i = 24, z = 0 mm is `MR000029`. Sorting by filename intentionally fails.
- At frame 25 of 48, the bright insert is centered at zero-based column 81.5, row 123.5. Its simulated diameter is 10, 18 and 26 mm respectively. The 2026 central pixel at [124, 82] is 2304. The different inserts share the same background geometry.

## Reader edge cases

Each valid extra case has distinct instance, series and study identifiers. Keep these out of the bundled sample.

| File under fixtures/edges | Expected behavior |
| --- | --- |
| other.dcm | Patient key PHANTOM-B must not be merged into PHANTOM-A. |
| implicit.dcm | Implicit VR little endian. The image equals frame 25 of 2026. |
| inverse.dcm | MONOCHROME1. The stored pixels are unchanged, the display should invert. |
| signed.dcm | A 2 by 2 image. Sign-extend the low 12 bits of 16-bit cells to get −2048, −1, 1, 2047. Apply slope 2 and intercept −100 to get −4196, −102, −98, 3994. |
| unsupported.dcm | RGB image, unsuitable for the monochrome viewer. |
| truncated.dcm | Pixel data is short by 9,999 bytes. Do not present as a full slice. |
| invalid.dcm | Plain text with a DICOM extension. |
| empty.bin | Zero bytes. |
| bad.zip | Truncated archive header. |

The only fixture intended for the optional in-app sample is `all.zip`. Rebuilding with different numerical or compression libraries can change the bytes without changing the displayed scene.
