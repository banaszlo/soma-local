# Soma Local · Build a personal MRI atlas with your AI

**You need your own AI model for a personal report review and comparison.** Open this project in an AI assistant that can read files, run Python and write the result. Give it the [starter prompt](START-HERE.md). The assistant is how you connect your model. No model or cloud service is included.

**[Start here · Copy the prompt](START-HERE.md)** · [AI workflow](docs/AI.md) · [Scan viewer](docs/MANUAL.md) · [Build and test](docs/BUILD.md)

![An artificial scan with a moving section, a three-date timeline and linked evidence](docs/images/atlas.png)

*Synthetic example. The orange insert is a known test shape. The sample uses a prewritten answer. No patient images or reports are included.*

## From a disc to your own atlas

1. Choose **Code → Download ZIP** and extract it. Open **Example Atlas.html** to see a finished result. Try **Compare** and open a cited slice.
2. Put one person's MRI folders or ZIPs and dated radiology reports in a separate private folder outside the project. DICOM is the imaging format used on most MRI discs.
3. Use the [one-prompt instructions](START-HERE.md). Your AI reviews the extracted report text, traces each topic across dates and selects image series. Local software checks citations and image references, creates 3D surfaces where geometry allows and assembles **Soma Atlas.html**.
4. Open the private result offline. Compare studies side by side, read exact quotes and check the linked images. A first mention is distinguished from a change explicitly described by the radiologist. An unreferenced observation stays report-only.

**Keep it private.** Use a fully local model and local tools for personal records. A desktop AI can still transmit what it reads to its provider. Keep all personal inputs, AI requests, outputs, screenshots and generated HTML out of GitHub. Start with the fictional files if you are unsure.

**What to expect.** The model compares the supplied reports. It does not independently diagnose images. The 3D boundary covers the scanned area and can be approximate. Separate verified outlines enable individual organs. Whole-body coverage, precise landmarks and alignment across visits require suitable inputs and review. Use the originals and a clinician for medical decisions.

## Just browsing images?

**Soma.html** is a separate, model-free viewer. It lets you rotate a scan series, compare images and pin slices by hand. Opening this file alone does not run the AI workflow.

![A software-generated mannequin with a moving section and a fictional timeline](docs/images/demo.png)

*The starting screen is an illustration. The mannequin, example images and sample dates are synthetic.*

### Open the scan viewer

1. On GitHub choose **Code → Download ZIP**. Extract the entire archive first.
2. Double-click **Soma.html** in the top folder. Use a recent desktop browser with WebGL 2 for 3D. No installation is needed for this route.
3. Drag the vertical handle, rotate the model and try **Compare**. Then choose **Open my MRI → Try 3 sample studies** to see how the file reader works.
4. For your own exam, choose **Open my MRI → Folder** or **Files or ZIP**. Read the import summary before exploring.

If a browser blocks a local file, run `python3 start.py` from the extracted folder on macOS or Linux, or `py -3 start.py` on Windows. The alternative launcher serves a fixed set of application files on this computer only. Stop it with Ctrl+C.

### What will I see in the scan viewer?

| View | Where the image comes from |
| --- | --- |
| Scans | Original grayscale images from your selected files, with display adjustments. |
| 3D | An approximation made from one series of evenly spaced slices with valid geometry. |
| Body map | A generic mannequin next to your actual slice. You choose the region, pointer and label. Click a pin to reopen that slice. |
| Compare | Two studies in date order. Linked scrolling moves by relative position. Check the anatomy in each image. |

![A pin on the illustrative model opens a slice of the synthetic test object](docs/images/pins.png)

*This screen uses the generated files through the same file picker used for personal imports. The pointer was placed by hand.*

The [manual](docs/MANUAL.md) shows how to make a map by hand. For a guided review of written reports and images, use the [AI build](docs/AI.md).

## Keep your studies private

- Keep personal files, reports, exports, maps and screenshots outside the repository. Never attach them to a public issue or an AI prompt.
- The viewer stores the current study in memory. **Save map** creates a private file with labels, locations and image fingerprints. Reopen the same studies and choose **Load map** to restore it.
- Typical uncompressed grayscale MRI files in DICOM format work directly. DICOM is the file format used on imaging discs. For some compressed or oversized studies, use the [optional local preparation tool](tools/prepare/README.md). Check for skipped files and unsupported series.
- For personal exploration only. The visualizations can omit detail or misrepresent the anatomy. Use the original images and a qualified clinician for medical decisions.

## Inside this project

- [soma.py](soma.py) prepares local inputs and assembles a private atlas. [Sample reports](samples/reports) and a [worked AI response](samples/response.json) explain the handoff. [Extra prompts](docs/PROMPTS.md) cover code changes with fictional data.
- [Soma.html](Soma.html) is the complete offline viewer. Download the file instead of opening the GitHub code preview.
- [example.zip](dist/example.zip) contains 144 simulated MRI slices. The [generator](tests/generate.py) uses equations and seeded noise. The [mannequin generator](tools/sculpt.py) uses geometric shapes.
- [src](src) contains the editable interface, reader and renderer. [dist](dist) contains the Python launcher’s browser assets.
- [Project status and third-party credits](docs/CREDITS.md). This is a private review copy. No hosted patient service or paid features are included.
