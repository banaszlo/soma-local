# Project status and credits

This private review copy is intended for personal, non-commercial exploration. No open-source licence has been chosen for the original Soma code or artwork. A public release would need a separate licensing decision. The following dependencies retain their own terms.

| Component | Purpose | Notices |
| --- | --- | --- |
| Three.js | Browser 3D rendering | [MIT](../src/vendor/LICENSE) |
| Geist and Geist Mono | Local fonts | [SIL Open Font License](../src/vendor/Geist-OFL.txt) |
| dicom-parser | Decoding DICOM structure | [MIT](../src/vendor/reader/dicom-parser.LICENSE.txt) |
| zip.js | Reading archives | [BSD 3-Clause](../src/vendor/reader/zip.js.LICENSE.txt) |

The standalone files embed the relevant notices. Python dependencies install separately. See the [build instructions](BUILD.md), [atlas requirements](../tools/atlas/requirements.txt) and [converter requirements](../tools/prepare/requirements.txt). No model weights or API keys are bundled.

The demonstration uses synthetic geometry and procedurally drawn illustrations. The sample archive and screenshots of imported slices use a mathematical test object. No clinical image is a demonstration asset.
