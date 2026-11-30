# CURSOR AGENT MASTER PROMPT — Creative Workspace M10

## Mission

Implement **M10 — Linked Navigation, Named Canvas Anchors & Pinned Workspaces** in the **Creative Workspace App** according to the owner's **17 final locked design decisions** and the companion file:

**`docs/M10_Consolidated_Design_Specification.md`** (copy the supplied file into the repo's established docs location if not already present).

**Repository:** `hooperart12-cyber/Creative-Workspace-App`  
**Parent milestone:** M9, branch `feat/m9-page-collections`, PR #14.  
**Required new implementation branch:** `feat/m10-linked-navigation` unless a branch already exists by that name; if so, inspect it before proceeding, never overwrite or reset it.  
**Required new PR base:** `feat/m9-page-collections`.  
**Prior branches:** M6 PR #11 → `main`; M7 PR #12 → M6; M8 PR #13 → M7; M9 PR #14 → M8.

**Do not merge, rebase, retarget, close, force-push, or squash the existing M6–M9 PRs.** Do not modify `main` to complete M10. Do not start M11, M12, cloud collaboration, AI functionality, or a visual redesign unrelated to M10.

You are **implementing an approved design**, not conducting another design-decision questionnaire. If implementation detail is unspecified, choose the smallest safe integration aligned with the codebase, document it, and proceed. Ask only when a genuine conflict would change a locked decision or destroy user work.

Your assignment includes planning, coding, tests, progress tracking, actual Electron UI verification where available, CI review, and an accurate final handoff. **Do the work, not just a gap analysis or a status report.**

---

## 0. Required initial repository inspection — no coding before this

1. Run `git status --short`, `git branch -vv`, `git log --oneline -15`, and `git remote -v`.
2. Fetch the latest remote state *without changing or rebasing any existing branch*. Verify the M9 head and the existing stacked PR bases using GitHub or git refs.
3. Inspect uncommitted changes and existing M10 branches/commits. Preserve work already present; **do not reset/clean a dirty tree**. Coordinate or report a blocker if safe branch creation isn't possible without disturbing it.
4. Read the supplied M10 specification **in full**, along with:
   - `docs/REQUIREMENTS.md` §§13–14
   - `docs/ROADMAP.md`
   - `docs/DECISIONS.md` (especially ADR-020 and ADR-021)
   - `docs/HANDOFF.md`
   - `docs/TESTING.md`
   - M9 specification and tracker, particularly its explicit exclusions and Reader memory policy.
5. Inspect code before naming or replacing existing functionality. At minimum examine:
   - `src/shared/destinations.ts`
   - `src/renderer/src/relations/navigate.ts`
   - `src/main/project/relations.ts`
   - `src/main/db/schema.ts` and Drizzle journal/migrations
   - `src/renderer/src/components/Sidebar.tsx`
   - `src/renderer/src/components/ProjectView.tsx`
   - `src/renderer/src/store/workspaceStore.ts`
   - `src/renderer/src/canvas/CanvasView.tsx`
   - `src/renderer/src/collections/ContentsList.tsx` and M9 collection repository
   - M5 command-palette/search code (`src/renderer/src/commands/`, `src/main/project/search.ts`, or current equivalents)
   - M8 board package and M9 collection package code.
6. Inspect current Electron multi-window project-opening behavior, app undo/revision guards, asset viewers, note/PDF heading capabilities, geometry helpers, and secure IPC validation.
7. Record existing assumptions, migration numbering, potential name collisions, and the specific modules to extend. Existing module paths above are **inspection clues**, not instructions to create parallel files or duplicate systems.

### Branch procedure

After the audit, check out the exact current **M9 branch tip** and create the new `feat/m10-linked-navigation` branch from it (or safely continue an already-existing correct M10 branch). Do not begin on `main` or on M8. Verify M10's ancestry and PR base before pushing. Keep M6–M9 open and unmerged throughout.

Create a milestone tracker such as `docs/M10_IMPLEMENTATION_TRACKER.md` with D01–D17 and acceptance tests T01–T55 marked **Not Started**, **In Progress**, **Implemented**, or **Tested**; update accurately after each checkpoint. Don't mark a behavior Tested unless evidence validates that behavior.

---

## 1. Immutable design contracts — D01 through D17

Implement **exactly** the selected options below:

1. **D01 = B** — Integrate Navigation into existing sidebar and optionally dock *navigation lists*, preserving existing shell/navigation.
2. **D02 = A** — Exactly **one master TOC entity per project**; opening two windows or duplicating a canvas card must never create another.
3. **D03 = B** — Nested manually ordered headings/entries, custom labels, collapse state, safe drag reorder and keyboard alternative.
4. **D04 = A** — **Manual TOC entry creation only.** No automatic generation from headings, boards, collections, or source scans.
5. **D05 = B** — Once a person manually creates a linked entry, its destination is stable-ID-based and **inherited** display label follows source renames unless entry label is custom.
6. **D06 = B** — M8/M9 destinations including boards, objects, PDF pages, stack/slides, supported headings, collections, exact pages, plus new named anchors; use the existing destination parser/router.
7. **D07 = B** — Stable named anchors at board coordinates, optionally following an object or defined region; accurate geometry under move/resize/rotate.
8. **D08 = B** — Navigate to an anchor's position with optional saved zoom/fit while preserving other windows' cameras.
9. **D09 = B** — Compact and expanded canvas appearances of the **same one** master TOC. Appearance deletion must not delete master TOC.
10. **D10 = B** — One project-owned Pins list with manual order and optional named groups.
11. **D11 = A** — **One collapsible shortcut list; normal click opens original.** No tabbed or side-by-side pinned preview panels.
12. **D12 = B** — An **explicit Preview** action can reuse existing suitable read-only viewers, with independent zoom/pan/scroll/navigation. If viewer lacks safe read-only mode, offer Open Original, not an invented viewer.
13. **D13 = B** — Open Here or Open in New Window, preserving independent navigation and editing sessions.
14. **D14 = B** — Integrate navigation/anchors/pins into existing M5 search/command palette where appropriate; no new relationship-graph search engine.
15. **D15 = B** — Context menus and drag/drop for creating entries/pins from existing objects, pages, or sidebar rows; safe insertion previews; source content never moved.
16. **D16 = B** — Keep unavailable destinations visibly unresolved; support Restore, Retarget, or Remove when applicable, with automatic same-ID reconnection on restore; no fuzzy-name substitution.
17. **D17 = B** — Preserve/remap eligible links in existing copy/package workflows; retain unresolved out-of-scope links; revision-safe shared data sync with per-window panel state.

**Do not relax these choices.** In particular, there is only one master TOC (D02), entries are manually created (D04), and Pins are a shortcut list, not a docking system for multiple media previews (D11). Do not create option C features where the user selected A or B.

---

## 2. Scope resolutions you must preserve

### Manual entries versus auto labels

D04 and D05 are compatible: adding an entry is manual; **display labels** may be inherited from the linked source, then update on rename. Changing an entry label makes it custom. Source changes must never auto-create/restructure TOC nodes.

### Pins versus previews

D01 allows a docked Navigation *list*; D11 limits Pins to one collapsible shortcut list; D12 allows a separate **explicit** read-only preview in existing viewers. Do not add persistent pinned media panes, multi-tab reference docks, or independent drawing/editing panes.

### Shared TOC versus canvas appearances

D02 singleton + D09 cards: the card only holds presentation/identity pointer. Copying/removing a card never duplicates/deletes the master TOC. Project-only singleton creation must be idempotent across two windows.

### New anchors versus legacy M8 camera snapshots

Existing M8 `{kind:'camera',boardId,x,y,zoom}` is by-value, not a stable named entity. M10 anchors require stable IDs and a new typed destination kind; legacy camera links must keep working. Use existing geometry and viewport APIs.

### Supported heading destinations

Do not assume all rich-text/PDF headings have IDs. Inspect Tiptap note contents and PDF outline capabilities. Support *precise* heading destinations only where stable heading IDs can be persisted and restored safely; never silently redirect to a same-named heading or a random page. If an adapter needs narrowly scoped M3B work, implement and test that without changing normal note content/formatting. Preserve a clear unsupported fallback where exact heading semantics are impossible.

### Scoped package imports

M8 board packages and M9 collection packages are **partial**. Do not force the entire master TOC into either package, invent a new TOC package type, or silently bind a foreign TOC appearance to the receiving project's singleton. Preserve/remap in-scope IDs; mark out-of-scope references unresolved. Existing project backup/export preserves M10 database rows.

### M9 Reader memory

Protect the exact last actively used Reader page/layout/zoom/pan, including multi-window conflict policy. Navigating to an exact page must resolve its UUID; simply inspecting a pinned preview must not accidentally update Reader resume. M9's flat collection TOC/bookmarks remain untouched.

---

## 3. Phase-by-phase implementation plan

Work through the phases in order. At each checkpoint, implement code and meaningful tests, update the tracker, and report completed work/known gaps. Don't stop after writing a plan.

### PHASE 0 — Audit, branch creation, baseline

- Complete section 0 inspection; verify the actual migration journal and existing M8/M9 policies.
- Create/continue a correct new branch stacked on M9.
- Install dependencies as needed; run the baseline `npm run typecheck`, `npm run lint`, `npm test` and relevant Playwright tests to establish the starting condition.
- Add the supplied design spec to the repository's `docs/` folder, ensuring content agrees with the 17 locked choices.
- Create M10 tracker, note existing unsupported exact-heading semantics and package constraints.
- Never misrepresent manual M8/M9 validation as complete unless verified.

**Checkpoint:** safe stack, baseline, migration strategy and complete D01–D17 implementation mapping.

### PHASE 1 — Project navigation data, identities, IPC and migrations

- Implement **one** project master TOC (single stable identity, no duplicate initialization).
- Implement nested TOC section/entry records with stable UUIDs, parent/sort, inherited/custom labels, revisions and trash state.
- Implement named anchors with fixed-point, fixed-region and follow-object geometry, camera mode, bounds and stale-target behavior.
- Implement Pins groups and shortcuts, project local and revisioned.
- Extend typed `Destination` schema safely for anchor (and precise heading/master TOC destination if needed). Extend parse/serialize/URL representation, resolver, remapping and availability checks. Do not break old kinds.
- Main-process validated IPC with revision checks and transaction boundaries. Preserve M5 migration recovery. Add indexes/size validation as appropriate.
- Unit-test singleton creation across opens, invalid parent/cycle, duplicate ordering, anchor validation, source label overrides, trash/restore, linked ID integrity, invalid URLs.

**Checkpoint:** data contracts and migration tests pass, and old project data opens.

### PHASE 2 — Sidebar Navigation, master TOC and Pins

- Integrate Navigation into existing sidebar rather than replacing Boards/Collections/Library.
- Master TOC editable nested hierarchy, manual add from picker, manual rename, drag ordering, collapse, keyboard movement, availability/status, repair actions.
- Inherited labels update on rename; custom labels remain unchanged. Do not auto-populate TOC.
- Single Pins list: add/unpin, group/ungroup, manual sort, open original, context menu and collapse; no media dock.
- Per-window collapse, scroll, selection and panel presentation; shared data synchronized via established broadcasts.
- Accessibility: keyboard traversal, focus and meaningful labels, explicit errors and stale-edit conflicts.

**Checkpoint:** functional sidebar TOC/Pins with UI tests and independent per-window view state.

### PHASE 3 — Named canvas anchors and navigation

- Board action `Create Named Anchor Here`; optional object/region follow creation; edit/rename/move/trash/restore.
- Fixed coordinate, fixed region with fit, object-follow normalized geometry, correct rotation/group/resize behavior using existing geometry helpers.
- Resolve and navigate by stable anchor ID; preserve M8 by-value camera destinations. Inactive window's canvas camera untouched.
- Extend existing Electron window-opening API to receive validated destination requests per new window rather than a mutable global shared target. Test two rapid requests and two independent sessions.
- Exact M8/M9 target navigation, including moved page UUIDs, PDF pages and stack slides. Supported heading navigation only if truly stable.

**Checkpoint:** named anchors work through edits, transformations, multi-window navigation and trash/restore.

### PHASE 4 — Master TOC canvas appearances and drag/drop

- Compact and expanded TOC canvas cards using existing `board_objects` conventions and normal grouping, locking, resize, z-order, copy/paste, undo, and trash behavior.
- Multiple appearances show one master TOC's content. A card stores view mode, not a shadow copy of the TOC tree.
- Allow dragging supported sidebar/source items onto the master TOC or Pins list. Preview create-link/pin destination and insertion point; never move originals.
- Keyboard/menu alternatives for all important pointer operations. Reject invalid/cross-project targets; cancel drop with no mutation.
- Test duplicate/undo/delete appearance, read-only expanded content navigation, and stable hierarchy ordering.

**Checkpoint:** canvas appearance and safe drag/drop operate in Electron.

### PHASE 5 — M5 search/palette, previews and headings

- Add actions and searchable results for master TOC entries, anchors and Pins through the actual M5 command palette/search facilities; don't create parallel search infrastructure.
- Maintain results and labels on rename, retarget, deletion/restoration; dedupe appearances as appropriate.
- Implement explicit Pin Preview using existing true read-only viewers, with independent camera/pan/scroll. Opening source remains primary click.
- Implement/verify precise supported heading links only after proving stable heading identity, rather than by name or ordinal.
- Test preview doesn't save artwork or M9 Reader resume accidentally. Test keyboard navigation.

**Checkpoint:** fast navigation/search/viewer integration without new reference panel.

### PHASE 6 — Integrity, copying, packages, conflicts, performance

- Extend M8 board packages and M9 collection packages only **as needed within their existing scope**; preserve allowed remaps and unresolved targets. No new master-TOC package/merge format or implicit project-TOC import.
- Verify M5 backup/export includes new tables and that restore preserves references; test old projects and failed migration rollback.
- Two-window contention: revision-checked TOC changes, anchor retargets, pin moves, drag reorders, independent list expansion and camera; safely recover from stale edits.
- Undo refuses to overwrite later changes. Large list performance (e.g., 1,000 entries; 100+ pins) remains responsive; use lazy data/virtualization where needed and document measured behavior.
- Security: validated destinations, normalized public URLs, no unsafe filesystem/protocol launches, no untrusted package data invoking IPC actions.

**Checkpoint:** copy/move/restore flows and concurrent window sessions verified.

### PHASE 7 — Final integration, UI verification, CI and installer

- Run existing unit and integration tests plus new M10 tests. Add real Electron Playwright smoke tests covering creating nested TOC entries, anchors, Pins, two canvas appearances, opening in a new window, and trash/restore.
- Run: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build`, `npm run test:e2e` (verify actual scripts first).
- Ensure M6/M7/M8/M9 regressions remain covered, especially exact Reader resume, stable IDs, links, original assets and text editor focus isolation.
- Verify the Windows/macOS CI jobs and the Windows installer build if the CI architecture supports it; check that an installer artifact actually exists before reporting it. A passing build does not mean a human installed it.
- Produce an actionable Windows hand-test checklist in `docs/TESTING.md` and update `docs/ROADMAP.md`, `docs/HANDOFF.md`, `docs/M10_IMPLEMENTATION_TRACKER.md`, and any decision-log ADR according to project conventions.
- Create a new M10 PR targeting **`feat/m9-page-collections`** if authorized repository/CLI tools support it. Otherwise provide exact manual PR steps, do not pretend it exists.

**Checkpoint:** verified milestone report with known limitations and accurate PR/CI status.

---

## 4. Required acceptance tests (from specification T01–T55)

Use the companion spec's entire 55-test matrix as acceptance criteria, not just the representative checks below. Prioritize high-risk tests:

**TOC singleton and manual-only policy**
- Opening two windows creates one master TOC UUID, not two.
- Nested sections accept reparenting and reject parent cycles.
- Existing project boards/notes do not auto-create TOC entries.
- Source rename updates inherited entry labels only; custom labels are unchanged.
- Copy two TOC cards; both display same TOC; trash one; remaining card and tree survive.

**Anchors and camera**
- Fixed-point and fixed-region anchors land on correct board/world region.
- Follow-object anchors track drag/resize/rotate/group geometry.
- Changing anchor target/zoom does not affect unrelated M8 camera links.
- Open in New Window navigates the *correct requested target*, not the most recent global request.
- Background window's canvas camera, selection and Reader state are not changed.

**Pins / viewers / search**
- Exactly one collapsible Pins list with manual groups; unpin never deletes the source.
- Normal click opens original; Preview only when genuinely read-only, with independent zoom/pan.
- Search/palette can find an anchor and TOC entry, and resolves their current destination.
- Keyboard focus in an active note remains in text editor; shortcut actions cannot delete/move linked source accidentally.

**Repair and packages**
- Trash source keeps its inbound references visibly unresolved; same-ID restore heals them.
- A similarly named object never causes silent remapping.
- Duplicate board retains shared TOC reference, not a second project TOC.
- Partial package import to another project preserves unresolved pointers without implicit TOC identity substitution.
- M9 collection package keeps its own established flat TOC/bookmark scope and does not export M10 project Pins/master TOC.
- M5 backup/restore includes new nav state and remains safe if a migration fails.

**Regression**
- M9 exact Reader page/layout/zoom/pan survives navigation, previews, opening different windows, and other changes.
- M6 tags, M7 stack slides, M8 connections/comments, M9 page moves and original artwork stay intact.
- No original image duplication occurs solely from adding TOC entries, anchors or pins.

Write unit tests for pure parsers, remapping, geometry and transaction logic; write integration tests for repository/SQLite/migration; write Playwright for actual user-visible UI. Do not claim a complete UI solely from unit tests. Report any manual Windows checks explicitly.

---

## 5. Detailed implementation policies

### DB and undo

Stable IDs and reference integrity are mandatory. New columns/tables must use the next valid Drizzle migration sequence and journal metadata; **never modify applied M8/M9 migrations in place**. Use transactions for multi-row tree edits, Pin groups and copy/remapping. Undo must be revision-safe and must not overwrite an edit from another window. Board copies and import must not produce a second TOC.

### Data/UI state separation

Project-shared: TOC tree, anchors, Pins/groups, labels, order, destinations.  
Window-local: open Navigation pane, TOC expansion/scroll/selected entry, preview zoom/pan, canvas viewport/selection and Reader session.  
Individual TOC canvas card: position, dimensions, compact/expanded display style.

### Security and source asset preservation

Only trusted typed destination kinds. Use existing URL allowlist and safe opener. Untrusted package data and drag/drop payloads must be parsed, validated, and permission-scoped before touching SQLite or opening targets. Never resolve ambiguous IDs by name or pull arbitrary paths from a TOC link. TOC/Pin creation cannot modify original source assets, document text, page artwork, or production metadata.

### UI expectations

Follow the existing app's visual language and keyboard conventions. No new full-screen navigation workspace or highly customized dashboard. Make user actions obvious: Add Section, Add Entry, Add Pin, Create Anchor, Edit Label, Move, Retarget, Preview where supported, Open Here, Open in New Window, Remove Shortcut. Unresolved links must remain legible and recoverable. Long trees should remain usable.

### No unintended scope creep

Do not implement:
- a second or per-board master TOC;
- TOC auto-population from headings/collections/boards;
- nested TOC entities or live TOC auto-restructuring;
- tabbed/side-by-side pinned media docks or editing within previews;
- cross-project global Pins or cloud accounts;
- M11 drawing annotations, M12 board snapshots, plot-roadmap animations or M10 tours;
- per-collection M9 TOC hierarchy or changed Reader resume behavior;
- new graph search, automated fuzzy link repair, macros or standalone TOC package format.

---

## 6. Commit, push and PR safety

- Implement on the new M10 branch stacked on **M9**. Keep user work in the working tree safe.
- Commit checkpoints with meaningful messages; push new branch to remote when appropriate and authorized.
- Create a PR targeting `feat/m9-page-collections`, never `main` or M8. Explicitly inspect `base` and `head` after creating.
- Leave PRs #11–#14 open and unmerged, unchanged in base or branch history.
- Do not force-push, merge upstream milestone branches, rebase old milestone branches, cherry-pick large histories, or delete other branches.
- Confirm the M10 branch is ahead of M9 by only M10's own commits. Record any upstream M9 movement without automatically rebasing.

---

## 7. Reporting contract

At the end of each phase, provide a concise checkpoint with: changed areas/files, decisions completed, tests executed with counts, current commit/branch, known limitations and next phase. **Distinguish implemented, tested and manually verified**.

At the final response, report:

1. M10 implementation status for **each D01–D17**.
2. High-risk acceptance tests T01–T55: passed/deferred/blocked and evidence.
3. Unit/integration/Electron Playwright test counts and failures, if any.
4. Lint/typecheck/format/build and cross-platform CI results.
5. Windows installer job/artifact availability and whether it was installed on a real PC (do not infer).
6. Existing M8/M9 regression tests and M9 Reader camera preservation.
7. Current M10 commit SHA, new PR URL and **base branch** or manual PR instructions if not created.
8. Proof that PRs #11–#14 remain open and unmerged.
9. Exactly what remains to hand-test on Windows and known intentional exclusions.

Do not claim success just because a file exists or some tests pass. If you hit a genuine blocker, report the exact failure, keep previous milestones safe, and leave accurate tracker state. **Do not begin M11.**

---

## 8. First action now

Perform Phase 0: inspect the current repository and Git state, read the companion specification in full, verify the existing M8/M9 navigation and migration interfaces, create the safe new M10 branch, run baseline tests, then continue implementing the approved phases. The user has already chosen all 17 decisions; no further product-design questionnaire is required.
