# Soma · A local MRI explorer

Open a folder from an MRI disc, rotate one scan series in 3D and pin the slices you want to revisit. Compare dates side by side. The viewer works on your computer without an account, AI subscription or cloud upload.

**[How to use Soma](docs/MANUAL.md)** · [Optional prompts](docs/PROMPTS.md) · [Large or compressed scans](tools/prepare/README.md) · [Build and test](docs/BUILD.md)

![A software-generated mannequin with a moving section and a fictional timeline](docs/images/demo.png)

*The starting screen is an illustration. The mannequin, example images and sample dates are synthetic.*

## Start in a minute

1. On GitHub choose **Code → Download ZIP**. Extract the entire archive first.
2. Double-click **Soma.html** in the top folder. Use a recent desktop browser with WebGL 2 for 3D. No installation is needed for this route.
3. Drag the vertical handle, rotate the model and try **Compare**. Then choose **Open my MRI → Try 3 sample studies** to see how the file reader works.
4. For your own exam, choose **Open my MRI → Folder** or **Files or ZIP**. Read the import summary before exploring.

If a browser blocks a local file, run `python3 start.py` from the extracted folder on macOS or Linux, or `py -3 start.py` on Windows. The alternative launcher serves a fixed set of application files on this computer only. Stop it with Ctrl+C.

## What will I see with my own MRI?

| View | Where the image comes from |
| --- | --- |
| Scans | Original grayscale images from your selected files, with display adjustments. |
| 3D | An approximation made from one series of evenly spaced slices with valid geometry. |
| Body map | A generic mannequin next to your actual slice. You choose the region, pointer and label. Click a pin to reopen that slice. |
| Compare | Two studies in date order. Linked scrolling moves by relative position. Check the anatomy in each image. |

![A pin on the illustrative model opens a slice of the synthetic test object](docs/images/pins.png)

*This screen uses the generated files through the same file picker used for personal imports. The pointer was placed by hand.*

**What takes extra work?** An individual whole-body model with detailed organ surfaces requires suitable scans, joining multiple scan regions, outlining organs and checking them against the images. Soma does not automate that process, read reports, detect disease or determine whether a finding has grown. A limited scan cannot supply the missing anatomy. The [manual](docs/MANUAL.md) shows how to make a guided map from your own slices and explains the limits.

## Keep your studies private

- Keep personal files, reports, exports, maps and screenshots outside the repository. Never attach them to a public issue or an AI prompt.
- The viewer stores the current study in memory. **Save map** creates a private file with labels, locations and image fingerprints. Reopen the same studies and choose **Load map** to restore it.
- Typical uncompressed grayscale MRI files in DICOM format work directly. DICOM is the file format used on imaging discs. For some compressed or oversized studies, use the [optional local preparation tool](tools/prepare/README.md). Check for skipped files and unsupported series.
- For personal exploration only. The visualizations can omit detail or misrepresent the anatomy. Use the original images and a qualified clinician for medical decisions.

## Inside this project

- [Soma.html](Soma.html) is the complete offline viewer. Download the file instead of opening the GitHub code preview.
- [example.zip](dist/example.zip) contains 144 simulated MRI slices. The [generator](tests/generate.py) uses equations and seeded noise. The [mannequin generator](tools/sculpt.py) uses geometric shapes.
- [src](src) contains the editable interface, reader and renderer. [dist](dist) contains the Python launcher’s browser assets.
- [Project status and third-party credits](docs/CREDITS.md). This is a private review copy. No hosted patient service or paid features are included.
