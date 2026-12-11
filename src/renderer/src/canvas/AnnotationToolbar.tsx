import { useEffect, useState } from 'react'
import { cropOf } from '@shared/crop'
import {
  KEYBOARD_STEP,
  KEYBOARD_STEP_LARGE,
  markIntersectsCrop,
  nudge,
  ownerKey,
  resizeGeometry,
  type AnnotationOwner,
  type AnnotationRecord,
  type AnnotationState,
  type MarkType
} from '@shared/annotations'
import { hiddenLayers, setLayerHidden } from './annotationSession'
import { useCanvasStore } from '../store/canvasStore'
import { useWorkspaceStore } from '../store/workspaceStore'
import { worldToScreen } from './geometry'

let copiedMarks: string[] = []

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
  const selectedIds = useCanvasStore((s) => s.annotationSelectedIds)
  const epoch = useCanvasStore((s) => s.annotationEpoch)
  const uncropped = useCanvasStore((s) => s.annotationUncropped)
  const object = useWorkspaceStore((s) => s.board?.objects.find((item) => item.id === objectId))
  const [state, setState] = useState<AnnotationState | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('all')
  const [navOpen, setNavOpen] = useState(true)
  const owner = objectId ? { kind: 'appearance' as const, objectId } : null

  useEffect(() => {
    if (!objectId) return
    const current = { kind: 'appearance' as const, objectId }
    let cancel = false
    void window.api.invoke('ann:state', current).then((next) => {
      if (!cancel) setState(next)
    })
    return () => {
      cancel = true
    }
  }, [objectId, epoch])

  useEffect(() => {
    if (!objectId) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return
      }
      // Arrow moves the selection in image fractions, so a rotated card stays on the artwork.
      // Shift uses a larger step. Alt resizes. A text field above is left alone.
      if (
        !event.repeat &&
        !event.ctrlKey &&
        !event.metaKey &&
        (event.key === 'ArrowLeft' ||
          event.key === 'ArrowRight' ||
          event.key === 'ArrowUp' ||
          event.key === 'ArrowDown') &&
        useCanvasStore.getState().annotationSelectedIds.length > 0
      ) {
        event.preventDefault()
        const step = event.shiftKey ? KEYBOARD_STEP_LARGE : KEYBOARD_STEP
        const du = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
        const dv = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
        const resize = event.altKey
        const ids = useCanvasStore.getState().annotationSelectedIds
        void window.api
          .invoke('ann:state', { kind: 'appearance', objectId })
          .then((state) => {
            const items = state.marks
              .filter((mark) => ids.includes(mark.id))
              .map((mark) => ({
                id: mark.id,
                revision: mark.revision,
                geometry: resize
                  ? resizeGeometry(mark.geometry, du, dv)
                  : nudge(mark.geometry, du, dv)
              }))
            if (items.length === 0) return null
            return window.api.invoke('ann:transform', items)
          })
          .then((result) => {
            if (!result) return
            useCanvasStore.setState({ annotationUndo: result.undos.at(-1) ?? null })
            bump()
          })
      }
      if (event.key === 'Escape') {
        useCanvasStore.setState({
          annotateObjectId: null,
          annotationSelectedId: null,
          annotationSelectedIds: []
        })
      }
      const selected = useCanvasStore.getState().annotationSelectedIds
      if ((event.key === 'Delete' || event.key === 'Backspace') && selected.length > 0) {
        event.preventDefault()
        void removeMarks(objectId, selected)
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        const undo = useCanvasStore.getState().annotationUndo
        if (!undo) return
        event.preventDefault()
        void window.api.invoke('ann:undo', undo).then(() => bump())
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'd' &&
        selected.length > 0
      ) {
        event.preventDefault()
        void window.api.invoke('ann:duplicate', selected).then(() => bump())
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'c' &&
        selected.length > 0
      ) {
        event.preventDefault()
        copiedMarks = [...selected]
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'v' &&
        copiedMarks.length > 0
      ) {
        event.preventDefault()
        void window.api.invoke('ann:duplicate', copiedMarks).then(() => bump())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [objectId])

  if (!objectId || !object || !owner) return null
  const screen = worldToScreen({ x: object.x + object.width, y: object.y }, viewport)
  const left = Math.min(Math.max(8, screen.x + 8), Math.max(8, viewSize.width - 280))
  const top = Math.min(Math.max(8, screen.y), Math.max(8, viewSize.height - 360))
  const mark = state?.marks.find((item) => item.id === selectedId) ?? null
  const hidden = new Set(hiddenLayers(owner))
  const rows = (state?.marks ?? [])
    .filter((item) => statusFilter === 'all' || item.status === statusFilter)
    .slice(0, 40)

  return (
    <div
      role="toolbar"
      aria-label="Annotate"
      data-testid="annotation-toolbar"
      className="absolute z-30 flex max-h-[70vh] w-64 flex-col gap-1 overflow-auto rounded-md border border-line bg-panel p-2 text-xs shadow-lg"
      style={{ left, top }}
    >
      <div className="flex items-center justify-between">
        <span>Annotate</span>
        <button type="button" onClick={() => exit()}>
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
      <div className="flex flex-wrap gap-1">
        <button type="button" onClick={() => void removeMarks(objectId, selectedIds)}>
          Delete
        </button>
        <button
          type="button"
          onClick={() => void window.api.invoke('ann:duplicate', selectedIds).then(() => bump())}
        >
          Duplicate
        </button>
        <button
          type="button"
          aria-pressed={uncropped}
          onClick={() => useCanvasStore.setState({ annotationUncropped: !uncropped })}
        >
          {uncropped ? 'View crop' : 'View uncropped'}
        </button>
      </div>
      {mark ? <StyleFields mark={mark} /> : null}
      <LayerList
        owner={owner}
        layers={state?.layers ?? []}
        deleted={state?.deletedLayers ?? []}
        hidden={hidden}
      />
      <button type="button" aria-expanded={navOpen} onClick={() => setNavOpen((open) => !open)}>
        Marks ({state?.marks.length ?? 0})
      </button>
      {navOpen ? (
        <div data-testid="annotation-navigator">
          <select
            aria-label="Mark status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as 'all' | 'open' | 'resolved')}
          >
            <option value="all">All</option>
            <option value="open">Open</option>
            <option value="resolved">Resolved</option>
          </select>
          <ul>
            {rows.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    const image = object.asset
                    const stored = image ? cropOf(object.data) : null
                    const outside =
                      !!image?.width &&
                      !!image.height &&
                      !!stored &&
                      !markIntersectsCrop(
                        item.geometry,
                        { width: image.width, height: image.height },
                        { x: stored.x, y: stored.y, w: stored.width, h: stored.height }
                      )
                    useCanvasStore.setState({
                      annotationSelectedId: item.id,
                      annotationSelectedIds: [item.id],
                      showAnnotations: true,
                      annotationUncropped: outside
                        ? true
                        : useCanvasStore.getState().annotationUncropped
                    })
                  }}
                >
                  {item.text || item.type} · {item.status} ·{' '}
                  {new Date(item.updatedAt).toLocaleDateString()}
                </button>
              </li>
            ))}
          </ul>
          {(state?.marks.length ?? 0) > 40 ? <p>Showing the first 40.</p> : null}
        </div>
      ) : null}
      {mark ? <ThreadPanel mark={mark} owner={owner} /> : null}
    </div>
  )
}

function StyleFields({ mark }: { mark: AnnotationRecord }) {
  const save = (patch: {
    style?: unknown
    text?: string
    status?: 'open' | 'resolved'
    geometry?: unknown
  }) => {
    void window.api.invoke('ann:update', mark.id, mark.revision, patch).then((result) => {
      useCanvasStore.setState({ annotationUndo: result.undo })
      bump()
    })
  }
  const rotation = 'rotation' in mark.geometry ? mark.geometry.rotation : 0
  return (
    <div className="grid grid-cols-2 gap-1">
      <label>
        Stroke
        <input
          aria-label="Stroke color"
          type="color"
          value={mark.style.stroke}
          onChange={(event) => save({ style: { ...mark.style, stroke: event.target.value } })}
        />
      </label>
      <label>
        Fill
        <input
          aria-label="Fill color"
          type="color"
          value={mark.style.fill === 'none' ? '#ffffff' : mark.style.fill}
          onChange={(event) => save({ style: { ...mark.style, fill: event.target.value } })}
        />
      </label>
      <button
        type="button"
        onClick={() =>
          save({ style: { ...mark.style, fill: mark.style.fill === 'none' ? '#ffffff' : 'none' } })
        }
      >
        {mark.style.fill === 'none' ? 'Add fill' : 'No fill'}
      </button>
      <label>
        Opacity
        <input
          aria-label="Opacity"
          type="number"
          min={0.05}
          max={1}
          step={0.05}
          defaultValue={mark.style.opacity}
          key={`opacity-${mark.revision}`}
          onBlur={(event) =>
            save({ style: { ...mark.style, opacity: Number(event.target.value) } })
          }
        />
      </label>
      <label>
        Width
        <input
          aria-label="Stroke width"
          type="number"
          min={0.002}
          max={0.2}
          step={0.002}
          defaultValue={mark.style.width}
          key={`width-${mark.revision}`}
          onBlur={(event) => save({ style: { ...mark.style, width: Number(event.target.value) } })}
        />
      </label>
      <label>
        Text size
        <input
          aria-label="Text size"
          type="number"
          min={0.02}
          max={0.4}
          step={0.01}
          defaultValue={mark.style.fontSize}
          key={`font-${mark.revision}`}
          onBlur={(event) =>
            save({ style: { ...mark.style, fontSize: Number(event.target.value) } })
          }
        />
      </label>
      <label>
        Rotation
        <input
          aria-label="Rotation"
          type="number"
          min={-360}
          max={360}
          defaultValue={rotation}
          key={`rot-${mark.revision}`}
          onBlur={(event) => {
            if (!('rotation' in mark.geometry)) return
            save({ geometry: { ...mark.geometry, rotation: Number(event.target.value) } })
          }}
        />
      </label>
      <label>
        Note text
        <input
          aria-label="Note text"
          defaultValue={mark.text}
          key={`text-${mark.id}-${mark.revision}`}
          onBlur={(event) => save({ text: event.target.value })}
        />
      </label>
      <button
        type="button"
        onClick={() => save({ status: mark.status === 'open' ? 'resolved' : 'open' })}
      >
        {mark.status === 'open' ? 'Resolve' : 'Reopen'}
      </button>
    </div>
  )
}

function LayerList({
  owner,
  layers,
  deleted,
  hidden
}: {
  owner: AnnotationOwner
  layers: AnnotationState['layers']
  deleted: AnnotationState['deletedLayers']
  hidden: Set<string>
}) {
  const move = (index: number, delta: number) => {
    const next = layers.map((layer) => layer.id)
    const swap = index + delta
    if (swap < 0 || swap >= next.length) return
    const [id] = next.splice(index, 1)
    next.splice(swap, 0, id!)
    void window.api.invoke('ann:reorderLayers', owner, next).then(() => bump())
  }
  return (
    <div>
      <div className="flex gap-1">
        <input
          aria-label="New layer"
          placeholder="New layer"
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            const name = event.currentTarget.value
            event.currentTarget.value = ''
            if (!name.trim()) return
            void window.api.invoke('ann:addLayer', owner, name).then(() => bump())
          }}
        />
      </div>
      <ul>
        {layers.map((layer, index) => (
          <li key={layer.id} className="flex items-center gap-1">
            <input
              type="checkbox"
              aria-label={`Show ${layer.name}`}
              checked={!hidden.has(layer.id)}
              onChange={(event) => {
                setLayerHidden(owner, layer.id, !event.target.checked)
                bump()
              }}
            />
            <input
              aria-label={`Rename ${layer.name}`}
              defaultValue={layer.name}
              key={`${layer.id}-${layer.revision}`}
              onBlur={(event) => {
                const name = event.target.value.trim()
                if (!name || name === layer.name) return
                void window.api
                  .invoke('ann:renameLayer', layer.id, layer.revision, name)
                  .then(() => bump())
              }}
            />
            <button
              type="button"
              aria-label={`Move ${layer.name} up`}
              onClick={() => move(index, -1)}
            >
              Up
            </button>
            <button
              type="button"
              aria-label={`Move ${layer.name} down`}
              onClick={() => move(index, 1)}
            >
              Down
            </button>
            <button
              type="button"
              aria-label={`Delete ${layer.name}`}
              onClick={() =>
                void window.api
                  .invoke('ann:trashLayer', layer.id, layer.revision, 'trash')
                  .then(() => bump())
              }
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      {deleted.length > 0 ? (
        <ul>
          {deleted.map((layer) => (
            <li key={layer.id}>
              <button
                type="button"
                aria-label={`Restore ${layer.name}`}
                onClick={() =>
                  void window.api.invoke('ann:restoreLayer', layer.id).then(() => bump())
                }
              >
                Restore {layer.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function ThreadPanel({ mark, owner }: { mark: AnnotationRecord; owner: AnnotationOwner }) {
  const epoch = useCanvasStore((s) => s.annotationEpoch)
  const [threads, setThreads] = useState<
    { id: string; kind: 'm8_comment' | 'm9_page_comment'; body: string }[]
  >([])
  const [link, setLink] = useState<AnnotationState['threads'][number] | null>(null)
  const [messages, setMessages] = useState<{ body: string; createdAt: number }[]>([])
  const key = ownerKey(owner)
  useEffect(() => {
    let cancel = false
    void window.api.invoke('ann:state', owner).then((next) => {
      if (cancel) return
      setLink(next.threads.find((item) => item.annotationId === mark.id) ?? null)
    })
    void window.api.invoke('ann:threads', owner).then((rows) => {
      if (!cancel) setThreads(rows)
    })
    return () => {
      cancel = true
    }
    // The owner object is rebuilt each render. `key` is its stable identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, mark.id, mark.revision, epoch])
  useEffect(() => {
    if (!link) return
    void window.api.invoke('ann:messages', link.threadKind, link.threadId).then((detail) => {
      setMessages(detail.available ? detail.messages : [])
    })
  }, [link])
  return (
    <div>
      <p>
        {link ? (link.available ? 'Linked comment' : 'Thread unavailable') : 'No comment linked'}
      </p>
      <ul>
        {messages.map((message) => (
          <li key={message.createdAt}>{message.body}</li>
        ))}
      </ul>
      <select
        aria-label="Existing comment"
        defaultValue=""
        onChange={(event) => {
          const threadId = event.target.value
          if (!threadId) return
          const thread = threads.find((item) => item.id === threadId)
          if (!thread) return
          void window.api.invoke('ann:link', mark.id, thread.kind, threadId).then(() => bump())
        }}
      >
        <option value="">Link a comment</option>
        {threads.map((thread) => (
          <option key={thread.id} value={thread.id}>
            {thread.body.slice(0, 40) || 'Comment'}
          </option>
        ))}
      </select>
    </div>
  )
}

/** Links marks on a slide or page version to the comment thread that already exists there. */
export function VersionCommentLinks({ owner }: { owner: AnnotationOwner }) {
  const epoch = useCanvasStore((s) => s.annotationEpoch)
  const key = ownerKey(owner)
  const [marks, setMarks] = useState<AnnotationRecord[]>([])
  useEffect(() => {
    let cancel = false
    void window.api.invoke('ann:state', owner).then((next) => {
      if (!cancel) setMarks(next.marks)
    })
    return () => {
      cancel = true
    }
    // The owner object is rebuilt each render. `key` is its stable identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, epoch])
  if (marks.length === 0) return null
  return (
    <div className="max-h-36 overflow-auto px-2 text-xs">
      {marks.slice(0, 8).map((mark) => (
        <ThreadPanel key={`${mark.id}-${mark.revision}`} mark={mark} owner={owner} />
      ))}
    </div>
  )
}

function bump(): void {
  useCanvasStore.setState((state) => ({ annotationEpoch: state.annotationEpoch + 1 }))
}

function exit(): void {
  useCanvasStore.setState({
    annotateObjectId: null,
    annotationSelectedId: null,
    annotationSelectedIds: []
  })
}

async function removeMarks(objectId: string, ids: string[]): Promise<void> {
  const state = await window.api.invoke('ann:state', { kind: 'appearance', objectId })
  for (const id of ids) {
    const mark = state.marks.find((item) => item.id === id)
    if (!mark) continue
    const removed = await window.api.invoke('ann:trash', mark.id, mark.revision)
    useCanvasStore.setState({ annotationUndo: removed.undo })
  }
  useCanvasStore.setState({ annotationSelectedId: null, annotationSelectedIds: [] })
  bump()
}
