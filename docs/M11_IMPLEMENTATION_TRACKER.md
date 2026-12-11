# M11 implementation tracker

Branch `feat/m11-artwork-annotations`. Base `feat/m10-linked-navigation`. Statuses: Not started, Partial, Implemented, Tested, Excluded by decision. Tested means a test or a hand-check actually exercised that behavior. Manual rows in `docs/TESTING.md` 11.1–11.8 are not done. M8, M9, and M10 hand-checks stay open. Implementation is not the same as automated verification, and neither is a Windows hand test.

## Decisions

| ID | Status | Evidence |
|---|---|---|
| D01 | Tested | Marks belong to one canvas card, one stack slide, or one page version. Unit tests keep two cards, two slides, and two page versions of the same file apart. |
| D02 | Tested | Playwright draws a rectangle on the card from the floating toolbar and checks the image file hash. |
| D03 | Tested | Playwright draws highlight, freehand, circle, rectangle, line, arrow, note, and callout. There is no brush. |
| D04 | Tested | Playwright sets stroke color, fill, opacity, stroke width, text size, and the rotation number on a selected mark. The rotate handle is covered under D05. |
| D05 | Tested | Playwright drags the corner handle and the gold rotate handle. Rotation leaves 0. |
| D06 | Tested | Unit test: two cards of the same file do not share marks. Two slides of the same file do not share marks until copy. |
| D07 | Tested | Playwright draws, selects, moves, and resizes a mark on a 160×120 card rotated 40°, crops it, and reads the same coordinates after reopening. The source file hash is unchanged. A unit test checks a non-square letterboxed card, the clockwise inverse, and a point hidden by the crop. |
| D08 | Tested | View uncropped toggles the clip. Playwright selects an off-crop mark and checks that the saved crop is unchanged. |
| D09 | Tested | Playwright moves a layer up, hides it in one window while the other window still shows it, then deletes and restores it. |
| D10 | Implemented | Marks stay hidden until Annotate or Show annotations. Reader was not given an annotate tool. |
| D11 | Tested | Playwright links an existing board comment from the card toolbar and shows the thread body. Review and the stack viewer still have the same control. |
| D12 | Tested | Playwright resolves a mark, reopens it, and the linked thread row remains. The status filter is in the toolbar and was not clicked. |
| D13 | Tested | Artwork Review's Parent version select saves the sibling. The displayed version id is unchanged. |
| D14 | Tested | A parent must be in the same stack or page, and a cycle is rejected. A unit test keeps the displayed version and the reader resume after a mark and a lineage write. |
| D15 | Tested | Playwright shows one version in Review Single, both versions in Side-by-Side, and only the B version in A/B. Zoom scales the overlay. The displayed version id is unchanged. The stack viewer keeps the selected slide's marks across a zoom and a slide change. |
| D16 | Tested | Playwright opens Copy marks, sees the destination preview, cancels, and the other slide still has no marks. `copyTo` is unit-tested. |
| D17 | Tested | Playwright moves a mark 1% with an arrow and 5% with Shift, resizes with Alt, and undo restores the size while keeping the move. The card does not move. Copy and paste add a second mark. A stale undo is rejected in a unit test. |
| D18 | Tested | The navigator lists the first 40 marks. Playwright creates 60 marks, checks that the list is already expanded, and checks the cap. |
| D19 | Tested | A numbered sequence stays clean unless flatten is requested. The unit test checks a red pixel, inflates the PDF image stream, and checks the original SHA-256. A clean PDF stays bright and a flattened PDF carries the mark. |
| D20 | Tested | Board and collection packages omit marks unless Include annotations is on. A thread outside the package keeps its id and is reported unresolved. A comment with the same words is not linked. A comment that traveled with the board is remapped. A package written before thread links still imports the mark. |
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
| A09, A10 | Tested | Playwright resizes and rotates a rectangle, and edits stroke, fill, opacity, stroke width, text size, and rotation. |
| A11, A12 | Tested | Letterbox math is unit-tested. Playwright draws on a rotated non-square card and restores the coordinates. |
| A13, A14, A15 | Tested | Crop math is unit-tested. Playwright reveals an off-crop mark and leaves the saved crop. |
| A16 | Tested | A non-finite freehand path is rejected. |
| A17–A19 | Tested | Playwright reorders, hides per window, deletes, and restores a layer. Reader was not changed. |
| A20–A24 | Tested | Playwright links a comment, shows the body, resolves the mark, and keeps the thread. |
| A25, A26 | Tested | New slides use the existing stack add. Playwright chooses a parent version. Notes can still be typed. |
| A27, A28 | Tested | Cycle check and displayed-version stability are unit-tested. The parent-version Playwright check also leaves the displayed version id. |
| A29, A30 | Tested | Playwright checks Review Single, Side-by-Side, and A/B, plus the stack viewer. Marks stay on the selected version or slide. |
| A31, A32 | Tested | Playwright shows the destination preview and Cancel writes nothing. |
| A33 | Tested | Aspect warning is shown in the copy dialog and covered by the helper test. |
| A34–A35 | Tested | Playwright moves and resizes with the arrow keys, undoes the resize, and leaves the card where it was. Pointer drag, resize, and rotate remain covered. |
| A36 | Tested | Stale undo throws. |
| A37, A38 | Tested | The navigator focuses a mark. An off-crop row turns on View uncropped without writing the crop. |
| A39–A42 | Tested | Index and tag isolation are unit-tested. Playwright opens a slide mark and a page-version mark by id. |
| A43–A48 | Tested | Clean board export and flattened pixels are unit-tested. Collection sequence flatten is opt-in and checks pixels plus the original hash. Packages stay opt-in. |
| A49–A55 | Tested | Restore uses the same id. Two windows keep separate visibility. Playwright times a 1,000-mark paint. |
| A56, A57 | Tested | Playwright rejects a stale write from the second window and keeps the newer text. |
| A58–A61 | Tested | A recovery point restores two marks by the same ids, the Ink layer, and the linked comment thread. |
| A62 | Tested | Local typecheck, lint, format, 332 unit tests, and 63 Playwright tests passed. The production build is the one Playwright launches. The thousand-mark ceilings stay 45 seconds for the insert and 5 seconds for the paint. |
| A63 | Partial | Run `48621644478` on `4b8d3ce` passed Windows, macOS, and the Windows installer. The `windows-installer` artifact is not expired (through 2026-12-24) and contains `Creative Workspace-Setup-0.1.0.exe` (155,968,223 bytes, MZ header). That file was not installed, and it does not include the keyboard, rotation, comparison, and package work after that commit. |
| A64 | Implemented | PR #16 targets `feat/m10-linked-navigation`. PRs #11–#15 were still open and unchanged. |
| A65 | Not started | TESTING.md 11.1–11.8 and the older hand-checks are not done. |

## Still open

- Windows hand tests 11.1–11.8, and the M8–M10 hand-checks. They are deferred and stay unchecked.
- The Windows installer from run `48621644478` has not been installed. It was built from `4b8d3ce`, before the keyboard, rotated-card, comparison, and package-reference work. A newer Actions run has to produce the installer for this commit.
