# Project status and credits

This private review copy is intended for personal, non-commercial exploration. No open-source licence has been chosen for the original Soma code or artwork. A public release would need a separate licensing decision. The following dependencies retain their own terms.

| Component | Purpose | Notices |
| --- | --- | --- |
| Three.js | Browser 3D rendering | [MIT](../src/vendor/LICENSE) |
| Geist and Geist Mono | Local fonts | [SIL Open Font License](../src/vendor/Geist-OFL.txt) |
| dicom-parser | Decoding DICOM structure | [MIT](../src/vendor/reader/dicom-parser.LICENSE.txt) |
| zip.js | Reading archives | [BSD 3-Clause](../src/vendor/reader/zip.js.LICENSE.txt) |

The standalone files embed the relevant notices. Python dependencies install separately. See the [build instructions](BUILD.md), [atlas requirements](../tools/atlas/requirements.txt) and [converter requirements](../tools/prepare/requirements.txt). No model weights or API keys are bundled.

## Whole-body tour

**Courtesy of the U.S. National Library of Medicine.** Example Atlas.html and its screenshot use adapted, historical MRI images from the male postmortem donor in the [Visible Human Project](https://www.nlm.nih.gov/research/visible/visible_human.html). These data may not reflect the latest data from NLM. NLM does not endorse this project. [NLM terms](https://www.nlm.nih.gov/databases/download/terms_and_conditions.html) · [MRI archive](https://data.lhncbc.nlm.nih.gov/public/Visible-Human/Male-Images/PNG_format/radiological/mri/index.html)

The [preparation script](../tools/atlas/visible_human.py) uses 341 T1 and 316 T2 public images. The tour pairs 294 levels within scanner stations. It uses axial head slices and cross-sections resampled from coronal stacks, with display contrast adjustment, sharpening, privacy masks and JPEG compression. Some T2 planes are missing in the source. The corresponding resampled views have less detail. The tour uses approximate positions on an independent illustration. It does not represent a continuous registered volume or a patient's clinical timeline.

The 3D figure, internal layers and navigation markers are illustrations. The separate manual reader's introductory scene and the small DICOM archive used to test the software are synthetic. The test object has no connection to the NLM donor.
