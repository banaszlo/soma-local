# Prepare one MRI exam locally

Try the viewer directly first. Use this optional tool for a disc folder or ZIP that contains lossless JPEG 2000 images, or to open a large exam one series at a time.

**The output is private and still identifies the patient.** Keep the original and the output outside the project in a private, unsynced location. Use only a trusted export. The converter works offline after setup. It never uploads files, runs a disc program or changes the originals.

## Setup

From this directory, using Python 3.12 on macOS or Linux, install the reader and image decoder in an isolated environment.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

## Convert

Replace the two example paths. Use a new output folder outside the input folder. Its parent must exist.

```sh
.venv/bin/python prepare.py "/path/to/disc" "/path/to/new-folder"
```

For a ZIP, replace the first path with the ZIP file. Open one resulting `series-001.zip` or similar file in the viewer. Numbers follow discovery order. Check skipped counts, patient details and slice counts against the original. Missing details can hide conflicts. Successful conversion does not establish that the exam is complete.

- One study per run. Different study identifiers or conflicting patient details stop conversion.
- Supports standard DICOM Part 10 MR images with one grayscale slice per file, 8 or 16 bits, up to 4096 pixels per side. Uncompressed images pass through unchanged. Lossless JPEG 2000 images are decoded without changing the stored brightness scale. ZIP compression keeps each series compact.
- Skips unrelated files, duplicates, color, enhanced or multi-frame scans, other image compression and files over 64 MiB. Use a standard uncompressed export if slices are missing.
- Input can contain up to 20,000 files and 8 GiB after ZIP expansion. Use a plain folder or unencrypted ZIP with stored or deflated files. A series must fit the viewer limits of 384 MiB of decoded pixels and just under 2 GiB of files.

Run the synthetic tests with `.venv/bin/python -m unittest -v test_prepare.py`.
