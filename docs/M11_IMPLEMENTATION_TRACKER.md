# M11 implementation tracker

Branch `feat/m11-artwork-annotations`. Base `feat/m10-linked-navigation`. Statuses: Not started, Partial, Implemented, Tested, Excluded by decision. Tested means a test or a hand-check actually exercised that behavior. Manual rows in `docs/TESTING.md` 11.1–11.8 are not done. M8, M9, and M10 hand-checks stay open. Implementation is not the same as automated verification, and neither is a Windows hand test.

## Decisions

| ID | Status | Evidence |
|---|---|---|
| D01 | Implemented | Marks belong to one canvas card, one stack slide, or one page version. Unit tests keep two cards, two slides, and two page versions of the same file apart. |
| D02 | Tested | Playwright draws a rectangle on the card from the floating toolbar and checks the image file hash. |
| D03 | Implemented | The toolbar offers highlight, bounded freehand, ellipse, rectangle, line, arrow, note, and callout. There is no brush. Playwright draws a rectangle only. |
| D04 | Implemented | The toolbar edits stroke, fill, opacity, stroke width, text size, and rotation. Those fields are not changed in Playwright. |
| D05 | Partial | A selected mark can be dragged. A corner handle resizes rectangles, ellipses, highlights, notes, and callouts. Rotation is a number on the toolbar. There is no rotate handle. |
| D06 | Tested | Unit test: two cards of the same file do not share marks. Two slides of the same file do not share marks until copy. |
| D07 | Partial | Crop coordinate round-trip is unit-tested. Letterbox margins return no point. A rotated card is not exercised in Playwright. |
| D08 | Partial | View uncropped toggles the clip without writing the crop. Playwright clicks that button. An off-crop mark is not drawn in a test. |
| D09 | Partial | A window can add and rename a layer and hide it in `sessionStorage`. Reorder and delete or restore are repository actions without toolbar buttons. |
| D10 | Implemented | Marks stay hidden until Annotate or Show annotations. Reader was not given an annotate tool. |
| D11 | Implemented | The card toolbar links an existing board comment. Review and the stack viewer can link a page comment or a board comment and list its replies. Playwright does not click that control. |
| D12 | Implemented | Resolve and Reopen change status and leave the thread. The navigator filters Open and Resolved. Not clicked in Playwright. |
| D13 | Partial | Review and the stack viewer save revision notes and keep the stored parent. There is no control that chooses the parent. |
| D14 | Tested | A parent must be in the same stack or page, and a cycle is rejected. A unit test keeps the displayed version and the reader resume after a mark and a lineage write. |
| D15 | Partial | Stack and Review draw the selected owner's marks, including Review's Single, Side-by-Side, and A/B panes. Those modes are not separately tested with marks. |
| D16 | Partial | `copyTo` creates new ids and leaves the source. The copy dialog lists marks, warns on aspect, and Cancel writes nothing. It does not draw the marks on the target picture before confirm. |
| D17 | Implemented | Multi-select drag, duplicate, copy, paste, and undo are in the toolbar. A stale undo is rejected in a unit test. Move and resize are not in Playwright. |
| D18 | Tested | The navigator lists the first 40 marks. Playwright creates 60 marks and checks that cap. |
| D19 | Partial | Board picture export can stay clean or flatten marks. A unit test checks a flattened pixel and the original hash. Collection numbered image and PDF export does not flatten marks. |
| D20 | Partial | Board and collection packages omit marks unless Include annotations is on. Unit tests round-trip both. A copied board thread that is outside the package keeps the old id and is not added to the unresolved list. |
| D21 | Tested | A recovery point restores the same annotation id and text. Review already labels a missing version. |
| D22 | Partial | A stale undo is rejected in a unit test. Playwright opens a second window and checks that each window keeps its own Show annotations flag. The two windows do not submit a conflicting edit. |
| D23 | Partial | Search indexes annotation text, including a linked thread body. A tag on a mark stays off the asset and a second card. An appearance destination opens that card. A slide or page-version destination still reports that the mark is unavailable. |
| D24 | Partial | Freehand length and non-finite points are rejected. Creating 1,000 marks stayed under 20 seconds locally. The first Windows CI run stopped that test at the 5 second default, so the test timeout is 30 seconds and the budget stays 20. The navigator mounts 40 rows. Canvas frame time for 1,000 drawn marks was not measured. |

## Acceptance

| IDs | Status | Note |
|---|---|---|
| A01 | Implemented | Three owner kinds persist. |
| A02 | Tested | `e2e/annotations.spec.ts` draws on the card. |
| A03 | Implemented | Default canvas does not draw marks. |
| A04, A05 | Tested | `annotations.test.ts` |
| A06 | Tested | Two page versions of one file keep separate marks, and the reader resume stays put. |
| A07 | Implemented | The toolbar offers every locked tool. Playwright draws a rectangle. |
| A08 | Implemented | No brush tool is offered. |
| A09, A10 | Partial | Style fields and a resize corner exist. A rotate handle does not. |
| A11, A12 | Partial | Letterbox math is unit-tested. A rotated card is not. |
| A13, A14, A15 | Partial | Crop math is tested. View uncropped is a toggle. Playwright clicks it. |
| A16 | Tested | A non-finite freehand path is rejected. |
| A17–A19 | Partial | Layers can be added, renamed, and hidden per window. Order and delete are not in the toolbar. Reader was not changed. |
| A20–A24 | Implemented | Link, replies, and status are in the card toolbar and on Review and the stack viewer. Not in Playwright. |
| A25, A26 | Partial | New slides use the existing stack add. Notes can be typed. A parent is not chosen in the UI. |
| A27, A28 | Tested | Cycle check and displayed-version stability are unit-tested. |
| A29, A30 | Partial | Overlays follow the selected slide or version. Comparison modes are not marked up in a test. |
| A31, A32 | Partial | No auto-copy. Explicit copy keeps the source. Cancel closes the dialog. There is no picture preview. |
| A33 | Implemented | Aspect warning is shown in the copy dialog and covered by the helper test. |
| A34–A35 | Not started | Keyboard move and resize are not covered. The toolbar does implement drag, duplicate, copy, and paste. |
| A36 | Tested | Stale undo throws. |
| A37, A38 | Partial | The navigator focuses a mark. It does not turn on View uncropped for an off-crop mark. |
| A39–A42 | Partial | Index, tag isolation, and appearance navigation exist. Slide and page-version navigation do not open those surfaces. |
| A43–A48 | Partial | Clean board export stays clean. Flatten is tested as pixels. Package on and off are unit-tested. Collection sequence export has no flatten option. |
| A49–A55 | Partial | Restore uses the same id. Search and tags are unit-tested. Two windows keep separate visibility. A 1,000-mark canvas frame was not timed. |
| A56, A57 | Partial | Conflict text is tested. Two windows do not submit a conflicting edit in Playwright. |
| A58–A61 | Partial | Backups include the annotation rows through the existing project snapshot. The restore test checks one mark. |
| A62 | Partial | Local typecheck, lint, format, 329 unit tests, and 49 Playwright tests passed, including three annotation tests. The production build is the one Playwright launches. CI for this commit is separate. |
| A63 | Partial | CI for `96c2f54` passed Windows and cancelled macOS before a runner was acquired, so the installer did not run. CI for `80880b4` passed macOS, including Playwright, and failed Windows on the 1,000-mark test timeout. The installer has not been installed. |
| A64 | Implemented | PR #16 targets `feat/m10-linked-navigation`. PRs #11–#15 were still open and unchanged. |
| A65 | Not started | TESTING.md 11.1–11.8 and the older hand-checks are not done. |

## Still open

- Rotate handle, layer reorder, and layer delete or restore in the toolbar.
- A picture of where copied marks will land, not only a list.
- Collection numbered image and PDF export with marks flattened.
- Opening a slide or page-version mark from search or a navigation link.
- A Playwright pass that draws every tool, resizes, links a comment, and submits a conflicting edit from two windows.
- A measured canvas frame for 1,000 drawn marks.
- Windows hand tests 11.1–11.8.
