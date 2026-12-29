# Your first MRI map

[Start here](../README.md) · [Optional prompts](PROMPTS.md) · [Advanced setup](BUILD.md)

## 1. Try it without any medical files

Open **Soma.html** after extracting the download. The opening screen is an animated, illustrative body. Drag to rotate it, slide the handle vertically, open a marker and try the year controls. The measurements and closer views in this scene are invented.

Select **Open my MRI → Try 3 sample studies**. This switches to the actual DICOM reader. The second sample is deliberately different. It is an artificial test object with the same background in all three studies and a bright insert that changes size. The studies are dated 4 May 2022, 2024 and 2026.

1. In **3D**, drag to rotate. Try the slice slider, then turn **Slice plane** off and on. Scroll to zoom. Reset returns to the centre.
2. In **Scans**, go to slice **25 / 48**. Look for a small round white shape left of centre. This is the insert. It has no medical meaning.
3. Choose **Body map**. Select **Head** as the practice region. Click the white insert on the image and enter a label such as “Practice marker”. Press **Pin slice**. The dot on the body is a shortcut to the region you chose.
4. Move to another slice and click the dot to return. The pointer should line up with the insert even after zooming. To relocate the pointer, tap the new location and press **Update pin**. Tap the existing pointer again to clear it before updating. The bookmark in the image corner removes the saved entry.
5. Choose **Compare** and set the earlier date to 2022. Select slice 25 on each side. The insert is smaller in the earlier image. Use **Link slices** for this example and move the slider. The samples have matching geometry by design.

![Two artificial studies compared at the same relative depth](images/compare.png)

For a practice file import, choose **Close all** and select **Files or ZIP → dist/example.zip**. The folder contains the launcher assets. Select only the example ZIP. The same three studies should appear.

## 2. Open a personal exam

Keep your original disc or archive unchanged. Copy it to a private, unsynced folder outside the project. Only open trusted exports. You never need to run an executable supplied on the disc.

- **Folder** reads nested directories, including images without filename extensions. Choose the top-level scan folder once. Confirm your browser’s local file selection if asked.
- **Files or ZIP** accepts a standard ZIP, a group of DICOM files or one image. Select the scan archive, not the software download.
- Check **Import details**, study dates, series counts and slice counts. A CD can include a PDF, viewer, catalogue and other non-image files. Some skipped files may also be unsupported images. Never assume that the full study loaded.
- Select a series, meaning one sequence of images taken together. Try a stack with many slices for 3D. Choose **Adjust** to change the display. Changes do not modify the source.
- For a second date, use **Add study**. Only combine scans from the same person. Conflicting identities can block import. Missing or inaccurate fields may defeat that check. Verify the match yourself.

## 3. Make the visualization yours

On **Body map**, select an area and place an optional pointer on the original slice. Right and left refer to the person being scanned. If you have an exact reference from a radiologist, verify the study, series, plane and image before labelling. The displayed slice index can differ from a report’s image number. Use neutral labels such as “Question for my appointment” when uncertain.

Each saved slice has one location and one optional pointer. Remember to press **Pin slice** or **Update pin** before leaving the slice. Grouped pins cycle through entries in the same region on that study. The sidebar lists all saved slices across dates. Click a row to return directly to the image. Unlabelled bookmarks open in **Scans**.

**Save map** downloads a private file called `my-map.soma.json`. It includes your notes, positions and digital fingerprints used to match the images. It does not contain the source scans. Keep it with your private files. Reopen all the original studies and choose **Load map**. Missing, changed or ambiguous series can prevent restoration. The viewer asks before replacing current notes. Only load maps you trust.

**Close all**, leaving the page or reloading it clears the session. Save your changes first. Downloaded files remain on your device. Images can contain identifying text, and a 3D view can resemble a person. Review every screenshot or recording before sharing.

## 4. Compare without confusing different scans

Choose **Compare** and select distinct studies. Use the menu above each image to choose comparable series. Select similar planes and look for the same landmarks. **Link slices** uses a fraction of the stack, not anatomical registration. Real studies may have different coverage, positions, slice spacing and sequences. An area missing from one image can be outside the scan. Use the report and ask a radiologist if you need to establish change.

## 5. What can go wrong?

| Symptom | Next step |
| --- | --- |
| Empty page or failed file access | Extract the download and open the top-level Soma.html in a desktop browser. Try the [Python launcher](../README.md#start-in-a-minute) if local file policies prevent it from running. |
| No supported images | Look for a DICOM folder. Images embedded in PDFs, screenshots and disc launchers cannot build a stack. |
| Compressed or oversized study | See [Prepare one MRI exam locally](../tools/prepare/README.md). Open one resulting series ZIP at a time. The converted files still contain private information. |
| 3D switches back to Scans | Use three or more regularly spaced slices with consistent position and orientation, and a browser with WebGL 2. A single image or irregular stack may support only 2D. |
| Several dates or pins will not load | Check identity, study selection and the 384 MiB decoded-image budget. Try the original selection or smaller individual series. |
| One body part only | The body map remains a guide. A knee scan only provides knee images. |

The browser supports selected uncompressed grayscale MR images. Enhanced multi-frame, colour, complex or compressed formats can be skipped. See [reader limits](../tools/reader/README.md).

## 6. Beyond a manual map

A full personal reconstruction would require selecting compatible body regions, aligning overlapping scans in physical coordinates, separating anatomy from background and checking each organ surface against the slices. Report locations need reliable clinical references. This project provides the navigation, original images, single-series volume and a manual map. It does not supply an automatic clinical interpretation pipeline. The [prompt guide](PROMPTS.md) includes ideas for extending the code with artificial data first.
