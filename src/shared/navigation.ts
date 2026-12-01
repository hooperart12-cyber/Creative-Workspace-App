import { parseDestination, type Destination } from './destinations'

/** Another window saved this row after the edit that undo was built from. */
export const NAV_CONFLICT = 'Another window changed this first.'

export const NAV_NODE_LIMIT = 5000
export const NAV_DEPTH_LIMIT = 32

export type TocNodeType = 'section' | 'entry'
export type LabelMode = 'inherited' | 'custom'
export type AnchorMode = 'fixed_point' | 'fixed_region' | 'follow_object'
export type CameraMode = 'keep_zoom' | 'saved_zoom' | 'fit_region'
export type DropPlace = 'before' | 'after' | 'inside'

export interface NavBox {
  x: number
  y: number
  width: number
  height: number
}

export interface FollowObject {
  x: number
  y: number
  width: number
  height: number
  rotation?: number
}

/** A point stored as a fraction of an object's width and height, in that object's own axes. */
export function followPoint(
  object: FollowObject,
  local: { x: number; y: number }
): { x: number; y: number } {
  const lx = local.x * object.width
  const ly = local.y * object.height
  const rad = ((object.rotation ?? 0) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return {
    x: object.x + lx * cos - ly * sin,
    y: object.y + lx * sin + ly * cos
  }
}

/** The drawn bounds of a region stored as fractions of an object. Rotation uses the object's corner. */
export function followRegion(
  object: FollowObject,
  local: { x: number; y: number; w: number; h: number }
): NavBox {
  const corners = [
    followPoint(object, { x: local.x, y: local.y }),
    followPoint(object, { x: local.x + local.w, y: local.y }),
    followPoint(object, { x: local.x + local.w, y: local.y + local.h }),
    followPoint(object, { x: local.x, y: local.y + local.h })
  ]
  const xs = corners.map((corner) => corner.x)
  const ys = corners.map((corner) => corner.y)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top }
}

const MIN_ZOOM = 0.05
const MAX_ZOOM = 8

export function clampNavZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

/** Camera for an anchor. `keep_zoom` keeps the window's current scale and only moves the center. */
export function anchorViewport(
  currentZoom: number,
  size: { width: number; height: number },
  camera: { mode: CameraMode; zoom: number | null; rect: NavBox }
): { x: number; y: number; zoom: number } {
  const zoom =
    camera.mode === 'saved_zoom' && camera.zoom != null
      ? clampNavZoom(camera.zoom)
      : camera.mode === 'fit_region'
        ? clampNavZoom(
            Math.min(
              1,
              Math.max(1, size.width - 128) / Math.max(camera.rect.width, 1),
              Math.max(1, size.height - 128) / Math.max(camera.rect.height, 1)
            )
          )
        : clampNavZoom(currentZoom)
  const cx = camera.rect.x + camera.rect.width / 2
  const cy = camera.rect.y + camera.rect.height / 2
  return { zoom, x: size.width / 2 - cx * zoom, y: size.height / 2 - cy * zoom }
}

export function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function cleanNavName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim().slice(0, 200)
  return text || null
}

/** Why an anchor shape cannot be stored. Null means it is usable. */
export function anchorShapeError(input: {
  mode: string
  x?: unknown
  y?: unknown
  width?: unknown
  height?: unknown
  objectId?: unknown
  localX?: unknown
  localY?: unknown
  localW?: unknown
  localH?: unknown
  cameraMode?: unknown
  savedZoom?: unknown
}): string | null {
  if (
    input.mode !== 'fixed_point' &&
    input.mode !== 'fixed_region' &&
    input.mode !== 'follow_object'
  )
    return 'That anchor type is not supported.'
  const camera = input.cameraMode ?? 'keep_zoom'
  if (camera !== 'keep_zoom' && camera !== 'saved_zoom' && camera !== 'fit_region')
    return 'That camera choice is not supported.'
  if (camera === 'saved_zoom') {
    const zoom = finiteNumber(input.savedZoom)
    if (zoom == null || zoom < MIN_ZOOM || zoom > MAX_ZOOM) return 'Saved zoom is out of range.'
  }
  if (input.mode === 'fixed_point') {
    if (finiteNumber(input.x) == null || finiteNumber(input.y) == null)
      return 'A fixed anchor needs a position.'
    return null
  }
  if (input.mode === 'fixed_region') {
    const width = finiteNumber(input.width)
    const height = finiteNumber(input.height)
    if (
      finiteNumber(input.x) == null ||
      finiteNumber(input.y) == null ||
      width == null ||
      height == null
    )
      return 'A region needs a position and a size.'
    if (width <= 0 || height <= 0) return 'A region needs a width and a height.'
    return null
  }
  if (typeof input.objectId !== 'string' || input.objectId.length < 8)
    return 'A following anchor needs an object.'
  const values = [input.localX, input.localY, input.localW, input.localH].map(finiteNumber)
  if (values.some((value) => value == null))
    return 'A following anchor needs a place on the object.'
  const width = values[2] as number
  const height = values[3] as number
  if (width <= 0 || height <= 0) return 'A region needs a width and a height.'
  return null
}

export interface TreeNodeRef {
  id: string
  parentId: string | null
  nodeType: TocNodeType
}

/** True when `parentId` is the node itself or one of its descendants. */
export function parentWouldCycle(
  nodes: readonly TreeNodeRef[],
  id: string,
  parentId: string | null
): boolean {
  let current = parentId
  const seen = new Set<string>()
  while (current) {
    if (current === id || seen.has(current)) return true
    seen.add(current)
    current = nodes.find((node) => node.id === current)?.parentId ?? null
  }
  return false
}

export function nodeDepth(nodes: readonly TreeNodeRef[], parentId: string | null): number {
  let depth = 0
  let current = parentId
  const seen = new Set<string>()
  while (current) {
    if (seen.has(current)) return NAV_DEPTH_LIMIT + 1
    seen.add(current)
    depth += 1
    current = nodes.find((node) => node.id === current)?.parentId ?? null
  }
  return depth
}

export function descendantNodeIds(nodes: readonly TreeNodeRef[], id: string): string[] {
  const out: string[] = []
  const queue = nodes.filter((node) => node.parentId === id).map((node) => node.id)
  const seen = new Set<string>()
  while (queue.length) {
    const next = queue.shift()!
    if (seen.has(next)) continue
    seen.add(next)
    out.push(next)
    for (const child of nodes) if (child.parentId === next) queue.push(child.id)
  }
  return out
}

/** Order key that inserts at `index` among siblings. `renumber` is set when the gap is too small. */
export function orderKeyAt(
  keys: readonly number[],
  index: number
): { key: number; renumber: boolean } {
  const sorted = [...keys].sort((a, b) => a - b)
  const at = Math.max(0, Math.min(index, sorted.length))
  const before = at === 0 ? null : sorted[at - 1]
  const after = at >= sorted.length ? null : sorted[at]
  if (before == null && after == null) return { key: 1, renumber: false }
  if (before == null) return { key: (after as number) - 1, renumber: false }
  if (after == null) return { key: before + 1, renumber: false }
  if (after - before < 1e-6) return { key: at + 1, renumber: true }
  return { key: (before + after) / 2, renumber: false }
}

/** Even keys 1..n after a gap collapses. The moved id is placed at `index`. */
export function renumberOrder(
  ids: readonly string[],
  movedId: string,
  index: number
): { id: string; orderKey: number }[] {
  const rest = ids.filter((id) => id !== movedId)
  const at = Math.max(0, Math.min(index, rest.length))
  const next = [...rest.slice(0, at), movedId, ...rest.slice(at)]
  return next.map((id, position) => ({ id, orderKey: position + 1 }))
}

export function displayLabel(input: {
  labelMode: LabelMode
  customLabel: string | null
  lastKnownLabel: string | null
  sourceTitle: string | null
}): string {
  if (input.labelMode === 'custom')
    return input.customLabel?.trim() || input.lastKnownLabel || 'Untitled'
  return input.sourceTitle?.trim() || input.lastKnownLabel?.trim() || 'Untitled'
}

/** A canvas card shows the one project contents list. A foreign id stays unresolved. */
export function tocCardState(
  data: Record<string, unknown> | null | undefined,
  localTocId: string | null
): { tocId: string | null; view: 'compact' | 'expanded'; unresolved: boolean } {
  const tocId = typeof data?.masterTocId === 'string' ? data.masterTocId : null
  const view = data?.view === 'expanded' ? 'expanded' : 'compact'
  return { tocId, view, unresolved: !tocId || !localTocId || tocId !== localTocId }
}

/**
 * Which existing viewer can show this destination without editing it.
 * Collection pages and notes are not previews: opening them is Open original.
 */
export function previewKind(
  destination: Destination,
  objectType: string | null
): 'image' | 'pdf' | 'stack' | 'none' {
  if (destination.kind === 'pdf') return 'pdf'
  if (destination.kind === 'heading' && objectType === 'document') return 'pdf'
  if (destination.kind === 'stack' || destination.kind === 'slide') return 'stack'
  if (destination.kind === 'object' && objectType === 'image') return 'image'
  if (destination.kind === 'object' && objectType === 'document') return 'pdf'
  if (destination.kind === 'object' && objectType === 'stack') return 'stack'
  return 'none'
}

export const NAV_SOURCE_MIME = 'application/x-cw-nav-source'

/** A drop payload is a destination, or nothing. A bad payload does not describe a link. */
export function destinationFromNavPayload(raw: string): Destination | null {
  if (!raw) return null
  try {
    return parseDestination(JSON.parse(raw) as unknown)
  } catch {
    return null
  }
}

export interface DropTarget {
  id: string
  parentId: string | null
  nodeType: 'section' | 'entry'
}

/**
 * Where a drop lands. Inside an entry is the same as after it.
 * The returned index is among the siblings that will remain, excluding a node being moved.
 */
export function dropPlacement(
  place: 'before' | 'after' | 'inside',
  target: DropTarget,
  siblings: { id: string }[]
): { parentId: string | null; index: number } {
  const inside = place === 'inside' && target.nodeType === 'section'
  const parentId = inside ? target.id : target.parentId
  if (inside) return { parentId, index: siblings.length }
  const index = siblings.findIndex((item) => item.id === target.id)
  if (index < 0) return { parentId, index: siblings.length }
  return { parentId, index: place === 'before' ? index : index + 1 }
}

/** A canvas item the contents list can point at. Comments, connections, and contents cards cannot. */
export function destinationForCanvasItem(input: {
  boardId: string
  id: string
  type: string
  linkedBoardId?: string | null
  data?: Record<string, unknown> | null
  slideId?: string | null
}): Destination | null {
  if (input.type === 'comment' || input.type === 'connection' || input.type === 'toc') return null
  if (input.type === 'board' && input.linkedBoardId)
    return { kind: 'board', boardId: input.linkedBoardId }
  if (input.type === 'collection') {
    const collectionId = input.data?.collectionId
    return typeof collectionId === 'string'
      ? parseDestination({ kind: 'collection', collectionId })
      : null
  }
  if (input.type === 'stack' && input.slideId)
    return parseDestination({
      kind: 'slide',
      boardId: input.boardId,
      objectId: input.id,
      slideId: input.slideId
    })
  if (input.type === 'stack') return { kind: 'stack', boardId: input.boardId, objectId: input.id }
  if (
    input.type === 'text' ||
    input.type === 'image' ||
    input.type === 'document' ||
    input.type === 'file' ||
    input.type === 'board'
  ) {
    return { kind: 'object', boardId: input.boardId, objectId: input.id }
  }
  return null
}

/** One pending destination per window, so two opens cannot trade targets. */
export function rememberLaunch(
  pending: Map<number, Destination>,
  windowId: number,
  destination: Destination
): void {
  pending.set(windowId, destination)
}

export function takeLaunch(
  pending: Map<number, Destination>,
  windowId: number
): Destination | null {
  const value = pending.get(windowId) ?? null
  pending.delete(windowId)
  return value
}

export interface NavUndoNode {
  kind: 'node'
  id: string
  expectedRevision: number
  parentId: string | null
  orderKey: number
  deleted: boolean
  nodeType: TocNodeType
  labelMode: LabelMode
  customLabel: string | null
  lastKnownLabel: string | null
  destination: Destination | null
}

export interface NavUndoAnchor {
  kind: 'anchor'
  id: string
  expectedRevision: number
  name: string
  x: number | null
  y: number | null
  width: number | null
  height: number | null
  localX: number | null
  localY: number | null
  localW: number | null
  localH: number | null
  cameraMode: CameraMode
  savedZoom: number | null
  deleted: boolean
}

export interface NavUndoPin {
  kind: 'pin'
  id: string
  expectedRevision: number
  groupId: string | null
  orderKey: number
  deleted: boolean
  labelMode: LabelMode
  customLabel: string | null
}

export type NavUndo = NavUndoNode | NavUndoAnchor | NavUndoPin

export interface TocNodeView {
  id: string
  parentId: string | null
  nodeType: TocNodeType
  label: string
  labelMode: LabelMode
  destination: Destination | null
  available: boolean
  orderKey: number
  revision: number
}

export interface AnchorView {
  id: string
  boardId: string
  name: string
  mode: AnchorMode
  cameraMode: CameraMode
  savedZoom: number | null
  revision: number
  available: boolean
}

export interface PinGroupView {
  id: string
  name: string
  orderKey: number
  revision: number
}

export interface PinView {
  id: string
  groupId: string | null
  label: string
  labelMode: LabelMode
  destination: Destination
  available: boolean
  preview: 'image' | 'pdf' | 'stack' | 'none'
  orderKey: number
  revision: number
  duplicate: boolean
}

export interface NavState {
  toc: { id: string; title: string; revision: number }
  nodes: TocNodeView[]
  anchors: AnchorView[]
  groups: PinGroupView[]
  pins: PinView[]
}

export interface PreparedTarget {
  ok: boolean
  reason?: string
  destination?: Destination
  camera?: { mode: CameraMode; zoom: number | null; rect: NavBox }
  preview: 'image' | 'pdf' | 'stack' | 'none'
}
