# M10 implementation tracker

Branch `feat/m10-linked-navigation`, from M9 `1f0ce6d`. Spec: `docs/M10_Consolidated_Design_Specification.md`. Decision record: ADR-022.

A row is **Tested** when an automated test asserts that behavior. **Implemented** means the code is in the app and the matching acceptance check is still open. **Partial** means some of the required behavior is missing. **Excluded** means a locked decision prohibits it. Manual Windows checks stay in TESTING.md 10.1–10.8 and are not counted as automated.

## Decisions

| ID | Status | Where it lives |
|---|---|---|
| D01 | Implemented | `NavigationSection` in the existing sidebar. It is a list, not a new workspace. |
| D02 | Tested | `master_toc.singleton` rejects a second row. `ensure()` returns the same id. |
| D03 | Tested | Nested sections, cycle rejection, and Move up / Move down. Drag reorder is implemented. |
| D04 | Tested | Creating a board adds no entries. There is no generate command. |
| D05 | Tested | Inherited labels follow `boards.rename`. Custom labels do not. Use source label restores inheritance. |
| D06 | Partial | Note headings navigate by a stored UUID. PDF headings navigate by a named destination, and a missing name says it is unavailable. An outline item that is only a page position is not a heading destination. Page links remain. |
| D07 | Tested | Fixed point, fixed region validation, and follow-object through move and resize. Rotation math is unit-tested. Groups have no extra transform (ADR-022). |
| D08 | Tested | `anchorViewport` keeps the current zoom. Playwright opens an anchor at zoom 2 and a second window does not change that camera. |
| D09 | Tested | Two `toc` cards store the same id. Deleting one leaves the list. A foreign id stays unresolved. |
| D10 | Tested | One pin table, named groups, ungroup keeps the shortcut, unpin keeps the board. |
| D11 | Implemented | The Pins block is one collapsible list. A click calls `navigateTo`. No preview pane is mounted. |
| D12 | Tested | A pin preview opens the image viewer on `pin.png`. Collection, page, and note still return no preview. |
| D13 | Tested | `rememberLaunch` / `takeLaunch` keep two window ids apart. `window:openNew` stores the destination before load. |
| D14 | Implemented | Command palette commands and `nav:find`. No new search index. |
| D15 | Partial | Board, collection, page, PDF named-heading, and canvas drags set a stable-id payload. `dropPlacement` covers before, after, inside, and a bad payload. Playwright adds a canvas object from the menu and the image does not move. The test driver does not complete a browser drop. |
| D16 | Tested | A trashed board stays on the entry as unavailable. `restoreTarget` heals that id. Retarget is an explicit board choice. |
| D17 | Tested | Collection package manifest omits pin and section text. Snapshot keeps the new tables. Undo throws `NAV_CONFLICT` after a newer edit. Reader resume is unchanged by prepare and pin. |

## Acceptance tests

| Test | Status | Evidence |
|---|---|---|
| T01 | Tested | `navigation.test.ts` calls `ensure` twice and a second insert throws. |
| T02 | Tested | Two cards, delete one, one `master_toc` row remains. Live sidebar refresh is not a second automated window. |
| T03 | Tested | Cycle throw and a move to the root. |
| T04 | Tested | Playwright expands Season in one window. The other window stays collapsed, and its contents scroll stays at 0 while the first window is scrolled. |
| T05 | Tested | New board, zero nodes. |
| T06 | Implemented | Add entry and board drop. The source board is not moved. Not every menu path is in Playwright. |
| T07 | Tested | Rename updates the inherited label only. |
| T08 | Tested | `useSourceLabel`, and `displayLabel` falls back to the last known name. |
| T09 | Implemented | Reparent children and Delete subsection are separate buttons. |
| T10 | Implemented | `navigateTo` opens the destination board in this window only. |
| T11 | Tested | Playwright opens PDF page 2, a named PDF heading on that page, a stack slide, and an M9 page. A note heading rename, custom label, and deletion are in `navigation.test.ts`. |
| T12 | Tested | A heading payload with a title and no id is null. Playwright shows “That heading is unavailable.” for a missing PDF name and does not treat it as a match. |
| T13 | Implemented | Fixed-point resolve uses stored board coordinates. Sidebar board moves do not rewrite them. |
| T14 | Tested | NaN and zero-size regions throw. Fit zoom is capped. |
| T15 | Tested | Follow-object after move and wider resize. Rotation is unit-tested around the object's corner. |
| T16 | Tested | Delete the note, resolve fails, restore the same id, resolve works. |
| T17 | Tested | `anchorViewport` with `keep_zoom` keeps scale 2. Saved zoom is stored on the anchor. |
| T18 | Tested | Existing destination round-trip tests still pass. Camera links are not rewritten. |
| T19 | Tested | `movePages` then `prepare` returns the new collection id and the same page id. |
| T20 | Tested | Unsafe URLs still fail `normalizePublicUrl`. A bad destination is not inserted. |
| T21 | Tested | Group, ungroup, unpin. The board remains. |
| T22 | Implemented | Pins are one list. Preview is a separate button. |
| T23 | Tested | Playwright Preview opens the `pin.png` viewer. The image card is still on the board afterward. |
| T24 | Tested | `previewKind` is `none` for a collection and a page, and `pdf` for a PDF destination. |
| T25 | Tested | Playwright records the first window camera, opens a second window, and the first camera is unchanged. |
| T26 | Tested | Two map keys return their own destinations. |
| T27 | Tested | Reader resume is equal before and after prepare and pin. |
| T28 | Tested | Both card rows contain the same toc id. |
| T29 | Implemented | Cards are normal `board_objects`, so move, lock, and undo use the existing object path. |
| T30 | Tested | Adding a canvas object to the contents leaves its x, y, and the object count unchanged. A board drop still calls `addEntry`. |
| T31 | Tested | `dropPlacement` distinguishes before, after, and inside. A bad payload is null and adds nothing. |
| T32 | Tested | Playwright uses the keyboard to add a section, move it, open an entry, and pin the board. |
| T33 | Implemented | Palette commands Open master contents and Pin this board, plus `nav:find` results. |
| T34 | Implemented | `find` reads live labels. It does not index canvas cards, so extra cards do not add hits. |
| T35 | Tested | Custom label remains and `available` is false until restore. |
| T36 | Implemented | Retarget writes only the board chosen in the select. No name match. |
| T37 | Tested | Card data is not a second toc. `remapDestination` does not retarget a `toc` id. |
| T38 | Tested | Importing a board package into another project leaves one `master_toc` row. The foreign contents card and an out-of-scope collection stay unresolved. The in-scope anchor id is remapped. The image bytes are stored once. |
| T39 | Tested | Exported collection manifest has neither the pin label nor the section name. |
| T40 | Tested | A snapshot contains the rows, and `restoreProject` opens a project with the same contents, anchor, and pin ids. |
| T41 | Implemented | `renameToc` checks revision. Expansion is not in the project database. |
| T42 | Tested | A stale node undo throws `NAV_CONFLICT` and does not write. |
| T43 | Tested | Same conflict test. |
| T44 | Tested | A project created without `0009` still has its note after the migration, and the list starts empty. |
| T45 | Tested | 1,000 sections list in under 20 seconds. The sidebar shows 80 rows at a time, then Show more. |
| T46 | Implemented | Navigation is an extra sidebar section. Hiding the sidebar still uses the existing shortcut. |
| T47 | Tested | `npm test`: 39 files, 315 tests passed. Playwright: 46 tests passed, including `e2e/navigation.spec.ts`, `e2e/navigation-coverage.spec.ts`, and the M9 collection specs. |
| T48 | Implemented | No change to collection `nav` tables or the flat contents editor. |
| T49 | Tested | Reader resume assertion in `navigation.test.ts`. |
| T50 | Tested | Asset count stays 0 across entries, an anchor, and a pin. |
| T51 | Tested | Local `typecheck`, `lint`, `format:check`, `npm test` (315), and Playwright (46) passed on this branch. |
| T52 | Tested | GitHub Actions run 46550574017 on `416d297` succeeded for Windows, macOS, and the Windows installer. The artifact is `windows-installer`, file `Creative Workspace-Setup-0.1.0.exe`, 155949601 bytes, not expired. It was not installed on a PC. |
| T53 | Implemented | The features exist. TESTING.md 10.1–10.8 is still a manual Windows check and was not run on a PC. |
| T54 | Tested | Playwright focuses Add section, Move down, the entry, and Pin this board and presses Enter. Rename sets a custom label that survives a later board rename. |
| T55 | Implemented | Branch was created from `1f0ce6d`. The pull request target is checked after it is opened. |

## Heading limit

Note headings are destinations only when `headingId` is a stored id. Opening an old note does not invent ids. PDF headings are destinations only when the outline uses a named destination. A page-position outline item is not given a heading id, and a missing name does not jump to a different heading. There is no command that builds the contents list from headings.
