import { useEffect, useRef, useState } from 'react'
import { Arrow, Circle, Ellipse, Line, Rect, Text } from 'react-konva'
import type Konva from 'konva'
import { cropOf } from '@shared/crop'
import {
  cardPointToSource,
  isLine,
  isPath,
  isRect,
  markIntersectsCrop,
  nudge,
  sourceToCard,
  withRotation,
  type AnnotationRecord,
  type SourceCrop
} from '@shared/annotations'
import type { CanvasObject } from '@shared/types'
import { hiddenLayers } from './annotationSession'
import { useCanvasStore } from '../store/canvasStore'

/** Marks drawn on one image card. Hidden unless this window is showing or editing them. */
export function AnnotationMarks({ object }: { object: CanvasObject }) {
  const show = useCanvasStore((s) => s.showAnnotations)
  const editing = useCanvasStore((s) => s.annotateObjectId) === object.id
  const tool = useCanvasStore((s) => s.annotationTool)
  const epoch = useCanvasStore((s) => s.annotationEpoch)
  const selectedIds = useCanvasStore((s) => s.annotationSelectedIds)
  const uncropped = useCanvasStore((s) => s.annotationUncropped)
  const capture = useCanvasStore((s) => s.exportCapture)
  const [marks, setMarks] = useState<AnnotationRecord[]>([])
  const draft = useRef<{ u: number; v: number; points: { u: number; v: number }[] } | null>(null)
  const [preview, setPreview] = useState<AnnotationRecord | null>(null)

  const asset = object.asset
  const image = asset?.width && asset.height ? { width: asset.width, height: asset.height } : null
  const stored = image ? cropOf(object.data) : null
  const crop: SourceCrop | null = stored
    ? { x: stored.x, y: stored.y, w: stored.width, h: stored.height }
    : null

  useEffect(() => {
    if (!show && !editing) return
    let cancel = false
    void window.api
      .invoke('ann:state', { kind: 'appearance', objectId: object.id })
      .then((state) => {
        if (!cancel) setMarks(state.marks)
      })
      .catch(() => {
        if (!cancel) setMarks([])
      })
    return () => {
      cancel = true
    }
  }, [show, editing, epoch, object.id])

  useEffect(() => {
    if (marks.length === 0) return
    const started = performance.now()
    const count = marks.length
    const frame = requestAnimationFrame(() => {
      const hook = (
        window as Window & { __cw?: { annotationPaint?: { count: number; ms: number } } }
      ).__cw
      if (hook) hook.annotationPaint = { count, ms: performance.now() - started }
    })
    return () => cancelAnimationFrame(frame)
  }, [marks])

  useEffect(() => {
    if (!editing) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !draft.current) return
      event.stopPropagation()
      draft.current = null
      setPreview(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [editing])

  const pictured = capture?.annotations === 'show'
  const showMarks = pictured || (!capture && (show || editing))
  if (!showMarks || !image) return null

  const card = { width: object.width, height: object.height }
  const viewCrop = uncropped || pictured ? null : crop
  const place = (u: number, v: number) => sourceToCard(u, v, card, image, viewCrop)
  const hidden = new Set(hiddenLayers({ kind: 'appearance', objectId: object.id }))

  const stop = (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    event.cancelBubble = true
  }

  const begin = (event: Konva.KonvaEventObject<MouseEvent>) => {
    if (!editing || tool === 'select') return
    stop(event)
    const local = event.target.getRelativePointerPosition()
    if (!local) return
    const point = cardPointToSource(local.x, local.y, card, image, viewCrop)
    if (!point) return
    draft.current = { ...point, points: [point] }
    setPreview(null)
  }

  const move = (event: Konva.KonvaEventObject<MouseEvent>) => {
    if (!draft.current || !editing || tool === 'select') return
    stop(event)
    const local = event.target.getRelativePointerPosition()
    if (!local) return
    const point = cardPointToSource(local.x, local.y, card, image, viewCrop)
    if (!point) return
    const start = draft.current
    if (tool === 'highlight_freehand') {
      const points = [...start.points, point].slice(-400)
      draft.current = { ...start, points }
      setPreview(sample(object.id, tool, { points }))
      return
    }
    if (tool === 'line' || tool === 'arrow') {
      setPreview(sample(object.id, tool, { x1: start.u, y1: start.v, x2: point.u, y2: point.v }))
      return
    }
    const x = Math.min(start.u, point.u)
    const y = Math.min(start.v, point.v)
    setPreview(
      sample(object.id, tool === 'text' ? 'text' : tool, {
        x,
        y,
        w: Math.max(0.01, Math.abs(point.u - start.u)),
        h: Math.max(0.01, Math.abs(point.v - start.v)),
        rotation: 0
      })
    )
  }

  const finish = async (event: Konva.KonvaEventObject<MouseEvent>) => {
    if (!draft.current || !preview) {
      draft.current = null
      return
    }
    stop(event)
    const geometry = preview.geometry
    const type = preview.type
    draft.current = null
    setPreview(null)
    const created = await window.api.invoke('ann:create', {
      owner: { kind: 'appearance', objectId: object.id },
      type,
      geometry,
      text: type === 'text' || type === 'callout' ? 'Note' : ''
    })
    useCanvasStore.setState((state) => ({
      annotationEpoch: state.annotationEpoch + 1,
      annotationSelectedId: created.id,
      annotationSelectedIds: [created.id]
    }))
  }

  const selectMark = (event: Konva.KonvaEventObject<MouseEvent>, mark: AnnotationRecord) => {
    if (!editing || tool !== 'select') return
    stop(event)
    const toggle = event.evt.ctrlKey || event.evt.metaKey
    const current = useCanvasStore.getState().annotationSelectedIds
    const ids = toggle
      ? current.includes(mark.id)
        ? current.filter((id) => id !== mark.id)
        : [...current, mark.id]
      : current.includes(mark.id)
        ? current
        : [mark.id]
    useCanvasStore.setState({
      annotationSelectedIds: ids,
      annotationSelectedId: ids.at(-1) ?? null
    })
    const local = event.target.getRelativePointerPosition()
    const origin = local ? cardPointToSource(local.x, local.y, card, image, viewCrop) : null
    const stage = event.target.getStage()
    const parent = event.target.getParent()
    if (!origin || !stage || !parent) return
    const originals = new Map(
      marks.filter((item) => ids.includes(item.id)).map((item) => [item.id, item.geometry])
    )
    const drag = (pointer: Konva.KonvaEventObject<MouseEvent>) => {
      pointer.cancelBubble = true
      const at = parent.getRelativePointerPosition()
      const next = at ? cardPointToSource(at.x, at.y, card, image, viewCrop) : null
      if (!next) return
      setMarks((rows) =>
        rows.map((item) => {
          const before = originals.get(item.id)
          return before
            ? { ...item, geometry: nudge(before, next.u - origin.u, next.v - origin.v) }
            : item
        })
      )
    }
    stage.on('mousemove.ann', drag)
    stage.on('mouseup.ann', () => {
      stage.off('mousemove.ann')
      stage.off('mouseup.ann')
      setMarks((rows) => {
        const payload = rows
          .filter((item) => originals.has(item.id))
          .map((item) => ({ id: item.id, revision: item.revision, geometry: item.geometry }))
        void window.api.invoke('ann:transform', payload).then((result) => {
          const undo = result.undos.at(-1) ?? null
          useCanvasStore.setState((state) => ({
            annotationEpoch: state.annotationEpoch + 1,
            annotationUndo: undo
          }))
        })
        return rows
      })
    })
  }

  const resizeMark = (event: Konva.KonvaEventObject<MouseEvent>, mark: AnnotationRecord) => {
    if (!editing || !isRect(mark.geometry)) return
    stop(event)
    const stage = event.target.getStage()
    const parent = event.target.getParent()
    if (!stage || !parent) return
    const drag = (pointer: Konva.KonvaEventObject<MouseEvent>) => {
      pointer.cancelBubble = true
      const at = parent.getRelativePointerPosition()
      const next = at ? cardPointToSource(at.x, at.y, card, image, viewCrop) : null
      if (!next || !isRect(mark.geometry)) return
      const geometry = {
        ...mark.geometry,
        w: Math.min(1, Math.max(0.01, next.u - mark.geometry.x)),
        h: Math.min(1, Math.max(0.01, next.v - mark.geometry.y))
      }
      setMarks((rows) => rows.map((item) => (item.id === mark.id ? { ...item, geometry } : item)))
    }
    stage.on('mousemove.ann', drag)
    stage.on('mouseup.ann', () => {
      stage.off('mousemove.ann')
      stage.off('mouseup.ann')
      setMarks((rows) => {
        const current = rows.find((item) => item.id === mark.id)
        if (current) {
          void window.api
            .invoke('ann:transform', [
              { id: current.id, revision: current.revision, geometry: current.geometry }
            ])
            .then((result) => {
              useCanvasStore.setState((state) => ({
                annotationEpoch: state.annotationEpoch + 1,
                annotationUndo: result.undos.at(-1) ?? null
              }))
            })
        }
        return rows
      })
    })
  }

  const rotateMark = (event: Konva.KonvaEventObject<MouseEvent>, mark: AnnotationRecord) => {
    if (!editing || !isRect(mark.geometry)) return
    stop(event)
    const stage = event.target.getStage()
    const parent = event.target.getParent()
    const origin = place(mark.geometry.x, mark.geometry.y)
    const start = parent?.getRelativePointerPosition()
    if (!stage || !parent || !origin || !start) return
    const startAngle = Math.atan2(start.y - origin.y, start.x - origin.x)
    const startRotation = mark.geometry.rotation
    const drag = (pointer: Konva.KonvaEventObject<MouseEvent>) => {
      pointer.cancelBubble = true
      const at = parent.getRelativePointerPosition()
      if (!at || !isRect(mark.geometry)) return
      const angle = Math.atan2(at.y - origin.y, at.x - origin.x)
      const geometry = withRotation(
        mark.geometry,
        startRotation + ((angle - startAngle) * 180) / Math.PI
      )
      setMarks((rows) => rows.map((item) => (item.id === mark.id ? { ...item, geometry } : item)))
    }
    stage.on('mousemove.ann', drag)
    stage.on('mouseup.ann', () => {
      stage.off('mousemove.ann')
      stage.off('mouseup.ann')
      setMarks((rows) => {
        const current = rows.find((item) => item.id === mark.id)
        if (current) {
          void window.api
            .invoke('ann:transform', [
              { id: current.id, revision: current.revision, geometry: current.geometry }
            ])
            .then((result) => {
              useCanvasStore.setState((state) => ({
                annotationEpoch: state.annotationEpoch + 1,
                annotationUndo: result.undos.at(-1) ?? null
              }))
            })
        }
        return rows
      })
    })
  }

  const visible = (mark: AnnotationRecord) =>
    !hidden.has(mark.layerId) &&
    (viewCrop == null || markIntersectsCrop(mark.geometry, image, viewCrop))

  return (
    <>
      {marks.filter(visible).map((mark) => (
        <MarkShape
          key={mark.id}
          mark={mark}
          place={place}
          selected={selectedIds.includes(mark.id)}
          onSelect={(event) => selectMark(event, mark)}
          onResize={(event) => resizeMark(event, mark)}
          onRotate={(event) => rotateMark(event, mark)}
        />
      ))}
      {preview ? (
        <MarkShape mark={preview} place={place} selected={false} onSelect={() => {}} />
      ) : null}
      {editing && tool !== 'select' ? (
        <Rect
          name="annotation-surface"
          width={object.width}
          height={object.height}
          fill="rgba(0,0,0,0.001)"
          onMouseDown={begin}
          onMouseMove={move}
          onMouseUp={(event) => void finish(event)}
        />
      ) : null}
    </>
  )
}

function sample(
  id: string,
  type: AnnotationRecord['type'],
  geometry: AnnotationRecord['geometry']
): AnnotationRecord {
  return {
    id: 'draft',
    owner: { kind: 'appearance', objectId: id },
    layerId: '',
    type,
    geometry,
    style: { stroke: '#e0a106', fill: 'none', opacity: 0.9, width: 0.012, fontSize: 0.06 },
    text: type === 'text' || type === 'callout' ? 'Note' : '',
    status: 'open',
    label: '',
    revision: 0,
    updatedAt: 0
  }
}

function MarkShape({
  mark,
  place,
  selected,
  onSelect,
  onResize,
  onRotate
}: {
  mark: AnnotationRecord
  place: (u: number, v: number) => { x: number; y: number } | null
  selected: boolean
  onSelect: (event: Konva.KonvaEventObject<MouseEvent>) => void
  onResize?: (event: Konva.KonvaEventObject<MouseEvent>) => void
  onRotate?: (event: Konva.KonvaEventObject<MouseEvent>) => void
}) {
  const stroke = selected ? '#ffffff' : mark.style.stroke
  const width = mark.style.width * 400
  if (isLine(mark.geometry)) {
    const a = place(mark.geometry.x1, mark.geometry.y1)
    const b = place(mark.geometry.x2, mark.geometry.y2)
    if (!a || !b) return null
    const points = [a.x, a.y, b.x, b.y]
    return mark.type === 'arrow' ? (
      <Arrow
        points={points}
        stroke={stroke}
        fill={stroke}
        strokeWidth={width}
        pointerLength={12}
        pointerWidth={12}
        onMouseDown={onSelect}
      />
    ) : (
      <Line
        points={points}
        stroke={stroke}
        strokeWidth={width}
        onMouseDown={(event) => onSelect(event)}
      />
    )
  }
  if (isPath(mark.geometry)) {
    const points = mark.geometry.points.flatMap((point) => {
      const at = place(point.u, point.v)
      return at ? [at.x, at.y] : []
    })
    if (points.length < 4) return null
    return (
      <Line
        points={points}
        stroke={stroke}
        strokeWidth={Math.max(width, 8)}
        opacity={mark.style.opacity}
        lineCap="round"
        lineJoin="round"
        onMouseDown={(event) => onSelect(event)}
      />
    )
  }
  if (!isRect(mark.geometry)) return null
  const origin = place(mark.geometry.x, mark.geometry.y)
  const far = place(mark.geometry.x + mark.geometry.w, mark.geometry.y + mark.geometry.h)
  if (!origin || !far) return null
  const box = {
    x: Math.min(origin.x, far.x),
    y: Math.min(origin.y, far.y),
    width: Math.abs(far.x - origin.x),
    height: Math.abs(far.y - origin.y)
  }
  const rad = (isRect(mark.geometry) ? mark.geometry.rotation : 0) * (Math.PI / 180)
  const handle =
    selected && onResize ? (
      <Circle
        x={box.x + box.width}
        y={box.y + box.height}
        radius={7}
        fill="#ffffff"
        stroke="#111111"
        onMouseDown={(event) => {
          event.cancelBubble = true
          onResize(event)
        }}
      />
    ) : null
  const rotateHandle =
    selected && onRotate ? (
      <Circle
        x={box.x + (box.width / 2) * Math.cos(rad) - -18 * Math.sin(rad)}
        y={box.y + (box.width / 2) * Math.sin(rad) + -18 * Math.cos(rad)}
        radius={7}
        fill="#e0a106"
        stroke="#111111"
        onMouseDown={(event) => {
          event.cancelBubble = true
          onRotate(event)
        }}
      />
    ) : null
  if (mark.type === 'ellipse') {
    return (
      <>
        <Ellipse
          x={box.x + box.width / 2}
          y={box.y + box.height / 2}
          radiusX={Math.max(box.width / 2, 1)}
          radiusY={Math.max(box.height / 2, 1)}
          stroke={stroke}
          strokeWidth={width}
          fill={mark.style.fill === 'none' ? undefined : mark.style.fill}
          opacity={mark.style.opacity}
          onMouseDown={onSelect}
        />
        {handle}
        {rotateHandle}
      </>
    )
  }
  if (mark.type === 'highlight_rect') {
    return (
      <>
        <Rect
          {...box}
          stroke={stroke}
          strokeWidth={width}
          fill={mark.style.stroke}
          opacity={0.35}
          onMouseDown={onSelect}
        />
        {handle}
        {rotateHandle}
      </>
    )
  }
  return (
    <>
      <Rect
        {...box}
        stroke={stroke}
        strokeWidth={width}
        fill={mark.style.fill === 'none' ? undefined : mark.style.fill}
        opacity={mark.style.opacity}
        rotation={mark.geometry.rotation}
        onMouseDown={onSelect}
      />
      {mark.text ? (
        <Text
          x={box.x}
          y={box.y}
          width={box.width}
          text={mark.text}
          fill={stroke}
          fontSize={Math.max(12, mark.style.fontSize * box.height)}
          listening={false}
        />
      ) : null}
      {handle}
      {rotateHandle}
    </>
  )
}
