# Creative Workspace App — M10 Consolidated Design Specification

**Milestone:** M10 — Linked Navigation, Named Canvas Anchors & Pinned Workspaces  
**Status:** DESIGN LOCKED — 17 decisions, 2026-11-30  
**Implementation:** NOT STARTED by this document; no repository or pull-request changes have been made  
**Repository:** `hooperart12-cyber/Creative-Workspace-App`  
**Required parent:** `feat/m9-page-collections` (PR #14, unmerged)  
**Required new branch:** `feat/m10-linked-navigation` **if available**; inspect remote refs before creating  
**References inspected:** `docs/REQUIREMENTS.md` §§13–14, `docs/ROADMAP.md`, `docs/DECISIONS.md` (ADR-020/021), and the M8/M9 destinations, navigation, collection, sidebar, and packaging modules on the M9 branch.  
**Authority:** The 17 choices supplied by the project owner in the M10 conversation. If this document conflicts with a choice, that explicit choice wins. Follow existing validated project architecture rather than names invented here.

---

## 1. Executive specification

M10 is the **project-level navigation layer** above the Creative Workspace App's existing canvases, documents, assets, stacks, connections, and manga page collections. It supplies:

1. **Exactly one master Table of Contents (TOC) per project**, with arbitrary nested headings and manually created entries, custom labels, drag ordering, and collapsible sections.
2. **Stable named anchors on infinite boards**: fixed board-coordinate locations or locations that track an object or a defined region; saved zoom/fit behavior is optional.
3. **One project-level Pins area**: manually ordered shortcuts, optionally organized into named groups, in one collapsible list rather than a set of embedded reference panes.
4. **Navigation across M8 and M9 destinations**: boards, objects, PDF pages, M7 stacks/slides, supported document headings, collection entities, exact pages, and new anchors. Both current-window and separate-window opening must be supported without hijacking other sessions.
5. **Convenient appearances and entrypoints**: a Navigation section in the existing sidebar and optionally docked *navigation lists*, plus compact or expanded canvas appearances of the same single master TOC.
6. **Integration instead of duplication**: existing M5 command palette/search, M8 stable-ID destination parsing and repair, M9 page navigation and packages, existing viewers, local storage, and conflict-aware multi-window persistence.

M10 does **not** create additional TOCs, a separate full-screen navigation app, automatic TOC generation, synchronized multi-window following, embedded multi-panel reference workspaces, arbitrary cross-project destinations, M11 annotations, M12 snapshots, AI features, or a cloud backend.

### 1.1 Non-negotiable preserved behaviors

- M9's flat, **collection-local** TOC/bookmarks remain unchanged. The one **M10 master TOC** is a different project-level entity; it may *link to* a collection or page, but it does not become that collection's authored contents list.
- M9 Decision 8B continues to restore the **exact stable-ID page, Reader layout, zoom, and pan** from the last actively used Reader session. An M10 shortcut to a collection with no page target follows existing resume semantics; a shortcut to an exact page explicitly navigates there without corrupting stored resume through incidental previews.
- M8 canvas connections remain connections; a TOC entry or pin is **not** automatically a connection line, a tag, or an asset copy.
- Preserve M5 recovery/backup and Electron/SQLite architecture. Do not create a parallel persistence service.
- PR #11 M6, PR #12 M7, PR #13 M8, and PR #14 M9 remain **open and unmerged**. Build M10 as a new stacked branch targeting M9; no merging, rebasing, retargeting, or closing existing PRs.

---

## 2. Locked M10 decision ledger

| ID | Area | Locked choice | Normative consequence |
|---|---|---|---|
| D01 | Navigation entry point | **B** — Navigation section in existing sidebar, optional docked panels | Extend current shell; optional docks contain navigation lists, not a new full-screen workspace. |
| D02 | TOC scope | **A** — Exactly one master TOC per project | One project-owned identity; any number of appearances link to it. |
| D03 | TOC hierarchy | **B** — Nested headings and entries, manual drag ordering, custom names, collapsible sections | Author-managed tree, no nested TOC entities. |
| D04 | TOC creation | **A** — Manual entries only | No auto-generate-from-headings/boards/collections commands or background population. |
| D05 | Label updates | **B** — Stable destinations; source-derived labels update unless overridden | Updates apply to manually created entries with inherited labels. |
| D06 | Destinations | **B** — Existing M8/M9 targets, supported headings and anchors | Extend, do not replace, existing typed destination protocol. |
| D07 | Canvas anchors | **B** — Stable named coordinates, optional object/region following | Board-owned anchor IDs with deterministic geometry; source transformations handled. |
| D08 | Anchor camera | **B** — Saved position, optional zoom/fit; no other-window camera changes | Apply only in target window; no guided tours or forced cross-window navigation. |
| D09 | Canvas TOC appearances | **B** — Compact/expanded cards for one underlying master TOC | Separate view state; deletion removes card only. |
| D10 | Pin organization | **B** — One project Pins area with manual order and optional groups | No global cross-project pin collection. |
| D11 | Pinned panel layout | **A** — One collapsible shortcut list, click opens original | No built-in side-by-side/tabbed reference panes or unlimited floating panels. |
| D12 | Pinned previews | **B** — Reuse supported existing read-only viewers with independent zoom/pan/scroll/navigation | An explicit Preview action can use existing viewer in current/separate window; Pins area itself stays list-only. |
| D13 | Open destinations | **B** — Open here or separate window; preserve other sessions | Honor current focus/session state and existing window-opening capabilities. |
| D14 | Search/keyboard | **B** — M5 palette/search integration where appropriate | Search TOC entries, pins, anchors; no separate graph-search engine. |
| D15 | Entry creation | **B** — Menus and drag-and-drop with safe insertion previews | Drops create references, never move source assets/pages. |
| D16 | Broken destinations | **B** — Unresolved entries, repair/retarget/remove, stable-ID restore | Never delete silently or fuzzy-retarget. |
| D17 | Copy/packages/windows | **B** — Safe ID remapping, retained unresolved targets, revision-aware sync with independent UI panels | Transactional edits, per-window presentation state; honor existing package scopes. |

---

## 3. Ambiguities reconciled and prerequisite dependencies

These are binding scope interpretations, **not extra decisions**.

### 3.1 D04=A versus D05=B — manual entry creation, live source labels

There is **no automatic entry generation** in M10. A person explicitly adds an entry (from a context menu, drag, picker, or Add action). At creation, a link can default to a **source-derived display label** (e.g., the board name “Cash Character Designs”). The owner may change the label, which switches it to **custom**. Source renames update only entries still using **inherited** label mode. Renames do **not** add, delete, move, or nest TOC entries. A manually created *unlinked heading* always has a custom label. “Generated Entry Updates” is interpreted strictly as *label/destination freshness* for manually created entries.

### 3.2 D01=B and D11=A, with D12=B — navigation dock versus reference viewer

D01 allows a dockable/collapsible **Navigation list** or the normal sidebar Navigation section, not a dockable media viewer. D11 explicitly limits Pins to **one collapsible shortcut list**, with groups inside it. Clicking a pin opens its original destination. D12 adds an optional **Preview** action using the app's *existing read-only viewer capability* for supported assets/documents/images/collection content, with independent viewer camera/scroll, in a regular or separate window when the current viewer supports that. It does not authorize persistent pinned media tabs, side-by-side previews, editing inside the preview, or a second window-manager system. For content lacking a genuine read-only viewer, provide Open Original (not fake read-only mode).

### 3.3 D02=A and D09=B — one TOC, many appearances

Create one stable master TOC per project, with many `board_objects` appearances of type consistent with existing canvas card conventions. Compact/expanded settings, dimensions, and placement belong to each appearance. Tree nodes, hierarchy, destinations, names, and ordering belong to the **single TOC**. Removing an appearance never removes the TOC or its nodes. A TOC is not independently copied as a new TOC; copying a canvas appearance in the same project adds another appearance referencing the one master.

### 3.4 Supported headings are not automatically equivalent to stable headings

Current M8 `Destination` supports board, object, PDF **page**, stack, slide, camera, URL, collection, and page. It does **not yet declare a stable heading destination**. Implementation must inspect M3B/Tiptap note documents and PDF outline navigation before adding this. Only claim a heading-level link where a **persistent unambiguous heading identity** and restoration can be guaranteed. Prefer stable heading IDs in structured note data where migration-safe, and PDF named destinations/page anchors where supported; keep the page-level PDF fallback. Do **not** use heading title or its transient array index as permanent identity, and do not silently redirect to a nearby heading. Explicitly track unsupported precise heading cases and test them.

### 3.5 New anchors versus M8 camera snapshots

M8 already has an immutable-by-value `camera` destination (`boardId`, `x`, `y`, `zoom`) that stores a position directly in a link. M10's **named anchor is a distinct shared entity with a stable UUID**; multiple links/pins follow that anchor when it is moved or its tracked object changes. Add an `anchor` destination kind with an anchor ID (and optional board ID for validation), not a set of copied camera coordinates. Do not modify preexisting camera-link semantics or silently migrate them.

### 3.6 D07 tracked regions and transforms

A **fixed region** may be a named board-coordinate rectangle with a camera fit target. A **tracked region** attaches to an existing object's geometry (e.g., normalized local coordinate or region inside object bounds) and follows translation/resize/rotation using the app's actual geometry conventions. Define what “follow” means for transformed objects and test it. If the source is trashed, display anchor unavailable instead of snapping to a seemingly correct but stale point. Moving a board or rearranging its sidebar entry does not change board-world coordinates.

### 3.7 Packaging scope versus project-level TOC identity

Existing M8 board packages and M9 collection packages are **partial exports**. They cannot automatically contain or overwrite the entire project master TOC. D17 therefore means: **project backups/project exports preserve the full master TOC; eligible local link references inside partial exports are preserved/remapped, while out-of-scope TOC/anchor/pin targets become explicit unresolved references or remain external project-local IDs (as validated by the existing package contract)**. Do not add a new TOC-package/merge format. Never create a second master TOC when importing a board package.

### 3.8 Branch readiness and existing UI architecture

As inspected on 2026-11-30, PR #14 (`feat/m9-page-collections`) exists and is open, with M8 as its base. M5 provides a command palette and project search; M8 provides typed `src/shared/destinations.ts` and `src/renderer/src/relations/navigate.ts`; M9 provides collection and page IDs, local contents, and Reader memory. The M10 Cursor agent must **reinspect** branch state, file names, DB journal and CI before coding. M9's manual validation status is separate from M10 feature implementation; don't relabel M9 as released without evidence.

---

## 4. User journeys (OPU examples)

### Journey A — Create the only project TOC

In OPU, the user expands **Navigation → Master Contents** in the existing left sidebar. The project already has a singleton master TOC, initially empty. They manually add:

```
OPU — Master Contents
├─ Season 1                       [heading]
│  ├─ Chapter scripts             [heading]
│  │  ├─ Chapter 1 Script         [linked note/document]
│  │  └─ Chapter 2 Script         [linked note/document]
│  ├─ Manga pages                 [heading]
│  │  ├─ Chapter 1               [M9 collection]
│  │  └─ Chapter 3 — Page 18     [specific M9 page]
│  └─ Key scenes                  [heading]
│     └─ Rooftop Concert         [named board anchor]
└─ Character Development         [heading]
   ├─ Cash Designs               [nested board]
   └─ Cash Expressions           [M7 stack slide]
```

They drag Chapter 3 under another heading. They rename an entry “Rooftop Scene” without renaming the underlying anchor or board. A TOC link opens the exact referenced item. No existing sidebar folder or collection is rearranged by this TOC edit.

### Journey B — Navigate a massive scene-planning board

The user is on a huge Season 1 planning canvas. They save a named anchor **Rooftop Concert — Reveal** at a selected world coordinate, choose **Fit region** (or optional saved zoom), and add it manually to the master TOC. They later move the referenced storyboarding object; if the anchor is bound to that object, its target follows. Another unrelated board anchor remains fixed. Clicking the TOC entry navigates only the current window to the anchor; another window showing Cash's character sheet does not jump.

### Journey C — Keep references accessible without copying images

The user pins **Cash Character Sheet**, **OPU Outline**, and **Chapter 3** in a group called **Current Work**. The Pins list stays collapsible in Navigation. A normal click on Cash opens the existing item. An explicit Preview action (only if the target has an appropriate viewer) opens a read-only image/document viewer with its own zoom and pan. The image remains one original asset, with no duplicate asset bytes and no new persistent tiled-reference workspace.

### Journey D — Reader state is protected

Clicking a project-TOC entry that targets **Chapter 3** opens M9 according to its existing collection-navigation behavior; the Reader is not reset to Page 1. An entry targeting **Chapter 3 Page 18** opens that precise page via its stable ID, using the supported page-hand-off behavior. Viewing a pinned preview does not steal Reader resume ownership or overwrite an inactive Reader's exact page/layout/zoom/pan. Multiple Reader sessions still use M9's last-actively-interacted policy.

### Journey E — Deleted link, restored item

The user trashes a referenced board. The TOC entry and Pins shortcut remain visible as **Unavailable destination**, retaining their original ID and user-edited label. Clicking it provides Restore / Retarget / Remove where applicable. Restoring the same board ID automatically makes the link functional. Renaming some unrelated board to the same title does **not** retarget the link.

### Journey F — Copy an entire board, then export it

A canvas board has two appearances of the master TOC plus an object link to a named anchor. Duplicating it inside the same project creates new board/card IDs while both TOC cards still reference the one project master TOC; internal object links remap only for copied objects. Exporting the board as a portable package does not implicitly include the project-wide TOC; importing to another project preserves or flags unresolved project-scoped navigation references without constructing another TOC or matching objects by name.

---

## 5. Information architecture and screen rules

### 5.1 Existing sidebar

- Add a **Navigation** section alongside the existing Boards, Library, Collections, and other sidebar affordances; avoid replacing their hierarchies.
- Expandable **Master TOC** row, plus a **Pins** row/list. Both may be visible at the same time. Store sidebar collapse state per window or locally using established preference patterns, not project content revisions.
- `Add section`, `Add entry`, `Add pin`, `New pin group`, `Create anchor` context actions are available only where relevant.
- A user may optionally dock/pop out the **navigation list surface** into the supported app shell, but this is not a new floating media panel or a second master TOC.
- Primary navigation remains possible by keyboard; visible focus styles and accessible names required.

**Textual layout**:

```
Project
  Boards
  Collections
  Asset Library
  Navigation  ▾
     Master Contents  ▾
        > Season 1
          Chapter 3 → [Collection]
          Rooftop → [Board anchor]
        > Characters
     Pins  ▾
        > Current Work
          Cash Character Sheet
          Master Outline
```

### 5.2 Master TOC editor and tree behavior

- One project-owned master TOC, with an editable name if supported by the existing shell (do not create a second TOC).
- `section` nodes are headings/containers with no destination by default; `entry` nodes are manually added links. Optionally allow a linked heading if the same node type supports it, but never let a destination be inferred silently.
- Any number of nesting levels within reasonable safety limits; reject cycles, self-parenting, invalid parents, duplicate sibling fractional-order ties, and stale revisions.
- Drag reorder can move nodes before/after/into an eligible section, with a ghost and precise insertion line. Expand-on-hover and auto-scroll for long trees. Cancellation leaves data unchanged.
- Keyboard alternatives: Up/Down traversal, Left/Right collapse/expand, Enter to navigate/edit as appropriate, menu-based Move before/after/into. Do not steal shortcuts from focused Tiptap/editor fields or the canvas.
- For entries: **Destination**, **Label mode** (`inherited`/`custom`), **Custom label**, optional local icon/type indication. `Inherited` displays the current source title (with safe fallback to last-known text), recalculating on source rename without implicitly saving changes to the TOC itself.
- A quick `Rename entry` defaults to custom label. Optional `Use source label` resets label mode to inherited.
- Expand/collapse state is presentation-only. The project stores hierarchy/order and entry identity; each window stores its own expansion/scroll/selection.
- Deleting a section prompts whether to reparent children or trash the subsection; never silently delete nested references.
- Deleting a linked entry removes the TOC entry **only**, not the destination.

### 5.3 Canvas appearances of the master TOC

- Add a canvas object type/appearance compatible with M2/M8 architecture, storing `masterTocId` plus independent presentation data (`compact` or `expanded`, dimensions, display preferences).
- **Compact**: title, number of entries or a short preview, and Open TOC.
- **Expanded**: visible scrollable subset of the actual hierarchy, heading/entry row affordances, stable click navigation; make editing explicit through the TOC editor to keep canvas pointer behavior predictable.
- Multiple boards can display appearances of the **same** master TOC, live-updating when the underlying tree changes.
- Drag/resize/group/lock/z-order/undo behavior should reuse canvas conventions. Canvas card deletion affects appearance only.
- Copying TOC appearance inside the same project retains the same TOC identity. In cross-project partial packages, a reference to another project's TOC cannot silently bind to the destination project's singleton; it remains clearly unresolved or is explicitly remapped only with a supported, confirmed import operation.

### 5.4 Named canvas anchors

**Creation entrypoints:** board context menu (`Create Named Anchor Here`), object/region context menu (`Create Anchor for Selection`), and TOC/pin destination picker; all require a name. Create anchor separately from TOC/pin inclusion (not every anchor needs to appear in either list).

Anchor models:

- `fixed-point`: board-local world `x`, `y`; optional saved viewport zoom, validated within current app limits.
- `fixed-region`: board-local rectangle `(x, y, width, height)` with optional `fit` behavior.
- `follow-object`: `boardId`, `objectId`, normalized point/region within that object's geometry, optional zoom/fit. Move, rotate, resize, or group-transform update the resolved location through geometry helpers, not by duplicating anchor rows every frame.

A region attached to an object is not an M11 annotation or drawing overlay. Anchor affordance is a lightweight navigation marker/outline visible only in relevant navigation/edit mode, optionally hidden during normal artistic work. Clicking the anchor list row navigates; dragging/repositioning the marker updates an anchor only under an explicit edit action.

**Camera policy**: existing global/window canvas settings remain defaults for ordinary navigation. An anchor can specify `keep-current-zoom`, `saved-zoom`, or `fit-region` where meaningful. Center target correctly from world coords and viewport dimensions; clamp zoom via existing canvas controls. Inactive windows never change. Legacy M8 `camera` destinations still behave as previously implemented.

Anchor rename/move preserves UUID and all inbound references. Board move/rename preserves target IDs. Trash/deletion yields unavailable state until stable-ID restoration; no fuzzy target replacement.

### 5.5 Pins list, groups, and read-only preview

- Exactly one **project-owned Pins collection**. Zero or more user-created groups; manual drag ordering within/between groups. Ungrouped pins remain allowed.
- Each pin is a shortcut object with stable ID, destination, label (inherited or custom), group ID (nullable), sort key, and revision. A pin can point to the master TOC itself without copying its entries.
- **Primary click:** open original destination in current window using existing navigation. Context menu: Open Here, Open in New Window, Preview (if supported), Rename Label, Move to Group, Unpin, Retarget.
- **Preview:** use existing `ImageViewer`, PDF reader, stack/gallery viewer, document read-only view, or M9 Reader/Artwork Review capabilities *only when a safe read-only invocation exists*. Open it independently in an existing supported window surface. Avoid saving production status, modifying source files, or changing the M9 last-used Reader resume merely by previewing.
- No embedded pinned previews, persistent side-by-side content panels, editable preview, tabs, or arbitrary new floating-window arrangement.
- Unpin removes a shortcut only. Deleting a group asks to move pins to Ungrouped or remove shortcuts; source content never deleted.
- Pinning the same destination more than once is allowed only if it adds useful distinct label/group context; otherwise warn on duplicates rather than silently creating dozens.

### 5.6 Destination picker, navigation, opening in a new window

Destination picker should reuse M8's typed destinations with M9 page and collection IDs. Show target kind, contextual hierarchy, and current availability. “Copy Link” and `Add to Master TOC`/`Pin` work for supported real objects, not guessed targets.

**Opening here:** reuse `navigateTo` or its extended router to land on the precise target in the current window. For a PDF destination, honor page number. For a slide, honor exact slide ID. For an M9 page, honor stable page ID. For supported headings, land on that exact heading; do not fallback silently if precision is unavailable.

**Opening separately:** reuse the existing Electron multi-window project-open mechanism; pass a *validated serialized destination* through a secure IPC/launch handoff, then invoke the same navigation router in the new window. Do not use global last-navigation state that could misroute concurrent requests. New window may show the same project but must not steal focus/camera/selection in another window. If app does not yet support arbitrary destination new-window opening, implement a small typed extension to its existing window IPC, not a new browser-window subsystem.

### 5.7 Search and command palette

- Extend M5 command palette with actions such as **Open Master TOC**, **Pin Current Item**, **Go to Anchor**, **Go to Pin**, and a search of TOC entries/anchors/pins (subject to suitable existing UX).
- Extend current project search *where appropriate* through the same search architecture and tagging/search filters, but no new M10-only global graph-search engine. Keep results correctly type-labeled and navigable.
- Search index should track user labels, inherited source names and selected anchor titles. Avoid duplicate results from many canvas appearances unless the appearance itself is the search target.
- Index maintenance must remain correct on rename, retarget, trash, restore, import, and migration. Provide a documented rebuild strategy or join-backed query for small navigation tables; do not permit stale empty results.
- No change to M9's Decision 15B **collection-local** advanced page filtering; adding *navigation entry* results to M5 project search does not turn the M9 Planner into a saved global page query.

---

## 6. Destination compatibility matrix

| Existing / new target | Identity | Navigation behavior | Unavailable behavior |
|---|---|---|---|
| Board | Board UUID | Open exact board | Retain entry; repair/restore |
| Board object | Board UUID + object UUID | Open board; select/fit item | Unresolved if trashed |
| Existing M8 camera link | Board UUID + value x/y/zoom | Preserve legacy snapshot behavior | Board unavailable if deleted |
| **M10 named anchor** | **Anchor UUID** (+ board validation) | Resolve anchor geometry/zoom, open board and center | Mark unavailable; no stale-coordinate fallback |
| PDF page | Board object UUID + page index | Existing PDF reader exact page | Missing file/object warning |
| Supported document heading | Document/object UUID + stable heading identifier | Open exact heading in existing viewer/editor | Unresolved if heading deleted; never rebind by text alone |
| M7 stack | Board object UUID | Existing stack viewer | Unresolved/restore |
| M7 slide | Board object UUID + slide UUID | Existing exact slide navigation | Unresolved/restore |
| M8 external URL | Validated URL | Existing safe external opener | Show blocked/unavailable as appropriate |
| M9 collection | Collection UUID | Existing Planner/collection opening; preserve Reader state | Unresolved/restore |
| M9 page | Collection UUID + stable page UUID | Open exact page in supported Planner/Reader route | Unresolved if page trashed/moved without updated collection routing |
| M10 master TOC | Project-singleton ID | Open project TOC list | Locally intrinsic; no external project auto-binding |

**Moved pages:** M9 can move a page to a different collection without changing page UUID. Navigation should either resolve current owner by page UUID, or safely update/repair stored collection context when a move completes. Do not silently navigate to the old collection's same numbered page.

**URL handling:** use existing M8 `normalizePublicUrl`/`links:open` restrictions and deny unsafe schemes/private-host previews. Never allow forged JSON from drag/drop or packages to cause filesystem paths, scripts, or arbitrary Electron IPC execution.

---

## 7. Proposed persistent data contracts (adapt after repository audit)

These are conceptual names; use Drizzle naming conventions, schema indexes and migration-journal order in the real repository. All shared content is project-local in existing SQLite, not global browser storage.

### 7.1 Master TOC singleton

```
master_toc:
  id UUID (stable), project-local singleton enforced by DB invariant
  title string (default "Master Contents")
  revision integer
  created_at, updated_at

toc_nodes:
  id UUID (stable)
  toc_id UUID -> master_toc
  parent_id UUID nullable -> toc_nodes (must share toc)
  node_type 'section' | 'entry'
  destination JSON nullable, validated with existing shared parser
  label_mode 'inherited' | 'custom'
  custom_label string nullable
  last_known_label string nullable (display fallback only)
  order_key integer/fractional/rank string compatible with app
  revision integer
  deleted_at nullable
  created_at, updated_at
```

Atomic move/tree reorder validates no cycles, parent existence, data revision and sibling order in one DB transaction. A root TOC can have no nodes. The project's single TOC exists even if no canvas appearance exists. Do not allow a second master TOC through copy, import or repeated initialization.

### 7.2 Named anchors

```
nav_anchors:
  id UUID
  board_id UUID -> existing boards
  name string
  mode 'fixed_point' | 'fixed_region' | 'follow_object'
  x,y,width,height normalized/validated in board coordinates, as applicable
  object_id UUID nullable
  normalized_offset_or_region JSON nullable
  camera_mode 'keep_zoom' | 'saved_zoom' | 'fit_region'
  saved_zoom number nullable
  revision integer
  deleted_at nullable
  created_at, updated_at
```

For `follow_object`, store normalized local geometry relative to object bounds and resolve via current transform helpers. Prevent NaN/Infinity and invalid rectangles. Avoid bounding-box drift on rotate; test with actual M2 geometry.

### 7.3 Pins

```
pin_groups:
  id UUID
  name string
  order_key
  revision
  deleted_at nullable

nav_pins:
  id UUID
  group_id UUID nullable
  destination JSON validated (anchor/TOC/M8/M9)
  label_mode 'inherited' | 'custom'
  custom_label string nullable
  last_known_label string nullable
  order_key
  revision
  deleted_at nullable
  created_at, updated_at
```

Group/pin ordering and renaming are shared project data. Pinned-list collapse state, scroll, preview viewport, current TOC expansion, and selected navigation row are **per-window view state**, persisted with existing session/local preference mechanisms only where appropriate. No new cloud state.

### 7.4 Canvas appearances

Reuse `board_objects` for master-TOC canvas appearances, using the current `type`/`data` schema's allowed pattern (inspect existing M9 collection-card behavior). Data contains stable master TOC ID and per-card view mode. No duplicated TOC node tree in card JSON.

### 7.5 Validation and concurrency

- Project main process is the authoritative writer, as in existing IPC architecture. Validate typed payloads before DB mutation; reject UUIDs of unrelated projects, cycles, malformed destinations, extreme lengths, unsafe URLs and oversized payloads.
- `revision`/compare-and-swap for node edits, anchor changes, pin renames/moves, section move operations and canvas appearance updates, returning clear conflict errors.
- Atomic, undoable create, move, group, retarget, trash and restore. Undo must refuse to overwrite newer changes from another window; preserve unsaved local text for conflict resolution.
- Broadcast ordinary existing project-change events so all windows refresh shared navigation data. Never broadcast or impose one window's camera, open panels or scroll state as project-wide state.
- Apply migration safely with M5 pre-migration recovery. Backup includes new database rows. Idempotent creation of the singleton; old M8/M9 projects unaffected. No data loss on failed migration.

---

## 8. Detailed behavior on content changes

| Action | TOC | Anchors | Pins | Canvas appearances / other windows |
|---|---|---|---|---|
| Rename source board/note/page | Inherited label updates, custom label stays | Name stays unless explicitly edited | Inherited label updates | Preview refreshes without moving other windows |
| Move/reorder source page | Stable page UUID resolves new owner/order | N/A | Preserves exact page target | Other windows keep current navigation |
| Move/resize/rotate followed object | TOC anchor link still targets same ID | Resolved position follows geometry | Anchor pin follows | Do not rewrite references on each canvas frame |
| Delete/Trash source | Entry visible unresolved | Anchor unavailable if target invalid | Pin visible unresolved | No guessed replacement |
| Restore same source ID | Entry becomes valid | Anchor becomes valid | Pin becomes valid | No duplication |
| Delete TOC entry | Remove only that entry | Untouched | Untouched | Card appearances continue showing remaining tree |
| Delete one TOC appearance | Master TOC remains | Untouched | Untouched | Other appearances remain |
| Unpin source | TOC unchanged | Untouched | Remove shortcut only | Source content unchanged |
| Duplicate board in same project | Reference to shared TOC remains same | Remap internally copied object anchors only if explicitly cloned by copy semantics; else retain original | No new pins by default | Canvas appearances receive new appearance IDs |
| Import partial package | Do not create second master TOC | Remap in-scope anchors where included by established package rules | No implicit global Pins import | Out-of-scope targets unresolved, not name-rebound |

**Recovery presentation:** unresolved rows display the last-known label, type, and reason; menu actions **Locate/Restore** when available, **Retarget** with explicit selection, **Remove shortcut/entry**, and Cancel. Do not count unresolved as successfully navigated.

---

## 9. Performance, accessibility and UX acceptance

- Project may have extensive canvases and collections. Sidebar TOC should support hundreds/thousands of entries without blocking canvas interactions; apply tree virtualization where measurement indicates need, lazy expansion, capped result counts or paging in the existing search system.
- Do not eagerly open or decode original images merely to render pin/TOC rows. Tiny icons/metadata are sufficient. Preview fetches only on explicit action through existing media systems and caches.
- Key features must be keyboard reachable, including adding, editing, moving, collapsing, retargeting and activating entries. Maintain screen reader labels for destination type, availability, current row, group/level and link action.
- Clear visual distinctions: section vs link, inherited vs custom labels, available vs unresolved, pin vs TOC entry, canvas appearance vs underlying master TOC.
- Avoid more than one project-level master TOC, even if multiple canvases show cards or multiple windows open it.
- No new user-configurable automation rules or search expression language.

---

## 10. Integration contracts by prior milestone

| Milestone | Reuse / protection |
|---|---|
| M0–M2 | Electron project windows, board/folder tree, canvas geometry/transforms/camera, canvas cards and undo. |
| M3A/M3B/M3C | Read-only image, text/heading (only with stable precision), PDF page viewers; don't alter note content or originals during navigation. |
| M4 | Asset Library identity and deduplication; pins/TOCs are pointers, not new assets. |
| M5 | Command palette/search/FTS as appropriate, backups, migration safety, session handling, clipboard security and shortcut isolation. |
| M6 | Existing tags untouched; M10 may expose navigation target labels in search but must not propagate tags through links. |
| M7 | Stack and slide UUID destinations; slide-level navigation honors exact slide identity, no automatic stack duplication. |
| M8 | Extend `Destination`, `parseDestination`, URI/serialization/remapping, `navigateTo`, unresolved/repair and existing board-package import/export. M8 connections/comments unaffected. |
| M9 | Link to collection/page stable IDs; preserve flat local TOC, bookmarks, exact Reader camera resume, and the collection package scope. Project search integration must not expand M9's collection-local filtering. |

---

## 11. Implementation phases and checkpoints

**Phase 0 — Audit and safe branch setup.** Inspect current HEAD/migration, CI, M5/M8/M9 modules, and current PR bases; create a *new* M10 branch from `feat/m9-page-collections` without touching existing PRs. Create tracker/docs entry marked not started. Preserve changes already in working tree.

**Phase 1 — Typed destination and persistence foundations.** Singleton master TOC, nested nodes, anchor and pin tables, migrations, revision-safe repository/IPC, parsing, remapping and source label resolver. Unit tests for IDs, cycles, atomic reorder, independent aliases, missing targets.

**Phase 2 — Sidebar Master TOC and Pins list.** UI tree/list, manual add/rename/reorder/group, collapse, keyboard accessibility, availability indicators, conflict notices, existing-sidebar preservation. No auto-population.

**Phase 3 — Anchors and precise camera navigation.** Fixed point/region, object-follow, optional zoom/fit, edit marker affordance, accurate transform/camera math, new-window destination IPC. Preserve existing M8 camera behavior.

**Phase 4 — Canvas TOC appearances and drag/drop.** Compact/expanded independent cards, reuse M2 canvas actions, manual drag entry/pin creation, safe insertion/drop previews, no source relocation.

**Phase 5 — Search and read-only preview integration.** M5 search/command palette extensions, Pin Preview via existing viewers, failure states, heading precision support only after actual source investigation, no embedded pinned media layout.

**Phase 6 — Copy/export/restore/multi-window reliability.** Package-scope behavior, unresolved targets, restoration, cross-window conflict checks, undo, backup/migration, keyboard and performance tests.

**Phase 7 — Integration and beta verification.** Full unit/Playwright suites, `lint`, `typecheck`, `format:check`, build, Windows/macOS CI, Windows installer build, manual Windows checklist, accurate tracker/PR report. Do not claim Windows installation if not performed.

The phase names are work packages, not permission to skip acceptance criteria or force a user interview at every phase. Cursor should flag any engineering ambiguity that would change a locked choice, but otherwise implement.

---

## 12. Test matrix and acceptance criteria

The following tests must be covered by unit/integration/component or actual Electron Playwright tests as appropriate. Keep test evidence associated with the corresponding decision in `docs/M10_IMPLEMENTATION_TRACKER.md`.

### Project singleton, hierarchy and labels

- **T01 / D02:** Creating/opening one project through multiple windows yields the *same* master TOC ID, never duplicates.
- **T02 / D02/D09:** Create two TOC canvas appearances, edit a node in sidebar; both update; deleting one card leaves TOC and other card.
- **T03 / D03:** Move nested sections among siblings, preserve ordering and stable node IDs; reject cycles/self-parenting.
- **T04 / D03:** Collapse one section in Window A; Window B's expansion and scroll remain unchanged.
- **T05 / D04:** Blank project starts with empty TOC; renaming/creating boards does *not* auto-add entries.
- **T06 / D04/D15:** Add entries manually from picker, context menu and drag; source content and its hierarchy stay unchanged.
- **T07 / D05:** Rename source with inherited label; TOC text updates; custom label does not change.
- **T08 / D05:** `Use source label` restores inheritance; last-known label shown if target unavailable.
- **T09 / D03:** Deleting section asks Reparent or Delete subtree; no silent child loss.

### Destination and anchor precision

- **T10 / D06:** Navigate to board and exact object without changing wrong board or another window.
- **T11 / D06:** Navigate to PDF page N, M7 stack/slide UUID, M9 collection/page UUID, and supported precise heading.
- **T12 / D06:** Unsupported precise heading link is not represented as a working exact-heading destination.
- **T13 / D07:** Fixed-point anchor navigates to same world coordinate after board sidebar move/rename.
- **T14 / D07:** Fixed-region anchor honors area and fit; rejects invalid dimensions/NaN.
- **T15 / D07:** Object-follow anchor moves with object translation and remains correct through proportional resize, rotation and group transformations, using existing geometry semantics.
- **T16 / D07/D16:** Trashing tracked object marks anchor unavailable; restore same object ID repairs it without guessed snap.
- **T17 / D08:** Anchor with saved zoom restores target viewport only in active window; `keep-current-zoom` retains current scale.
- **T18 / D08:** Existing M8 camera destinations navigate exactly as before.
- **T19 / D06:** M9 moved page still navigates to same stable page ID at its new collection/number; never wrong same-number page.
- **T20 / D06:** Unsafe URLs/invalid destination kinds are rejected before IPC/DB mutation.

### Pins, viewers and new windows

- **T21 / D10:** Pin items across manual groups, reorder, and remove a group without deleting original assets.
- **T22 / D11:** Pins are one collapsible list; no automatic embedded preview pane opens on normal click.
- **T23 / D12:** Explicit Preview in an existing image viewer can zoom/pan read-only; original bytes and page metadata unchanged.
- **T24 / D12:** PDF/stack preview navigates read-only where supported; unsupported target offers Open Original instead of fake preview.
- **T25 / D13:** Open Here navigates active window; Open in New Window reaches exact target with independent camera/scroll/selection.
- **T26 / D13:** Multiple rapid New Window requests route to their corresponding targets; no global pending-target mixup.
- **T27 / D13/M9:** Pin preview or TOC navigation does not overwrite inactive Reader's exact saved camera; explicit page opens respect M9 policy.

### Canvas appearances, drag and search

- **T28 / D09:** Compact/expanded appearances render one shared TOC; board copy in same project copies appearances, not TOC contents into a second TOC.
- **T29 / D09:** Canvas object grouping, locking, resizing, moving, deletion and undo operate without TOC corruption.
- **T30 / D15:** Drop board/object/page into TOC adds link only; never moves/deletes original item.
- **T31 / D15:** Drag ghost/insertion marker distinguishes insert before, after, inside; cancel/invalid drop is no-op.
- **T32 / D15:** Keyboard Add/Move alternative accomplishes equivalent actions without mouse.
- **T33 / D14:** M5 palette can locate master TOC, pins and anchors; keyboard can activate results.
- **T34 / D14:** Search index/results update after rename, retarget, trash/restore; no multiplied results due to multiple canvas appearances.

### Recovery, packages and concurrency

- **T35 / D16:** Delete/Trash source preserves visibly unresolved entry and custom label; same-ID restore fixes it.
- **T36 / D16:** Retarget is explicit; similarly named unrelated object is never substituted automatically.
- **T37 / D17:** Same-project board duplicate preserves singleton TOC and internal ID remapping; incoming links to original remain original.
- **T38 / D17:** Board package imported into another project does not create another master TOC or silently bind to its TOC; unresolved targets are visible.
- **T39 / D17:** M9 collection package remains scoped to collection data; it doesn't accidentally export entire project Pins/master TOC.
- **T40 / D17:** Project backup and restore recover master TOC, anchors and Pins with stable IDs and working links.
- **T41 / D17:** Two Electron windows: Window A changes TOC title; Window B sees update but retains its own expansion/scroll; stale conflicting write is refused.
- **T42 / D17:** Concurrent anchor repositions/section reorder use revision checks and transaction rollback on conflict, with no half-applied tree.
- **T43 / D17:** Undo refuses to overwrite a newer navigation change from another window.
- **T44 / D17:** Failed migration rolls back without harming existing M8/M9 project data; existing pre-migration recovery works.
- **T45 / D17:** Large TOC (e.g., 1,000 entries) and 100+ Pins remain navigable with bounded UI work; report measurements, no unsupported performance guarantees.

### Regression and actual Windows testing

- **T46:** M2 canvas camera/shortcuts/selection unchanged when Navigation panel hidden.
- **T47:** M3B rich-text editing, M3C PDF, M6 tags/search, M7 stacks, M8 links/comments and M9 Planner/Reader/Review continue passing existing tests.
- **T48:** M9's flat chapter TOC/bookmarks unchanged; no newly nested chapter-TOC feature.
- **T49:** M9 exact Reader resume page/layout/zoom/pan unaffected by M10 navigation previews/new windows.
- **T50:** No new asset blobs are created just by pinning, adding TOC entries, creating anchors, or showing cards.
- **T51:** `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run build`, and `npm run test:e2e` pass; confirm scripts against actual repo.
- **T52:** GitHub Windows/macOS checks and Windows installer run are reported accurately, including failures/skips/artifact expiration.
- **T53:** Manual Windows test: create anchor, navigate from master TOC; pin an image, preview it; create two TOC cards; open same destination in new window; trash/restore destination; close/reopen project and verify persistence.
- **T54:** Verify command palette and keyboard accessibility in actual Electron windows.
- **T55:** Verify no merging/rebase/retarget of M6–M9; M10 branch/PR target `feat/m9-page-collections`.

### Exit criteria

M10 implementation is complete only when every included design requirement has corresponding code and appropriate validation, tests pass or limitations are explicitly marked, and outstanding manual Windows checks are given as a clear checklist. “Tests green” alone does not establish production completeness, and a passing installer build does not prove installation on a real PC.

---

## 13. Out of scope and deferred

- **Not permitted by choices:** multiple project TOCs; automatic TOC generation or regeneration; live restructure; saved TOC nesting into another TOC; full navigation-only workspace; embedded tabbed/side-by-side Pins previews; editable previews; cross-project/global Pins; cross-project navigation; camera tours; automatically synchronized windows; graph-search engine; automatic fuzzy repair; programmable TOC macros; new standalone TOC package/merge format.
- **Explicitly protected:** no changes to M9 flat collection-local TOCs, page numbering or Reader resume policy; no source asset duplication just because an item is linked/pinned; no new cloud backend or AI.
- **Later milestones:** M11 lightweight, non-destructive image annotations and reviews; M12 board snapshots; cloud collaboration; plot-roadmap system; any separate media-reference workspace.

---

## 14. Cursor implementation handoff

Use the companion file **`M10_Cursor_Implementation_Master_Prompt.md`**. Place both files under the repository's milestone documentation conventions (for example `docs/`), after checking actual path and working-tree status. The Cursor agent should first audit the codebase, write a phase tracker mapping every D01–D17 and T01–T55, then implement on a new stacked branch; it must not edit, merge, rebase, retarget or close prior milestone PRs. The user has **already completed design decisions**; do not restart another questionnaire.
