# Local DICOM reader

Build dependencies stay here. Run `npm ci --ignore-scripts --no-audit --no-fund` and `npm run build` in this directory to reproduce the standalone dependency module and license notices in `src/vendor/reader/`. The rest of the app bundles this module into the local import worker.

- dicom-parser 1.8.21 reads DICOM headers.
- zip.js 2.8.11 reads stored and deflated ZIP members one at a time with the ZIP integrity check enabled. It runs in the existing worker. It does not open additional workers.
- esbuild 0.28.1 bundles JavaScript for the browser at build time.

From the project root, after generating the fictional test data, run `node --test tests/reader.mjs`. With Playwright Core on NODE_PATH and installed WebKit and Chromium binaries, run `node tests/reader-worker.cjs`. Override the executable paths with WEBKIT_PATH and CHROMIUM_PATH where necessary. The latter test uses an in-memory origin and blocks HTTP and HTTPS. WebKit's Playwright offline switch also blocks blob URLs, so that extra switch is used only for Chromium. WebKit can load a module worker after its constructor returns. Keep its temporary URL live until the worker finishes, fails or is stopped. Revoking it immediately broke startup in WebKit. Generated DICOM UIDs must have zero padding for odd byte counts, including the big-endian test.

## Scope

Read DICOM Part 10 MR images carrying uncompressed 8- or 16-bit grayscale samples with explicit little/big endian or implicit little endian encoding. Preserve signed bits and rescaling. Simple multi-frame files can be viewed in stored order. Skip unsupported compressed, color, enhanced functional-group and look-up-table images. A ZIP can use compression independently of the DICOM pixel format.

Only enable a spatial volume for three or more slices with consistent position, orientation and pixel spacing. A consistent stack does not prove that the entire acquisition is present. Sequence labels use a fixed vocabulary from the scanner description. Positions, dates and series are not evidence of cross-study image alignment.

The import worker compares available identity fields and blocks conflicting records. Missing or unreliable metadata can defeat identity checks. Users should confirm the files all belong to one person. Free-text fields, file paths and patient identifiers stay out of the worker result. Pixel data can itself contain identifying labels.

Import limits include 20,000 files or frames, 64 MiB per DICOM file, 16 MiB per ZIP directory read, 2 GiB cumulative expanded input, 384 MiB of decoded pixel arrays, and 4096 pixels per image dimension. The browser may run out of memory earlier. Import a single smaller series if needed.
