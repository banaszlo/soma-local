# Add organ shapes from your own MRI

[Whole-body guide](WHOLE-BODY.md) · [AI workflow](AI.md) · [Local model adapter](../tools/atlas/segment.py)

This optional step runs [TotalSegmentator](https://github.com/wasserth/TotalSegmentator) on one selected MRI series. It estimates the boundaries of individual structures. You inspect them on the scan and choose which ones to import. The result appears as switchable 3D surfaces for that series under **Scans**. With a reviewed **overview.json**, an organ covered by one continuous axial series can also appear under **Body → Organs**. Its position on the illustration assumes a centred scan. The slider follows the source levels of the outline. Check the sides, position and coverage in Scans. A partial scan can produce a partial organ. This step does not locate disease, measure changes or turn an incomplete scan into a complete body.

## 1. Set up once, before opening records

Use a separate Python environment for the image model. Run the following in a terminal from the project directory on macOS or Linux. This setup needs internet access to install the model software and download its two MRI model files. Keep them outside the project. Skip the download if you already have this version and both files. Use trusted upstream packages only.

```sh
python3.12 -m venv ../soma-model
../soma-model/bin/python -m pip install TotalSegmentator==2.18.0
export TOTALSEG_HOME_DIR="$PWD/../soma-model/settings"
export TOTALSEG_WEIGHTS_PATH="$PWD/../soma-model/results"
../soma-model/bin/totalseg_download_weights -t total_mr
```

The results directory should now contain **Dataset850** and **Dataset851** folders. The adapter verifies the two trained model files before running. It uses the standard `total_mr` model on the CPU, with automatic downloads and usage statistics disabled for this run. No paid inference API or key is involved. Processing uses local memory, time and power. The model creates temporary working files in a private directory on the system temporary drive. Use a trusted machine with local storage. The model and its dependencies are separate from the atlas download.

## 2. Generate proposals offline

Use the [atlas setup](AI.md) to create the main `.venv`, prepare the private case and write **analysis.json**. Check **Coverage.html**. Choose a selected series with regular spacing, reliable geometry, good contrast and adequate organ coverage. The adapter skips inverted grayscale images. Confirm the records belong together. Keep the case on a private, unsynced drive. For a fully offline workflow, use local AI for reports and disconnect before opening any records. With [a cloud assistant](../START-HERE.md), report content and command results can leave your computer even though the organ model runs locally. Review images and generated pages yourself, outside that session.

Run this before building the final page. Replace the case path and `S001` with your own selected series ID.

```sh
.venv/bin/python -m tools.atlas.segment propose "../my-case" S001 \
  --python ../soma-model/bin/python --weights ../soma-model/results
```

The separate model process receives the selected 3D image and its spatial coordinates. Soma checks the returned dimensions and orientation. It saves the proposed labels and review page under **proposals/&lt;case_id&gt;/S001/** in your case. The case ID is in **request.json**. Keep the entire folder private. Its contents can identify you.

## 3. Check each structure before importing it

Open **Review.html** in the proposal folder. Choose a structure in the menu, toggle the overlay and move through the full stack. Inspect the first and last visible levels, the left and right sides and adjacent organs against the original images. The overlay is a display preview. A small or partial shape can be wrong even if it looks smooth in 3D. Omit doubtful results. For hand-corrected outlines use [the manual mask instructions](WHOLE-BODY.md).

The next example imports only a liver and left kidney. Replace the names after `--reviewed` with the exact menu entries you personally checked. Never give an assistant automatic approval. Up to 11 outlines can be included per series.

```sh
.venv/bin/python -m tools.atlas.segment approve "../my-case" S001 --reviewed liver kidney_left
.venv/bin/python soma.py check "../my-case"
.venv/bin/python soma.py build "../my-case"
```

Open **Soma Atlas.html → Scans** and choose the same series. Toggle the new layers. The original slice and the organ surfaces share the series coordinates. Switching off **Signal boundary** can make the organs easier to see. Confirm what you see against the original MRI. The tool refuses to overwrite a proposal, a mask or a completed atlas. For another attempt, preserve the prior output and use a fresh private case.

### Brief for a local assistant

> Read docs/ORGANS.md. Check the installed model and the selected series in my prepared case. Run only the local proposal step for the series I choose. Show me where to open Review.html. Stop before approving any outline. After I name the structures I have reviewed, import only those names, build the private atlas and check that each selected series opens its corresponding layers. Never upload, publish or diagnose.
