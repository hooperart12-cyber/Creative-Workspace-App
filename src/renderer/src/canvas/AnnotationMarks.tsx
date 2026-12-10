import { useEffect, useRef, useState } from 'react'
import { Arrow, Ellipse, Line, Rect, Text } from 'react-konva'
import type Konva from 'konva'
import { cropOf } from '@shared/crop'
import {
  cardPointToSource,
  isLine,
  isPath,
  isRect,
  markIntersectsCrop,
  sourceToCard,
  type AnnotationRecord,
  type SourceCrop
} from '@shared/annotations'
import type { CanvasObject } from '@shared/types'
import { useCanvasStore } from '../store/canvasStore'

/** Marks drawn on one image card. Hidden unless this window is showing or editing them. */
export function AnnotationMarks({ object }: { object: CanvasObject }) {
  const show = useCanvasStore((s) => s.showAnnotations)
  const editing = useCanvasStore((s) => s.annotateObjectId) === object.id
  const tool = useCanvasStore((s) => s.annotationTool)
  const epoch = useCanvasStore((s) => s.annotationEpoch)
  const selectedId = useCanvasStore((s) => s.annotationSelectedId)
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

  if ((!show && !editing) || !image) return null

  const card = { width: object.width, height: object.height }
  const place = (u: number, v: number) => sourceToCard(u, v, card, image, crop)

  const stop = (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    event.cancelBubble = true
  }

  const begin = (event: Konva.KonvaEventObject<MouseEvent>) => {
    if (!editing || tool === 'select') return
    stop(event)
    const local = event.target.getRelativePointerPosition()
    if (!local) return
    const point = cardPointToSource(local.x, local.y, card, image, crop)
    if (!point) return
    draft.current = { ...point, points: [point] }
    setPreview(null)
  }

  const move = (event: Konva.KonvaEventObject<MouseEvent>) => {
    if (!draft.current || !editing || tool === 'select') return
    stop(event)
    const local = event.target.getRelativePointerPosition()
    if (!local) return
    const point = cardPointToSource(local.x, local.y, card, image, crop)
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
      annotationSelectedId: created.id
    }))
  }

  const visible = (mark: AnnotationRecord) =>
    crop == null || markIntersectsCrop(mark.geometry, image, crop)

  return (
    <>
      {marks.filter(visible).map((mark) => (
        <MarkShape
          key={mark.id}
          mark={mark}
          place={place}
          selected={selectedId === mark.id}
          onSelect={() => {
            if (!editing) return
            useCanvasStore.setState({ annotationSelectedId: mark.id })
          }}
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
  onSelect
}: {
  mark: AnnotationRecord
  place: (u: number, v: number) => { x: number; y: number } | null
  selected: boolean
  onSelect: () => void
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
      <Line points={points} stroke={stroke} strokeWidth={width} onMouseDown={onSelect} />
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
        onMouseDown={onSelect}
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
  if (mark.type === 'ellipse') {
    return (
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
    )
  }
  if (mark.type === 'highlight_rect') {
    return (
      <Rect
        {...box}
        stroke={stroke}
        strokeWidth={width}
        fill={mark.style.stroke}
        opacity={0.35}
        onMouseDown={onSelect}
      />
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
    </>
  )
}
