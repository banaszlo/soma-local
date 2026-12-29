# Soma · Explore a whole-body MRI, then build your own atlas

**Download the ZIP, extract it and open Example Atlas.html.** Drag the handle from head to feet. Choose **Liver** in the organ list, turn the organ and drag the handle. Follow the gold line on the MRI. Try **Isolate**, then **Open scan** and **Compare**. The browser needs no installation, account or model for this tour.

![Soma showing a full body with a movable scan, a kidney level in the preview and reconstructed organs](docs/images/atlas.png)

*Courtesy of the U.S. National Library of Medicine. Adapted historical MRI from the [Visible Human Project](https://www.nlm.nih.gov/research/visible/visible_human.html). These images may not reflect the latest NLM data. No endorsement is implied.*

### What you're seeing

- **294 levels, 588 images.** T1 and T2 show the same anatomy in different ways. This is one postmortem donor. Compare shows the two kinds of image side by side at the selected level. The archive has no follow-up visits to compare.
- **Nine organ shapes come from this donor’s T1 MRI.** Explore the brain, both lungs, heart, liver, spleen, stomach and both kidneys. The local image model estimated the outlines. The 3D surfaces are smoothed. The gold contours on T1 let you check the estimates against the images.
- **The body and skeleton are illustrated guides.** Rotate it and switch between Body, Organs, Skeleton and MRI. The small gold rings identify anatomical landmarks on selected images. Use **Show outline** to switch the contour on or off. Parts of the face and pelvis are masked.
- **The cross-sections come from real MRI.** Some head images are original cross-sections. The remaining levels were reconstructed from front-facing slices at several scanner positions. The 3D view crops the image to the illustrated outline. Its placement is approximate. Open **Scans** to see the entire available frame. [Data and processing](docs/CREDITS.md)

![The liver in 3D with the matching T1 contour on the left](docs/images/liver.png)

*Courtesy of the U.S. National Library of Medicine. Adapted for this demonstration. These estimates are for exploration only.*

## Build a private atlas from your own exams

**[Copy the starter prompt](START-HERE.md)** · **[Whole-body instructions](docs/WHOLE-BODY.md)** · [Local organ model](docs/ORGANS.md) · [Report analysis](docs/AI.md) · [Build and test](docs/BUILD.md)

**Bring your own local AI assistant for report analysis.** It needs access to local files and the ability to run Python. The model reads the reports and writes a comparison. The software assembles a private, offline page. No model or cloud service is included.

1. Copy your MRI folders or ZIPs and dated reports into a separate private folder outside the project. DICOM is the imaging format on most MRI discs. Keep the originals unchanged.
2. Give the assistant the starter prompt. Review **Coverage.html** together. It shows which image sequences could supply the slider. Choose one exam and check where each sequence begins and ends. A partial scan gives a partial sweep.
3. Optional for 3D organs, use [TotalSegmentator locally](docs/ORGANS.md) before building. Review the suggested outlines on your own MRI and select the ones to include.
4. Review the report citations and the proposed mapping. Have the assistant build **Soma Atlas.html**. The opening screen uses the same body controls as the tour. The right panel now shows your report timeline, with explicit changes separated from first mentions and repeated observations.
5. Open a finding to verify the source text. An exact image link requires an unambiguous series and image reference in the report. With multiple dated exams, **Compare** lets you browse different dates side by side.

**How close can it get?** The body slider needs a reviewed map of supported cross-sections. Without that map the body is a guide to report regions and the actual slices stay in Scans. The software can estimate a 3D surface from evenly spaced images. Reviewed organs appear in Scans. Continuous, mapped axial series can also show them on the body. The optional MRI model runs on your computer without a paid service. A separate report assistant may have its own costs. It does not automatically align different exams, diagnose images or invent anatomy outside the scan.

**Keep it private.** A desktop assistant can still transmit data to its provider. Use local tools and a fully local model for personal records. Keep all personal inputs, outputs, screenshots and generated HTML out of GitHub. Verify the source images and reports with a clinician for medical decisions.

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
