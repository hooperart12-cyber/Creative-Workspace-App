/** Artwork markup (M11). Coordinates are fractions of the full source image, not the card. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export const MARK_TYPES = [
  'highlight_rect',
  'highlight_freehand',
  'ellipse',
  'rectangle',
  'line',
  'arrow',
  'text',
  'callout'
] as const

export type MarkType = (typeof MARK_TYPES)[number]
export type AnnotationStatus = 'open' | 'resolved'
export const FREEHAND_POINT_LIMIT = 400

export type AnnotationOwner =
  | { kind: 'appearance'; objectId: string }
  | { kind: 'slide'; slideId: string }
  | { kind: 'page_version'; versionId: string }

export interface NormRect {
  x: number
  y: number
  w: number
  h: number
  rotation: number
}

export interface NormLine {
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface NormPath {
  points: { u: number; v: number }[]
}

export type MarkGeometry = NormRect | NormLine | NormPath

export interface MarkStyle {
  stroke: string
  fill: string
  opacity: number
  width: number
  fontSize: number
}

export interface AnnotationRecord {
  id: string
  owner: AnnotationOwner
  layerId: string
  type: MarkType
  geometry: MarkGeometry
  style: MarkStyle
  text: string
  status: AnnotationStatus
  label: string
  revision: number
  updatedAt: number
}

export interface AnnotationLayerRecord {
  id: string
  owner: AnnotationOwner
  name: string
  position: number
  revision: number
}

export interface ThreadLinkRecord {
  id: string
  annotationId: string
  threadKind: 'm8_comment' | 'm9_page_comment'
  threadId: string
  available: boolean
}

export interface AnnotationState {
  layers: AnnotationLayerRecord[]
  deletedLayers: AnnotationLayerRecord[]
  marks: AnnotationRecord[]
  threads: ThreadLinkRecord[]
}

export interface AnnotationUndo {
  action: 'create' | 'update' | 'trash'
  id: string
  expectedRevision: number
  before?: {
    layerId: string
    geometry: Record<string, unknown>
    style: Record<string, unknown>
    text: string
    status: string
    label: string
    deletedAt: string | null
  }
}

export interface SourceCrop {
  x: number
  y: number
  w: number
  h: number
}

const idOf = (value: unknown): string | null =>
  typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : null

const finite = (value: unknown, min: number, max: number): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  if (value < min || value > max) return null
  return value
}

export function parseOwner(value: unknown): AnnotationOwner | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (raw.kind === 'appearance') {
    const objectId = idOf(raw.objectId)
    return objectId ? { kind: 'appearance', objectId } : null
  }
  if (raw.kind === 'slide') {
    const slideId = idOf(raw.slideId)
    return slideId ? { kind: 'slide', slideId } : null
  }
  if (raw.kind === 'page_version') {
    const versionId = idOf(raw.versionId)
    return versionId ? { kind: 'page_version', versionId } : null
  }
  return null
}

export function ownerKey(owner: AnnotationOwner): string {
  if (owner.kind === 'appearance') return `appearance:${owner.objectId}`
  if (owner.kind === 'slide') return `slide:${owner.slideId}`
  return `page_version:${owner.versionId}`
}

export function ownerId(owner: AnnotationOwner): string {
  if (owner.kind === 'appearance') return owner.objectId
  if (owner.kind === 'slide') return owner.slideId
  return owner.versionId
}

export function sameOwner(a: AnnotationOwner, b: AnnotationOwner): boolean {
  return ownerKey(a) === ownerKey(b)
}

const COLOR = /^#[0-9a-f]{6}$/i

export function parseStyle(value: unknown): MarkStyle | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const stroke = typeof raw.stroke === 'string' && COLOR.test(raw.stroke) ? raw.stroke : null
  const fill =
    typeof raw.fill === 'string' && (raw.fill === 'none' || COLOR.test(raw.fill)) ? raw.fill : null
  const opacity = finite(raw.opacity, 0.05, 1)
  const width = finite(raw.width, 0.002, 0.2)
  const fontSize = finite(raw.fontSize, 0.02, 0.4)
  if (!stroke || !fill || opacity == null || width == null || fontSize == null) return null
  return { stroke, fill, opacity, width, fontSize }
}

export function defaultStyle(): MarkStyle {
  return { stroke: '#e0a106', fill: 'none', opacity: 0.9, width: 0.012, fontSize: 0.06 }
}

export function parseGeometry(type: MarkType, value: unknown): MarkGeometry | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (type === 'line' || type === 'arrow') {
    const x1 = finite(raw.x1, -1, 2)
    const y1 = finite(raw.y1, -1, 2)
    const x2 = finite(raw.x2, -1, 2)
    const y2 = finite(raw.y2, -1, 2)
    if (x1 == null || y1 == null || x2 == null || y2 == null) return null
    return { x1, y1, x2, y2 }
  }
  if (type === 'highlight_freehand') {
    if (
      !Array.isArray(raw.points) ||
      raw.points.length < 2 ||
      raw.points.length > FREEHAND_POINT_LIMIT
    )
      return null
    const points = []
    for (const point of raw.points) {
      if (!point || typeof point !== 'object') return null
      const item = point as Record<string, unknown>
      const u = finite(item.u, -1, 2)
      const v = finite(item.v, -1, 2)
      if (u == null || v == null) return null
      points.push({ u, v })
    }
    return { points }
  }
  const x = finite(raw.x, -1, 2)
  const y = finite(raw.y, -1, 2)
  const w = finite(raw.w, 0.004, 3)
  const h = finite(raw.h, 0.004, 3)
  const rotation = finite(raw.rotation, -360, 360)
  if (x == null || y == null || w == null || h == null || rotation == null) return null
  return { x, y, w, h, rotation }
}

export function isRect(geometry: MarkGeometry): geometry is NormRect {
  return 'w' in geometry
}

export function isLine(geometry: MarkGeometry): geometry is NormLine {
  return 'x1' in geometry
}

export function isPath(geometry: MarkGeometry): geometry is NormPath {
  return 'points' in geometry
}

/** A point on the card, in the card's own unrotated box, mapped to full-image fractions. */
export function cardPointToSource(
  localX: number,
  localY: number,
  card: { width: number; height: number },
  image: { width: number; height: number },
  crop: SourceCrop | null
): { u: number; v: number } | null {
  if (card.width <= 0 || card.height <= 0 || image.width <= 0 || image.height <= 0) return null
  const fx = localX / card.width
  const fy = localY / card.height
  if (!Number.isFinite(fx) || !Number.isFinite(fy)) return null
  if (!crop) return { u: fx, v: fy }
  return {
    u: (crop.x + fx * crop.w) / image.width,
    v: (crop.y + fy * crop.h) / image.height
  }
}

/** Full-image fractions mapped into the card box. Null when a crop hides the point. */
export function sourceToCard(
  u: number,
  v: number,
  card: { width: number; height: number },
  image: { width: number; height: number },
  crop: SourceCrop | null
): { x: number; y: number } | null {
  if (!Number.isFinite(u) || !Number.isFinite(v)) return null
  if (!crop) return { x: u * card.width, y: v * card.height }
  const px = u * image.width
  const py = v * image.height
  if (px < crop.x || py < crop.y || px > crop.x + crop.w || py > crop.y + crop.h) return null
  return {
    x: ((px - crop.x) / crop.w) * card.width,
    y: ((py - crop.y) / crop.h) * card.height
  }
}

export function pointInCrop(
  u: number,
  v: number,
  image: { width: number; height: number },
  crop: SourceCrop | null
): boolean {
  if (!crop) return true
  const px = u * image.width
  const py = v * image.height
  return px >= crop.x && py >= crop.y && px <= crop.x + crop.w && py <= crop.y + crop.h
}

/** True when any stored point of the mark is inside the crop. */
export function markIntersectsCrop(
  geometry: MarkGeometry,
  image: { width: number; height: number },
  crop: SourceCrop | null
): boolean {
  if (!crop) return true
  if (isPath(geometry))
    return geometry.points.some((point) => pointInCrop(point.u, point.v, image, crop))
  if (isLine(geometry)) {
    return (
      pointInCrop(geometry.x1, geometry.y1, image, crop) ||
      pointInCrop(geometry.x2, geometry.y2, image, crop)
    )
  }
  const corners = [
    [geometry.x, geometry.y],
    [geometry.x + geometry.w, geometry.y],
    [geometry.x, geometry.y + geometry.h],
    [geometry.x + geometry.w, geometry.y + geometry.h]
  ]
  return corners.some(([u, v]) => pointInCrop(u!, v!, image, crop))
}

/** Arrow keys move by this fraction of the full image. Shift uses the larger step. */
export const KEYBOARD_STEP = 0.01
export const KEYBOARD_STEP_LARGE = 0.05

export function nudge(geometry: MarkGeometry, du: number, dv: number): MarkGeometry {
  if (isPath(geometry)) {
    return { points: geometry.points.map((point) => ({ u: point.u + du, v: point.v + dv })) }
  }
  if (isLine(geometry)) {
    return {
      x1: geometry.x1 + du,
      y1: geometry.y1 + dv,
      x2: geometry.x2 + du,
      y2: geometry.y2 + dv
    }
  }
  return { ...geometry, x: geometry.x + du, y: geometry.y + dv }
}

/** Alt+Arrow grows or shrinks the mark. The origin stays put. A line moves its end point. */
export function resizeGeometry(geometry: MarkGeometry, du: number, dv: number): MarkGeometry {
  if (isPath(geometry)) {
    return {
      points: geometry.points.map((point, index) =>
        index === 0 ? point : { u: point.u + du, v: point.v + dv }
      )
    }
  }
  if (isLine(geometry)) return { ...geometry, x2: geometry.x2 + du, y2: geometry.y2 + dv }
  return {
    ...geometry,
    w: Math.min(3, Math.max(0.01, geometry.w + du)),
    h: Math.min(3, Math.max(0.01, geometry.h + dv))
  }
}

export function withRotation(geometry: NormRect, rotation: number): NormRect {
  const next = Math.max(-360, Math.min(360, rotation))
  return { ...geometry, rotation: next }
}

/** The image rectangle inside a box that may be a different shape. */
export function letterbox(
  box: { width: number; height: number },
  image: { width: number; height: number }
): { x: number; y: number; w: number; h: number } {
  if (box.width <= 0 || box.height <= 0 || image.width <= 0 || image.height <= 0) {
    return { x: 0, y: 0, w: box.width, h: box.height }
  }
  const scale = Math.min(box.width / image.width, box.height / image.height)
  const w = image.width * scale
  const h = image.height * scale
  return { x: (box.width - w) / 2, y: (box.height - h) / 2, w, h }
}

/** A pointer on a letterboxed view, as fractions of the image. Null on the empty margin. */
export function letterboxPoint(
  localX: number,
  localY: number,
  box: { width: number; height: number },
  image: { width: number; height: number }
): { u: number; v: number } | null {
  const frame = letterbox(box, image)
  if (
    localX < frame.x ||
    localY < frame.y ||
    localX > frame.x + frame.w ||
    localY > frame.y + frame.h
  ) {
    return null
  }
  if (frame.w <= 0 || frame.h <= 0) return null
  return { u: (localX - frame.x) / frame.w, v: (localY - frame.y) / frame.h }
}

export function aspectWarning(
  from: { width: number; height: number },
  to: { width: number; height: number }
): string | null {
  if (from.width <= 0 || from.height <= 0 || to.width <= 0 || to.height <= 0) return null
  const left = from.width / from.height
  const right = to.width / to.height
  if (Math.abs(left - right) / Math.max(left, right) > 0.2) {
    return 'These images have different proportions. Marks keep their relative place, not a matched feature.'
  }
  return null
}
