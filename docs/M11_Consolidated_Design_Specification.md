# M11 — Artwork annotations and revisions

**Status:** Locked. This file records the owner's choices. Implementation status is in `docs/M11_IMPLEMENTATION_TRACKER.md`.

Marks are metadata. They belong to one canvas image card (`board_objects.id`), one stack slide (`stack_slides.id`), or one page version (`page_versions.id`). The same asset file does not share marks across those owners. Original asset bytes stay unchanged.

| ID | Selection |
|---|---|
| D01 | Canvas images, M7 stack slides, and M9 artwork versions. |
| D02 | A floating toolbar annotates directly on every canvas image card. |
| D03 | Highlights, circles, lines, arrows, text, rectangles, and a limited freehand highlighter. No brushes. |
| D04 | Editable color, opacity, stroke, fill, font size, and rotation where a mark supports it. |
| D05 | Notes and callouts stay anchored to the image and can move, resize, and rotate. |
| D06 | Ownership is the card, slide, or page version id. |
| D07 | Coordinates are relative to the full image and survive size, zoom, rotation, and crops. |
| D08 | A crop clips drawing. Off-crop marks can be inspected without moving them. |
| D09 | Named layers are shared. Visibility is per window. |
| D10 | The canvas and Reader stay clean until Show annotations or Annotate. |
| D11 | Link to an existing M8 or M9 thread. Do not copy the thread. |
| D12 | Open and resolved, with replies, timestamps, and filters. |
| D13 | Revisions are existing slides or page versions. |
| D14 | Optional parent, notes, and timestamps. Looking at history does not change the displayed image. |
| D15 | Compare inside Artwork Review and the stack viewer. |
| D16 | Marks stay on the original. A copy to another version is explicit and previewed. |
| D17 | Multi-select, move, resize, rotate, duplicate, copy, paste, and revision-safe undo. |
| D18 | A collapsible list for the current artwork. |
| D19 | Clean export is the default. A flattened annotated copy is explicit. |
| D20 | Move keeps ids. Copy makes new ids. Packages include marks only when asked. |
| D21 | Deleted marks can be restored onto the same id. |
| D22 | Windows share saved marks and keep their own tools, layers, and cameras. |
| D23 | Search, tags, and navigation can target an annotation id. |
| D24 | Keyboard access, focus isolation, lazy drawing, and the existing backups. |

Acceptance items A01–A65 are listed in the tracker. Painting, cloud review, automatic repositioning, and a global asset-version table are out of scope.
