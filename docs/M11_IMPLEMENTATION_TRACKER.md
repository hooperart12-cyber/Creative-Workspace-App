# M11 implementation tracker

Branch `feat/m11-artwork-annotations`. Base `feat/m10-linked-navigation`. Statuses: Not started, Partial, Implemented, Tested, Excluded by decision. Tested means a test or a hand-check actually exercised that behavior. Manual rows in `docs/TESTING.md` 11.1–11.8 are not done. M8, M9, and M10 hand-checks stay open. Implementation is not the same as automated verification, and neither is a Windows hand test.

## Decisions

| ID | Status | Evidence |
|---|---|---|
| D01 | Tested | Marks belong to one canvas card, one stack slide, or one page version. Unit tests keep two cards, two slides, and two page versions of the same file apart. |
| D02 | Tested | Playwright draws a rectangle on the card from the floating toolbar and checks the image file hash. |
| D03 | Tested | Playwright draws highlight, freehand, circle, rectangle, line, arrow, note, and callout. There is no brush. |
| D04 | Implemented | The toolbar edits stroke, fill, opacity, stroke width, text size, and rotation. Those fields are not changed in Playwright. The rotate handle is covered under D05. |
| D05 | Tested | Playwright drags the corner handle and the gold rotate handle. Rotation leaves 0. |
| D06 | Tested | Unit test: two cards of the same file do not share marks. Two slides of the same file do not share marks until copy. |
| D07 | Partial | Crop coordinate round-trip and letterbox margins are unit-tested. A rotated card is not exercised in Playwright. |
| D08 | Tested | View uncropped toggles the clip. Playwright selects an off-crop mark and checks that the saved crop is unchanged. |
| D09 | Tested | Playwright moves a layer up, hides it in one window while the other window still shows it, then deletes and restores it. |
| D10 | Implemented | Marks stay hidden until Annotate or Show annotations. Reader was not given an annotate tool. |
| D11 | Tested | Playwright links an existing board comment from the card toolbar and shows the thread body. Review and the stack viewer still have the same control. |
| D12 | Tested | Playwright resolves the linked mark and the thread row remains. Reopen and the status filter are in the toolbar and were not clicked. |
| D13 | Tested | Artwork Review's Parent version select saves the sibling. The displayed version id is unchanged. |
| D14 | Tested | A parent must be in the same stack or page, and a cycle is rejected. A unit test keeps the displayed version and the reader resume after a mark and a lineage write. |
| D15 | Partial | Stack and Review draw the selected owner's marks, including Review's Single, Side-by-Side, and A/B panes. Those modes are not separately tested with marks. |
| D16 | Tested | Playwright opens Copy marks, sees the destination preview, cancels, and the other slide still has no marks. `copyTo` is unit-tested. |
| D17 | Partial | Playwright drags, resizes, and rotates. Duplicate, copy, and paste are in the toolbar and were not clicked. A stale undo is rejected in a unit test. Arrow-key move and resize are not implemented. |
| D18 | Tested | The navigator lists the first 40 marks. Playwright creates 60 marks, checks that the list is already expanded, and checks the cap. |
| D19 | Tested | A numbered sequence stays clean unless flatten is requested. The unit test checks a red pixel and the original SHA-256. PDF export wraps those same rendered pages. The PDF bytes are not decoded in a test. |
| D20 | Partial | Board and collection packages omit marks unless Include annotations is on. Unit tests round-trip both. A copied board thread that is outside the package keeps the old id and is not added to the unresolved list. |
| D21 | Tested | A recovery point restores the same annotation id and text. Review already labels a missing version. |
| D22 | Tested | Playwright opens a second window, saves a newer edit, and the stale update is rejected. Each window still keeps its own layer visibility. |
| D23 | Tested | Playwright navigates to a slide mark and opens the stack viewer, then to a page-version mark and opens Artwork Review on that version. Search and tag isolation stay unit-tested. |
| D24 | Tested | Playwright creates 1,000 marks, turns Show annotations on, and waits until the card reports a paint of at least 1,000 marks in under 5 seconds. The repository insert on Windows CI took about 26 seconds, so that ceiling is 45 seconds inside a 60 second timeout. The navigator mounts 40 rows. |

## Acceptance

| IDs | Status | Note |
|---|---|---|
| A01 | Tested | Three owner kinds persist and stay separate in `annotations.test.ts`. |
| A02 | Tested | `e2e/annotations.spec.ts` draws on the card. |
| A03 | Implemented | Default canvas does not draw marks. |
| A04, A05 | Tested | `annotations.test.ts` |
| A06 | Tested | Two page versions of one file keep separate marks, and the reader resume stays put. |
| A07 | Tested | Playwright draws every locked tool. |
| A08 | Implemented | No brush tool is offered. |
| A09, A10 | Tested | Playwright resizes and rotates a rectangle. Style number fields are not edited in Playwright. |
| A11, A12 | Partial | Letterbox math is unit-tested. A rotated card is not. |
| A13, A14, A15 | Tested | Crop math is unit-tested. Playwright reveals an off-crop mark and leaves the saved crop. |
| A16 | Tested | A non-finite freehand path is rejected. |
| A17–A19 | Tested | Playwright reorders, hides per window, deletes, and restores a layer. Reader was not changed. |
| A20–A24 | Tested | Playwright links a comment, shows the body, resolves the mark, and keeps the thread. |
| A25, A26 | Tested | New slides use the existing stack add. Playwright chooses a parent version. Notes can still be typed. |
| A27, A28 | Tested | Cycle check and displayed-version stability are unit-tested. The parent-version Playwright check also leaves the displayed version id. |
| A29, A30 | Partial | Overlays follow the selected slide or version. Comparison modes are not marked up in a test. |
| A31, A32 | Tested | Playwright shows the destination preview and Cancel writes nothing. |
| A33 | Tested | Aspect warning is shown in the copy dialog and covered by the helper test. |
| A34–A35 | Not started | Arrow-key move and resize are not implemented. Pointer drag, resize, and rotate are tested. |
| A36 | Tested | Stale undo throws. |
| A37, A38 | Tested | The navigator focuses a mark. An off-crop row turns on View uncropped without writing the crop. |
| A39–A42 | Tested | Index and tag isolation are unit-tested. Playwright opens a slide mark and a page-version mark by id. |
| A43–A48 | Tested | Clean board export and flattened pixels are unit-tested. Collection sequence flatten is opt-in and checks pixels plus the original hash. Packages stay opt-in. |
| A49–A55 | Tested | Restore uses the same id. Two windows keep separate visibility. Playwright times a 1,000-mark paint. |
| A56, A57 | Tested | Playwright rejects a stale write from the second window and keeps the newer text. |
| A58–A61 | Partial | Backups include the annotation rows through the existing project snapshot. The restore test checks one mark. |
| A62 | Tested | Local typecheck, lint, format, 330 unit tests, and 59 Playwright tests passed. The production build is the one Playwright launches. |
| A63 | Partial | `96c2f54` passed Windows and cancelled macOS before a runner was acquired. `80880b4` passed macOS and failed Windows on the 1,000-mark timeout. `79cca7e` passed Windows and cancelled macOS the same way. `84299ed` acquired both runners: Windows `npm test` failed because the insert took 26 seconds and two project tests hit the 5 second default, and macOS Playwright failed the existing sidebar folder drag. The installer was skipped. It has not been installed. |
| A64 | Implemented | PR #16 targets `feat/m10-linked-navigation`. PRs #11–#15 were still open and unchanged. |
| A65 | Not started | TESTING.md 11.1–11.8 and the older hand-checks are not done. |

## Still open

- Arrow-key move and resize.
- A rotated card, and Review comparison modes with marks on them.
- Style number fields are not changed in Playwright. Copy, paste, and Reopen are not clicked there.
- A board package thread that points outside the package keeps its old id and is not listed as unresolved.
- PDF export uses the flattened page images. The pixel test reads the PNG, not a decoded PDF.
- Windows hand tests 11.1–11.8, and the M8–M10 hand-checks.
- GitHub Actions for this commit, including a downloadable Windows installer. The installer has not been installed.
