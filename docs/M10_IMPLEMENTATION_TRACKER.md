# M10 implementation tracker

Branch `feat/m10-linked-navigation`, from M9 `1f0ce6d`. Spec: `docs/M10_Consolidated_Design_Specification.md`. Decision record: ADR-022.

A row is **Tested** only when an automated test asserts that behavior. **Implemented** means the code is in the app and the matching test is still a hand check or only covers part of it.

## Decisions

| ID | Status | Where it lives |
|---|---|---|
| D01 | Implemented | `NavigationSection` in the existing sidebar. It is a list, not a new workspace. |
| D02 | Tested | `master_toc.singleton` rejects a second row. `ensure()` returns the same id. |
| D03 | Tested | Nested sections, cycle rejection, and Move up / Move down. Drag reorder is implemented. |
| D04 | Tested | Creating a board adds no entries. There is no generate command. |
| D05 | Tested | Inherited labels follow `boards.rename`. Custom labels do not. Use source label restores inheritance. |
| D06 | Implemented | Destination kinds `anchor` and `toc` extend the M8 parser. Collection, page, board, object, PDF, stack, and slide still parse. Heading is rejected (T12). |
| D07 | Tested | Fixed point, fixed region validation, and follow-object through move and resize. Rotation math is unit-tested. Groups have no extra transform (ADR-022). |
| D08 | Implemented | `anchorViewport` keeps the current zoom or fits the region. `navigateTo` runs in the window that asked. |
| D09 | Tested | Two `toc` cards store the same id. Deleting one leaves the list. A foreign id stays unresolved. |
| D10 | Tested | One pin table, named groups, ungroup keeps the shortcut, unpin keeps the board. |
| D11 | Implemented | The Pins block is one collapsible list. A click calls `navigateTo`. No preview pane is mounted. |
| D12 | Implemented | Preview is the image viewer, PDF reader, or stack viewer. Collection, page, and note return none. |
| D13 | Tested | `rememberLaunch` / `takeLaunch` keep two window ids apart. `window:openNew` stores the destination before load. |
| D14 | Implemented | Command palette commands and `nav:find`. No new search index. |
| D15 | Implemented | Board-row drop creates an entry. Move up, Move down, Add section, and Add entry do not need a drag. |
| D16 | Tested | A trashed board stays on the entry as unavailable. `restoreTarget` heals that id. Retarget is an explicit board choice. |
| D17 | Tested | Collection package manifest omits pin and section text. Snapshot keeps the new tables. Undo throws `NAV_CONFLICT` after a newer edit. Reader resume is unchanged by prepare and pin. |

## Acceptance tests

| Test | Status | Evidence |
|---|---|---|
| T01 | Tested | `navigation.test.ts` calls `ensure` twice and a second insert throws. |
| T02 | Tested | Two cards, delete one, one `master_toc` row remains. Live sidebar refresh is not a second automated window. |
| T03 | Tested | Cycle throw and a move to the root. |
| T04 | Implemented | Expansion is `sessionStorage` (`cw-toc-nodes`), so it is per window. No two-window UI test of scroll. |
| T05 | Tested | New board, zero nodes. |
| T06 | Implemented | Add entry and board drop. The source board is not moved. Not every menu path is in Playwright. |
| T07 | Tested | Rename updates the inherited label only. |
| T08 | Tested | `useSourceLabel`, and `displayLabel` falls back to the last known name. |
| T09 | Implemented | Reparent children and Delete subsection are separate buttons. |
| T10 | Implemented | `navigateTo` opens the destination board in this window only. |
| T11 | Implemented | Page prepare follows the page's current collection. PDF, stack, and slide still use the existing opener. Heading is not included. |
| T12 | Tested | `parseDestination({ kind: 'heading' })` is null. |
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
| T23 | Implemented | Image preview calls `setViewerObjectId` only. No byte copy in the pin test. |
| T24 | Tested | `previewKind` is `none` for a collection and a page, and `pdf` for a PDF destination. |
| T25 | Implemented | New-window IPC plus the navigation Playwright window. The camera in that window is not measured. |
| T26 | Tested | Two map keys return their own destinations. |
| T27 | Tested | Reader resume is equal before and after prepare and pin. |
| T28 | Tested | Both card rows contain the same toc id. |
| T29 | Implemented | Cards are normal `board_objects`, so move, lock, and undo use the existing object path. |
| T30 | Implemented | A board drop calls `addEntry` and does not call a board move. |
| T31 | Implemented | The row shows a ring while dragged. A drop with no payload returns. |
| T32 | Implemented | Move up and Move down call the same `moveNode` as a drag. |
| T33 | Implemented | Palette commands Open master contents and Pin this board, plus `nav:find` results. |
| T34 | Implemented | `find` reads live labels. It does not index canvas cards, so extra cards do not add hits. |
| T35 | Tested | Custom label remains and `available` is false until restore. |
| T36 | Implemented | Retarget writes only the board chosen in the select. No name match. |
| T37 | Tested | Card data is not a second toc. `remapDestination` does not retarget a `toc` id. |
| T38 | Implemented | `tocCardState` marks a foreign id unresolved. A full board-package import was not executed in this change. |
| T39 | Tested | Exported collection manifest has neither the pin label nor the section name. |
| T40 | Tested | `backup()` snapshot contains the toc, anchor, and pin rows. |
| T41 | Implemented | `renameToc` checks revision. Expansion is not in the project database. |
| T42 | Tested | A stale node undo throws `NAV_CONFLICT` and does not write. |
| T43 | Tested | Same conflict test. |
| T44 | Tested | A project created without `0009` still has its note after the migration, and the list starts empty. |
| T45 | Tested | 1,000 sections list in under 20 seconds. The sidebar shows 80 rows at a time, then Show more. |
| T46 | Implemented | Navigation is an extra sidebar section. Hiding the sidebar still uses the existing shortcut. |
| T47 | Tested | `npm test`: 39 files, 310 tests passed. Playwright: 44 tests passed, including `e2e/navigation.spec.ts` and the M9 collection specs. |
| T48 | Implemented | No change to collection `nav` tables or the flat contents editor. |
| T49 | Tested | Reader resume assertion in `navigation.test.ts`. |
| T50 | Tested | Asset count stays 0 across entries, an anchor, and a pin. |
| T51 | Tested | Local `typecheck`, `lint`, `format:check`, `npm test` (310), and Playwright (44) passed before the pull request. |
| T52 | Implemented | Recorded after the GitHub run. A local build is not that run. |
| T53 | Not started | Hand check 10.1–10.8. |
| T54 | Implemented | Palette and tree keyboard handlers exist. Not walked in Playwright. |
| T55 | Implemented | Branch was created from `1f0ce6d`. The pull request target is checked after it is opened. |

## Heading limit

Tiptap note documents and the PDF outline do not store a heading id that survives an edit. M10 does not add a `heading` destination. `cw://heading/...` does not navigate.
