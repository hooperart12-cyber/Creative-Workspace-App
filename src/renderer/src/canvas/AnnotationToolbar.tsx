import { useEffect } from 'react'
import type { MarkType } from '@shared/annotations'
import { useCanvasStore } from '../store/canvasStore'
import { useWorkspaceStore } from '../store/workspaceStore'
import { worldToScreen } from './geometry'

const TOOLS: { id: MarkType | 'select'; label: string }[] = [
  { id: 'select', label: 'Select' },
  { id: 'highlight_rect', label: 'Highlight' },
  { id: 'highlight_freehand', label: 'Freehand' },
  { id: 'ellipse', label: 'Circle' },
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'line', label: 'Line' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'text', label: 'Note' },
  { id: 'callout', label: 'Callout' }
]

/** Small toolbar beside the image card that is being annotated. */
export function AnnotationToolbar() {
  const objectId = useCanvasStore((s) => s.annotateObjectId)
  const tool = useCanvasStore((s) => s.annotationTool)
  const viewport = useCanvasStore((s) => s.viewport)
  const viewSize = useCanvasStore((s) => s.viewSize)
  const selectedId = useCanvasStore((s) => s.annotationSelectedId)
  const object = useWorkspaceStore((s) => s.board?.objects.find((item) => item.id === objectId))

  useEffect(() => {
    if (!objectId) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
      if (event.key === 'Escape') {
        useCanvasStore.setState({ annotateObjectId: null, annotationSelectedId: null })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [objectId])

  if (!objectId || !object) return null
  const screen = worldToScreen({ x: object.x + object.width, y: object.y }, viewport)
  const left = Math.min(Math.max(8, screen.x + 8), Math.max(8, viewSize.width - 220))
  const top = Math.min(Math.max(8, screen.y), Math.max(8, viewSize.height - 280))

  return (
    <div
      role="toolbar"
      aria-label="Annotate"
      data-testid="annotation-toolbar"
      className="absolute z-30 flex w-48 flex-col gap-1 rounded-md border border-line bg-panel p-2 shadow-lg"
      style={{ left, top }}
    >
      <div className="flex items-center justify-between text-xs">
        <span>Annotate</span>
        <button
          type="button"
          onClick={() =>
            useCanvasStore.setState({ annotateObjectId: null, annotationSelectedId: null })
          }
        >
          Exit
        </button>
      </div>
      <div className="grid grid-cols-2 gap-1">
        {TOOLS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={tool === item.id}
            className={tool === item.id ? 'bg-accent text-ink' : ''}
            onClick={() => useCanvasStore.setState({ annotationTool: item.id })}
          >
            {item.label}
          </button>
        ))}
      </div>
      <label className="text-xs">
        Note text
        <input
          aria-label="Note text"
          className="w-full"
          defaultValue=""
          key={selectedId ?? 'none'}
          onBlur={(event) => {
            if (!selectedId) return
            const text = event.target.value
            void window.api.invoke('ann:state', { kind: 'appearance', objectId }).then((state) => {
              const mark = state.marks.find((item) => item.id === selectedId)
              if (!mark) return
              void window.api.invoke('ann:update', mark.id, mark.revision, { text }).then(() =>
                useCanvasStore.setState((current) => ({
                  annotationEpoch: current.annotationEpoch + 1
                }))
              )
            })
          }}
        />
      </label>
    </div>
  )
}
