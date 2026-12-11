import { useEffect, useRef, useState } from 'react'
import {
  isLine,
  isPath,
  isRect,
  ownerId,
  type AnnotationOwner,
  type AnnotationRecord
} from '@shared/annotations'
import { useCanvasStore } from '../store/canvasStore'

/** SVG marks for a stack slide or page version, in full-image fractions. */
export function OwnerMarks({
  owner,
  editing,
  style
}: {
  owner: AnnotationOwner
  editing?: boolean
  style?: React.CSSProperties
}) {
  const show = useCanvasStore((s) => s.showAnnotations)
  const epoch = useCanvasStore((s) => s.annotationEpoch)
  const [marks, setMarks] = useState<AnnotationRecord[]>([])
  const start = useRef<{ u: number; v: number } | null>(null)
  const kind = owner.kind
  const id = ownerId(owner)

  useEffect(() => {
    if (!show && !editing) return
    const current =
      kind === 'appearance'
        ? { kind, objectId: id }
        : kind === 'slide'
          ? { kind, slideId: id }
          : { kind, versionId: id }
    let cancel = false
    void window.api
      .invoke('ann:state', current)
      .then((state) => {
        if (!cancel) setMarks(state.marks)
      })
      .catch(() => {
        if (!cancel) setMarks([])
      })
    return () => {
      cancel = true
    }
  }, [show, editing, epoch, kind, id])

  if (!show && !editing) return null

  const point = (event: React.PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width <= 0 || box.height <= 0) return null
    return {
      u: (event.clientX - box.left) / box.width,
      v: (event.clientY - box.top) / box.height
    }
  }

  return (
    <svg
      data-testid="owner-marks"
      data-owner={id}
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      style={{ pointerEvents: editing ? 'auto' : 'none', ...style }}
      onPointerDown={(event) => {
        if (!editing) return
        start.current = point(event)
      }}
      onPointerUp={(event) => {
        const from = start.current
        const to = point(event)
        start.current = null
        if (!editing || !from || !to) return
        const x = Math.min(from.u, to.u)
        const y = Math.min(from.v, to.v)
        const w = Math.abs(to.u - from.u)
        const h = Math.abs(to.v - from.v)
        if (w < 0.01 || h < 0.01) return
        void window.api
          .invoke('ann:create', {
            owner,
            type: 'rectangle',
            geometry: { x, y, w, h, rotation: 0 }
          })
          .then(() =>
            useCanvasStore.setState((state) => ({ annotationEpoch: state.annotationEpoch + 1 }))
          )
      }}
    >
      {marks.map((mark) => (
        <Mark key={mark.id} mark={mark} />
      ))}
    </svg>
  )
}

function Mark({ mark }: { mark: AnnotationRecord }) {
  const stroke = mark.style.stroke
  if (isRect(mark.geometry)) {
    return (
      <rect
        x={mark.geometry.x}
        y={mark.geometry.y}
        width={mark.geometry.w}
        height={mark.geometry.h}
        fill={mark.type === 'highlight_rect' ? stroke : 'none'}
        fillOpacity={mark.type === 'highlight_rect' ? 0.35 : 0}
        stroke={stroke}
        strokeWidth={0.008}
      />
    )
  }
  if (isLine(mark.geometry)) {
    return (
      <line
        x1={mark.geometry.x1}
        y1={mark.geometry.y1}
        x2={mark.geometry.x2}
        y2={mark.geometry.y2}
        stroke={stroke}
        strokeWidth={0.008}
      />
    )
  }
  if (isPath(mark.geometry)) {
    return (
      <polyline
        points={mark.geometry.points.map((item) => `${item.u},${item.v}`).join(' ')}
        fill="none"
        stroke={stroke}
        strokeWidth={0.012}
      />
    )
  }
  return null
}
