# M11 implementation tracker

Branch `feat/m11-artwork-annotations`. Base `feat/m10-linked-navigation`. Statuses: Not started, Partial, Implemented, Tested, Excluded by decision. Tested means a test or a hand-check actually exercised that behavior. Manual rows in `docs/TESTING.md` 11.1–11.8 are not done. M8, M9, and M10 hand-checks stay open.

## Decisions

| ID | Status | Evidence |
|---|---|---|
| D01 | Partial | Canvas cards, stack slides, and page versions can store marks. Review and stack viewers can show them. |
| D02 | Tested | Playwright draws a rectangle on the card from the floating toolbar and checks the image file hash. |
| D03 | Partial | Rectangle, ellipse, line, arrow, highlight, freehand, text, and callout can be stored. There is no brush. |
| D04 | Partial | Color, opacity, width, and font size are stored. The toolbar does not yet edit all of them. |
| D05 | Partial | A note is a text mark on the image. Resize and rotate handles are not built. |
| D06 | Tested | Unit test: two cards of the same file do not share marks. Two slides of the same file do not share marks until copy. |
| D07 | Partial | Crop coordinate round-trip is unit-tested. Card rotation is not. |
| D08 | Partial | Drawing skips marks outside the crop. There is no View uncropped action yet. |
| D09 | Partial | Each owner gets a Marks layer. Reorder and per-window visibility are not built. |
| D10 | Implemented | Marks stay hidden until Annotate or Show annotations. Reader was not given an annotate tool. |
| D11 | Partial | A mark can link to an existing M8 or M9 thread in the repository. The toolbar does not do it yet. |
| D12 | Partial | Open and resolved are stored. Filters are not built. |
| D13 | Partial | Slides and page versions can store a parent and notes. The UI does not set them yet. |
| D14 | Partial | A parent must be in the same stack or page, and a cycle is rejected. History does not change the displayed image. |
| D15 | Partial | Stack and Review overlays load the selected owner's marks. Comparison is not separately tested. |
| D16 | Tested | Importing a slide does not copy marks. `copyTo` creates new ids and leaves the source. There is no placement preview yet. |
| D17 | Partial | Undo refuses a stale revision. Multi-select, duplicate, and copy/paste are not built. |
| D18 | Not started | No per-artwork navigator. |
| D19 | Not started | Exports are still the existing clean exports. Annotated flatten is not built. |
| D20 | Not started | Packages do not yet have an annotations option. |
| D21 | Partial | Trash and restore exist on the repository. Same-id reconnect is not tested. |
| D22 | Partial | A stale undo is rejected in a unit test. Two Electron windows are not tested. |
| D23 | Partial | Search indexing, tag target `annotation`, and an annotation destination exist. End-to-end navigation is not tested. |
| D24 | Partial | Freehand length and non-finite points are rejected. A 1,000-mark render budget is not measured. |

## Acceptance

| IDs | Status | Note |
|---|---|---|
| A01 | Partial | Three owner kinds persist. |
| A02 | Tested | `e2e/annotations.spec.ts` draws on the card. |
| A03 | Implemented | Default canvas does not draw marks. |
| A04, A05 | Tested | `annotations.test.ts` |
| A06 | Not started | Two page versions are not covered yet. |
| A07 | Partial | Types persist. Not every tool is drawn in a test. |
| A08 | Implemented | No brush tool is offered. |
| A09, A10 | Partial | Style is stored. Handles are missing. |
| A11, A12 | Not started | Rotation and letterbox are not tested on a card. |
| A13, A14, A15 | Partial | Crop math is tested. View uncropped is missing. |
| A16 | Tested | A non-finite freehand path is rejected. |
| A17–A19 | Partial | Default layer only. Reader path was not changed. |
| A20–A24 | Not started | Thread link API only. |
| A25, A26 | Partial | New slides use the existing stack add. |
| A27, A28 | Partial | Cycle check exists. No history UI. |
| A29, A30 | Partial | Overlays are per selected id. |
| A31, A32 | Tested | No auto-copy. Explicit copy keeps the source. Cancel UI is missing. |
| A33 | Partial | Aspect warning helper exists. |
| A34–A38 | Not started | |
| A36 | Tested | Stale undo throws. |
| A39–A42 | Partial | Index, tag type, and destination parse exist. |
| A43–A55 | Not started | |
| A56, A57 | Partial | Conflict text is tested. Two windows are not. |
| A58–A61 | Not started | |
| A62 | Partial | Typecheck, lint, 320 unit tests, one Playwright annotation test, and the production build passed locally. The full Playwright suite and CI are not recorded yet. |
| A63 | Not started | CI has not been recorded for this branch. The installer has not been installed. |
| A64 | Implemented | PR #16 targets `feat/m10-linked-navigation`. PRs #11–#15 were still open and unchanged. |
| A65 | Not started | TESTING.md 11.1–11.8 and the older hand-checks are not done. |
