import { useEffect, useState } from 'react'
import {
  aspectWarning,
  isLine,
  isPath,
  isRect,
  ownerKey,
  type AnnotationOwner,
  type AnnotationRecord
} from '@shared/annotations'
import { useCanvasStore } from '../store/canvasStore'

/** Preview a copy onto another slide or page version. Cancel writes nothing. */
export function CopyMarks({
  source,
  sourceSize,
  targets
}: {
  source: AnnotationOwner
  sourceSize: { width: number; height: number } | null
  targets: {
    label: string
    owner: AnnotationOwner
    size: { width: number; height: number } | null
    previewSrc?: string | null
  }[]
}) {
  const [open, setOpen] = useState(false)
  const [marks, setMarks] = useState<AnnotationRecord[]>([])
  const [chosen, setChosen] = useState<string[]>([])
  const [target, setTarget] = useState(0)
  const sourceKey = ownerKey(source)
  useEffect(() => {
    if (!open) return
    void window.api.invoke('ann:state', source).then((state) => {
      setMarks(state.marks)
      setChosen(state.marks.map((mark) => mark.id))
    })
    // `source` is a fresh object each render. `sourceKey` is its identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sourceKey])
  if (targets.length === 0) return null
  const next = targets[target] ?? targets[0]!
  const warning = sourceSize && next.size ? aspectWarning(sourceSize, next.size) : null
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}>
        Copy marks
      </button>
    )
  }
  return (
    <div role="dialog" aria-label="Copy marks" className="rounded border border-line p-2 text-xs">
      <p>Copy onto {next.label}</p>
      {warning ? <p>{warning}</p> : <p>Marks keep their relative place on the picture.</p>}
      <div
        data-testid="copy-preview"
        className="relative my-1 bg-black"
        style={{
          width: 160,
          aspectRatio:
            next.size && next.size.width > 0 && next.size.height > 0
              ? `${next.size.width} / ${next.size.height}`
              : '1 / 1'
        }}
      >
        {next.previewSrc ? (
          <img alt="" src={next.previewSrc} className="absolute inset-0 h-full w-full" />
        ) : null}
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox="0 0 1 1"
          preserveAspectRatio="none"
        >
          {marks
            .filter((mark) => chosen.includes(mark.id))
            .map((mark) =>
              isRect(mark.geometry) ? (
                <rect
                  key={mark.id}
                  x={mark.geometry.x}
                  y={mark.geometry.y}
                  width={mark.geometry.w}
                  height={mark.geometry.h}
                  fill="none"
                  stroke="#e0a106"
                  strokeWidth={0.015}
                />
              ) : isLine(mark.geometry) ? (
                <line
                  key={mark.id}
                  x1={mark.geometry.x1}
                  y1={mark.geometry.y1}
                  x2={mark.geometry.x2}
                  y2={mark.geometry.y2}
                  stroke="#e0a106"
                  strokeWidth={0.015}
                />
              ) : isPath(mark.geometry) ? (
                <polyline
                  key={mark.id}
                  points={mark.geometry.points.map((point) => `${point.u},${point.v}`).join(' ')}
                  fill="none"
                  stroke="#e0a106"
                  strokeWidth={0.015}
                />
              ) : null
            )}
        </svg>
      </div>
      <select
        aria-label="Copy target"
        value={target}
        onChange={(event) => setTarget(Number(event.target.value))}
      >
        {targets.map((item, index) => (
          <option key={item.label} value={index}>
            {item.label}
          </option>
        ))}
      </select>
      <ul>
        {marks.map((mark) => (
          <li key={mark.id}>
            <label>
              <input
                type="checkbox"
                checked={chosen.includes(mark.id)}
                onChange={(event) =>
                  setChosen((ids) =>
                    event.target.checked ? [...ids, mark.id] : ids.filter((id) => id !== mark.id)
                  )
                }
              />
              {mark.text || mark.type}
            </label>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setOpen(false)}>
        Cancel
      </button>
      <button
        type="button"
        onClick={() => {
          void window.api.invoke('ann:copy', chosen, next.owner).then(() => {
            setOpen(false)
            useCanvasStore.setState((state) => ({ annotationEpoch: state.annotationEpoch + 1 }))
          })
        }}
      >
        Copy
      </button>
    </div>
  )
}
