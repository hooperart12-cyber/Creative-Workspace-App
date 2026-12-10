import { useEffect, useState } from 'react'
import { aspectWarning, type AnnotationOwner, type AnnotationRecord } from '@shared/annotations'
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
  }[]
}) {
  const [open, setOpen] = useState(false)
  const [marks, setMarks] = useState<AnnotationRecord[]>([])
  const [chosen, setChosen] = useState<string[]>([])
  const [target, setTarget] = useState(0)
  useEffect(() => {
    if (!open) return
    void window.api.invoke('ann:state', source).then((state) => {
      setMarks(state.marks)
      setChosen(state.marks.map((mark) => mark.id))
    })
  }, [open, source])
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
