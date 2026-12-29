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

**Courtesy of the U.S. National Library of Medicine.** Example Atlas.html and its screenshots use adapted, historical MRI images from the male postmortem donor in the [Visible Human Project](https://www.nlm.nih.gov/research/visible/visible_human.html). These data may not reflect the latest data from NLM. NLM does not endorse this project. [NLM terms](https://www.nlm.nih.gov/databases/download/terms_and_conditions.html) · [MRI archive](https://data.lhncbc.nlm.nih.gov/public/Visible-Human/Male-Images/PNG_format/radiological/mri/index.html)

The [preparation script](../tools/atlas/visible_human.py) uses 341 T1 and 316 T2 public images. The tour pairs 294 levels within scanner stations. It uses axial head slices and cross-sections resampled from coronal stacks, with display contrast adjustment, sharpening, privacy masks and JPEG compression. Some T2 planes are missing in the source. The corresponding resampled views have less detail. The tour uses approximate positions on an independent illustration. The 3D section follows a horizontal cut through that illustration. It crops the display copy and leaves out disconnected arm contours because the poses differ. Small shifts in the head, torso and lower limbs centre the display on the guide. The head and torso models follow the same shifts as their images. Hatching indicates privacy masks. The separate scan panes retain the complete adapted images. It does not represent a continuous registered volume or a patient's clinical timeline.

[TotalSegmentator](https://github.com/wasserth/TotalSegmentator) 2.18.0, using the freely available total_mr task (Apache 2.0), estimated nine organ shapes from the T1 head and torso series. We kept each largest connected component, drew the outlines on the corresponding T1 previews and smoothed the 3D copies for display. Organ positions are approximate. We excluded the fragmented gallbladder estimate. The original model and its trained files are separate downloads. The body outline, bones and navigation markers are illustrations.

The T2 images served as a separate check on the estimates. On the same grids the overlap between T1 and T2 estimates ranged from 83.5% for the right kidney to 98.2% for the brain. We used the Dice score, twice the shared volume divided by the sum of both volumes. This checks consistency within one donor. It cannot establish accuracy against an expert tracing.

The separate manual reader's introductory scene and the small DICOM archive used to test the software are synthetic. The test object has no connection to the NLM donor.
