import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import type { Destination } from '@shared/destinations'
import {
  dropPlacement,
  NAV_SOURCE_MIME,
  type NavState,
  type NavUndo,
  type TocNodeView
} from '@shared/navigation'
import { navDragDestination } from './drag'
import { navigateTo, previewDestination } from '../relations/navigate'
import { useCanvasStore } from '../store/canvasStore'
import { reportError } from '../store/projectStore'
import { useWorkspaceStore } from '../store/workspaceStore'

const OPEN_KEY = 'cw-nav-open'
const TOC_KEY = 'cw-toc-open'
const PINS_KEY = 'cw-pins-open'
const NODES_KEY = 'cw-toc-nodes'
const SCROLL_KEY = 'cw-toc-scroll'
const NAV_TYPES = [
  NAV_SOURCE_MIME,
  'application/x-cw-board',
  'application/x-cw-collection',
  'application/x-cw-toc-node'
]
const ROW_LIMIT = 80

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const value = sessionStorage.getItem(key)
    if (value == null) return fallback
    return value !== '0'
  } catch {
    return fallback
  }
}

function writeFlag(key: string, value: boolean): void {
  try {
    sessionStorage.setItem(key, value ? '1' : '0')
  } catch {
    // This window will just start from the default next time.
  }
}

function readExpanded(): Set<string> {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(NODES_KEY) ?? '[]') as unknown
    return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [])
  } catch {
    return new Set()
  }
}

interface FlatRow {
  node: TocNodeView
  depth: number
}

function flatten(
  nodes: TocNodeView[],
  expanded: Set<string>,
  limit: number
): { rows: FlatRow[]; more: boolean } {
  const byParent = new Map<string | null, TocNodeView[]>()
  for (const node of nodes) {
    const key = node.parentId
    const list = byParent.get(key) ?? []
    list.push(node)
    byParent.set(key, list)
  }
  for (const list of byParent.values()) list.sort((a, b) => a.orderKey - b.orderKey)
  const rows: FlatRow[] = []
  let truncated = false
  const walk = (parentId: string | null, depth: number) => {
    for (const node of byParent.get(parentId) ?? []) {
      if (rows.length >= limit) {
        truncated = true
        return
      }
      rows.push({ node, depth })
      if (node.nodeType === 'section' && expanded.has(node.id)) walk(node.id, depth + 1)
    }
  }
  walk(null, 0)
  return { rows, more: truncated }
}

/** Master contents and the one Pins list. Collapse and selection stay in this window. */
export function NavigationSection() {
  const [state, setState] = useState<NavState | null>(null)
  const [open, setOpen] = useState(() => readFlag(OPEN_KEY, true))
  const [tocOpen, setTocOpen] = useState(() => readFlag(TOC_KEY, true))
  const [pinsOpen, setPinsOpen] = useState(() => readFlag(PINS_KEY, true))
  const [expanded, setExpanded] = useState<Set<string>>(readExpanded)
  const [selected, setSelected] = useState<string | null>(null)
  const [limit, setLimit] = useState(ROW_LIMIT)
  const [undo, setUndo] = useState<NavUndo | null>(null)
  const [draft, setDraft] = useState('')
  const [form, setForm] = useState<'section' | 'entry' | 'group' | 'anchor' | 'retarget' | null>(
    null
  )
  const [drop, setDrop] = useState<{ id: string; place: 'before' | 'after' | 'inside' } | null>(
    null
  )
  const boardId = useWorkspaceStore((s) => s.board?.id ?? null)
  const boardList = useWorkspaceStore((s) => s.tree?.boards)
  const boards = boardList ?? []
  const flat = useMemo(
    () => flatten(state?.nodes ?? [], expanded, limit),
    [state?.nodes, expanded, limit]
  )

  const reload = () => {
    void window.api
      .invoke('nav:state')
      .then(setState)
      .catch((error) => reportError(error))
  }

  useEffect(() => {
    reload()
    const onContent = () => reload()
    const onOpen = () => {
      setOpen(true)
      setTocOpen(true)
      writeFlag(OPEN_KEY, true)
      writeFlag(TOC_KEY, true)
    }
    const off = window.api.on('project:contentChanged', onContent)
    document.addEventListener('cw-open-toc', onOpen)
    return () => {
      off()
      document.removeEventListener('cw-open-toc', onOpen)
    }
  }, [])

  const rememberExpanded = (next: Set<string>) => {
    setExpanded(next)
    try {
      sessionStorage.setItem(NODES_KEY, JSON.stringify([...next]))
    } catch {
      // Expansion is only a view preference.
    }
  }

  const run = async (work: () => Promise<{ undo?: NavUndo } | void>) => {
    try {
      const result = await work()
      if (result && 'undo' in result && result.undo) setUndo(result.undo)
      reload()
    } catch (error) {
      reportError(error)
    }
  }

  const toggleNode = (id: string) => {
    const next = new Set(expanded)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    rememberExpanded(next)
  }

  const activate = (node: TocNodeView) => {
    if (node.destination) void navigateTo(node.destination)
    else toggleNode(node.id)
  }

  const onTreeKey = (event: KeyboardEvent) => {
    const ids = flat.rows.map((row) => row.node.id)
    const index = selected ? ids.indexOf(selected) : -1
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = ids[index + (event.key === 'ArrowDown' ? 1 : -1)] ?? ids[0]
      if (next) setSelected(next)
      return
    }
    const node = flat.rows.find((row) => row.node.id === selected)?.node
    if (!node) return
    if (event.key === 'ArrowRight' && node.nodeType === 'section') {
      event.preventDefault()
      const next = new Set(expanded)
      next.add(node.id)
      rememberExpanded(next)
    }
    if (event.key === 'ArrowLeft' && node.nodeType === 'section') {
      event.preventDefault()
      const next = new Set(expanded)
      next.delete(node.id)
      rememberExpanded(next)
    }
    if (event.key === 'Enter') {
      const target = event.target
      if (target instanceof HTMLElement && target.closest('button, a, input, select, textarea')) {
        return
      }
      event.preventDefault()
      activate(node)
    }
  }

  const acceptDestination = (parentId: string | null, destination: Destination | null) => {
    if (!destination) return
    void run(() =>
      window.api.invoke('nav:addEntry', {
        parentId,
        destination
      })
    )
  }

  const destinationFromDrop = (transfer: DataTransfer) => {
    const payload = navDragDestination(transfer)
    if (payload) return payload
    const board = transfer.getData('application/x-cw-board')
    if (board) return { kind: 'board' as const, boardId: board }
    const collection = transfer.getData('application/x-cw-collection')
    if (collection) return { kind: 'collection' as const, collectionId: collection }
    return null
  }

  return (
    <section className="mt-2 border-t border-line pt-2" aria-label="Navigation">
      <button
        type="button"
        className="flex w-full items-center justify-between px-3 py-1 text-left text-xs font-semibold tracking-wide text-muted uppercase"
        aria-expanded={open}
        onClick={() => {
          const next = !open
          setOpen(next)
          writeFlag(OPEN_KEY, next)
        }}
      >
        Navigation
        <span>{open ? '▾' : '▸'}</span>
      </button>
      {open && state && (
        <div className="px-2 pb-2">
          <button
            type="button"
            className="flex w-full items-center justify-between rounded px-1 py-1 text-left text-xs"
            aria-expanded={tocOpen}
            onClick={() => {
              const next = !tocOpen
              setTocOpen(next)
              writeFlag(TOC_KEY, next)
            }}
          >
            <span>{state.toc.title}</span>
            <span>{tocOpen ? '▾' : '▸'}</span>
          </button>
          {tocOpen && (
            <div className="flex flex-col gap-1" onKeyDown={onTreeKey}>
              <div className="flex flex-wrap gap-1 px-1">
                <button
                  type="button"
                  className="rounded border border-line px-1 py-0.5 text-[10px]"
                  onClick={() => setForm('section')}
                >
                  Add section
                </button>
                <button
                  type="button"
                  className="rounded border border-line px-1 py-0.5 text-[10px]"
                  onClick={() => setForm('entry')}
                >
                  Add entry
                </button>
                <button
                  type="button"
                  className="rounded border border-line px-1 py-0.5 text-[10px]"
                  onClick={() => setForm('anchor')}
                >
                  Create anchor
                </button>
                <button
                  type="button"
                  className="rounded border border-line px-1 py-0.5 text-[10px]"
                  aria-label="Undo navigation"
                  disabled={!undo}
                  onClick={() =>
                    undo &&
                    void run(async () => {
                      await window.api.invoke('nav:undo', undo)
                      setUndo(null)
                    })
                  }
                >
                  Undo
                </button>
              </div>
              {form === 'section' && (
                <form
                  className="flex gap-1 px-1"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const parent = state.nodes.find(
                      (node) => node.id === selected && node.nodeType === 'section'
                    )
                    void run(() => window.api.invoke('nav:addSection', parent?.id ?? null, draft))
                    setDraft('')
                    setForm(null)
                  }}
                >
                  <input
                    aria-label="Section name"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    className="w-full rounded border border-line bg-canvas px-1 py-0.5 text-xs"
                  />
                  <button type="submit" className="text-xs">
                    Add
                  </button>
                </form>
              )}
              {form === 'entry' && (
                <label className="px-1 text-xs">
                  Board
                  <select
                    aria-label="Entry board"
                    className="mt-1 w-full rounded border border-line bg-canvas px-1 py-0.5"
                    defaultValue=""
                    onChange={(event) => {
                      if (!event.target.value) return
                      const parent = state.nodes.find(
                        (node) => node.id === selected && node.nodeType === 'section'
                      )
                      acceptDestination(parent?.id ?? null, {
                        kind: 'board',
                        boardId: event.target.value
                      })
                      setForm(null)
                    }}
                  >
                    <option value="">Choose a board</option>
                    {boards.map((board) => (
                      <option key={board.id} value={board.id}>
                        {board.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {form === 'anchor' && boardId && (
                <form
                  className="flex gap-1 px-1"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const canvas = useCanvasStore.getState()
                    const worldX =
                      (canvas.viewSize.width / 2 - canvas.viewport.x) / canvas.viewport.zoom
                    const worldY =
                      (canvas.viewSize.height / 2 - canvas.viewport.y) / canvas.viewport.zoom
                    void run(async () => {
                      await window.api.invoke('nav:createAnchor', {
                        boardId,
                        name: draft,
                        mode: 'fixed_point',
                        x: worldX,
                        y: worldY
                      })
                    })
                    setDraft('')
                    setForm(null)
                  }}
                >
                  <input
                    aria-label="Anchor name"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    className="w-full rounded border border-line bg-canvas px-1 py-0.5 text-xs"
                  />
                  <button type="submit" className="text-xs">
                    Add
                  </button>
                </form>
              )}
              <div
                role="tree"
                aria-label="Master contents"
                className="max-h-64 overflow-auto"
                ref={(node) => {
                  if (!node) return
                  const saved = Number(sessionStorage.getItem(SCROLL_KEY) ?? '0')
                  if (Number.isFinite(saved) && node.scrollTop === 0 && saved > 0)
                    node.scrollTop = saved
                }}
                onScroll={(event) => {
                  try {
                    sessionStorage.setItem(SCROLL_KEY, String(event.currentTarget.scrollTop))
                  } catch {
                    // Scroll position is only for this window.
                  }
                }}
                onDragOver={(event) => {
                  if (flat.rows.length > 0) return
                  const types = [...event.dataTransfer.types]
                  if (!NAV_TYPES.some((type) => types.includes(type))) return
                  if (types.includes('application/x-cw-toc-node')) return
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'copy'
                }}
                onDrop={(event) => {
                  if (flat.rows.length > 0) return
                  event.preventDefault()
                  event.stopPropagation()
                  acceptDestination(null, destinationFromDrop(event.dataTransfer))
                }}
              >
                {flat.rows.map(({ node, depth }) => (
                  <div
                    key={node.id}
                    role="treeitem"
                    aria-selected={selected === node.id}
                    aria-expanded={node.nodeType === 'section' ? expanded.has(node.id) : undefined}
                    draggable
                    style={{ paddingLeft: 8 + depth * 12 }}
                    data-drop-place={drop?.id === node.id ? drop.place : undefined}
                    className={`flex items-center gap-1 rounded px-1 py-0.5 text-xs ${selected === node.id ? 'bg-accent/10' : ''} ${drop?.id === node.id ? 'ring-1 ring-accent' : ''}`}
                    onClick={() => setSelected(node.id)}
                    onDoubleClick={() => activate(node)}
                    onDragStart={(event) => {
                      event.dataTransfer.setData('application/x-cw-toc-node', node.id)
                      event.dataTransfer.effectAllowed = 'move'
                    }}
                    onDragOver={(event) => {
                      const types = [...event.dataTransfer.types]
                      if (!NAV_TYPES.some((type) => types.includes(type))) return
                      event.preventDefault()
                      event.dataTransfer.dropEffect = types.includes('application/x-cw-toc-node')
                        ? 'move'
                        : 'copy'
                      const bounds = event.currentTarget.getBoundingClientRect()
                      const place =
                        event.clientY < bounds.top + bounds.height / 3
                          ? 'before'
                          : event.clientY > bounds.bottom - bounds.height / 3
                            ? 'after'
                            : 'inside'
                      setDrop({
                        id: node.id,
                        place: node.nodeType === 'entry' && place === 'inside' ? 'after' : place
                      })
                    }}
                    onDrop={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      const place = drop?.id === node.id ? drop.place : 'after'
                      const moving = event.dataTransfer.getData('application/x-cw-toc-node')
                      const incoming = destinationFromDrop(event.dataTransfer)
                      setDrop(null)
                      if (!state) return
                      const siblings = state.nodes
                        .filter(
                          (item) =>
                            item.parentId ===
                              (place === 'inside' && node.nodeType === 'section'
                                ? node.id
                                : node.parentId) && item.id !== moving
                        )
                        .sort((a, b) => a.orderKey - b.orderKey)
                      const placed = dropPlacement(place, node, siblings)
                      if (incoming) {
                        acceptDestination(placed.parentId, incoming)
                        return
                      }
                      if (!moving || moving === node.id) return
                      const movingNode = state.nodes.find((item) => item.id === moving)
                      if (!movingNode) return
                      void run(() =>
                        window.api.invoke(
                          'nav:moveNode',
                          moving,
                          placed.parentId,
                          placed.index,
                          movingNode.revision
                        )
                      )
                    }}
                  >
                    {node.nodeType === 'section' ? (
                      <button
                        type="button"
                        aria-label={expanded.has(node.id) ? 'Collapse section' : 'Expand section'}
                        onClick={() => toggleNode(node.id)}
                      >
                        {expanded.has(node.id) ? '▾' : '▸'}
                      </button>
                    ) : (
                      <span aria-hidden>{node.available ? '•' : '!'}</span>
                    )}
                    <button
                      type="button"
                      className="truncate text-left"
                      onClick={() => activate(node)}
                    >
                      {node.label}
                    </button>
                    {!node.available && node.destination && (
                      <span className="text-[10px] text-amber-800">Unavailable</span>
                    )}
                  </div>
                ))}
              </div>
              {flat.more && (
                <button
                  type="button"
                  className="px-1 text-left text-[10px] text-muted"
                  onClick={() => setLimit((value) => value + ROW_LIMIT)}
                >
                  Show more
                </button>
              )}
              {selected && (
                <NodeActions
                  state={state}
                  selected={selected}
                  onRetarget={() => setForm('retarget')}
                  retarget={form === 'retarget'}
                  boards={boards}
                  run={run}
                />
              )}
              <div className="mt-2">
                {state.anchors.map((anchor) => (
                  <button
                    key={anchor.id}
                    type="button"
                    className="block w-full truncate px-1 py-0.5 text-left text-xs"
                    onClick={() =>
                      void navigateTo({
                        kind: 'anchor',
                        anchorId: anchor.id,
                        boardId: anchor.boardId
                      })
                    }
                  >
                    {anchor.available ? anchor.name : `${anchor.name} (Unavailable)`}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button
            type="button"
            className="mt-1 flex w-full items-center justify-between rounded px-1 py-1 text-left text-xs"
            aria-expanded={pinsOpen}
            onClick={() => {
              const next = !pinsOpen
              setPinsOpen(next)
              writeFlag(PINS_KEY, next)
            }}
          >
            <span>Pins</span>
            <span>{pinsOpen ? '▾' : '▸'}</span>
          </button>
          {pinsOpen && (
            <Pins
              state={state}
              boardId={boardId}
              run={run}
              onGroup={() => setForm('group')}
              showGroup={form === 'group'}
              draft={draft}
              setDraft={setDraft}
            />
          )}
        </div>
      )}
    </section>
  )
}

function RenameControl({
  node,
  run
}: {
  node: TocNodeView
  run: (work: () => Promise<{ undo?: NavUndo } | void>) => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(node.label)
  if (!open) {
    return (
      <button
        type="button"
        className="text-[10px]"
        onClick={() => {
          setValue(node.label)
          setOpen(true)
        }}
      >
        Rename
      </button>
    )
  }
  return (
    <form
      className="flex gap-1"
      onSubmit={(event) => {
        event.preventDefault()
        void run(() => window.api.invoke('nav:setLabel', node.id, node.revision, value))
        setOpen(false)
      }}
    >
      <input
        aria-label="Custom label"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className="w-24 rounded border border-line bg-canvas px-1 py-0.5 text-xs"
      />
      <button type="submit" className="text-[10px]">
        Save label
      </button>
    </form>
  )
}

function NodeActions({
  state,
  selected,
  onRetarget,
  retarget,
  boards,
  run
}: {
  state: NavState
  selected: string
  onRetarget: () => void
  retarget: boolean
  boards: { id: string; title: string }[]
  run: (work: () => Promise<{ undo?: NavUndo } | void>) => Promise<void>
}) {
  const node = state.nodes.find((item) => item.id === selected)
  if (!node) return null
  const children = state.nodes.some((item) => item.parentId === node.id)
  return (
    <div className="flex flex-wrap gap-1 px-1">
      <button type="button" className="text-[10px]" onClick={() => moveBy(state, node, -1, run)}>
        Move up
      </button>
      <button type="button" className="text-[10px]" onClick={() => moveBy(state, node, 1, run)}>
        Move down
      </button>
      {node.destination && (
        <button type="button" className="text-[10px]" onClick={onRetarget}>
          Retarget
        </button>
      )}
      {node.destination && <RenameControl node={node} run={run} />}
      {node.destination && !node.available && (
        <button
          type="button"
          className="text-[10px]"
          onClick={() =>
            void run(async () => {
              await window.api.invoke('nav:restoreTarget', node.destination as Destination)
            })
          }
        >
          Restore
        </button>
      )}
      {node.labelMode === 'custom' && node.destination && (
        <button
          type="button"
          className="text-[10px]"
          onClick={() =>
            void run(() => window.api.invoke('nav:useSourceLabel', node.id, node.revision))
          }
        >
          Use source label
        </button>
      )}
      {node.nodeType === 'section' && children ? (
        <>
          <button
            type="button"
            className="text-[10px]"
            onClick={() =>
              void run(() => window.api.invoke('nav:trashNode', node.id, node.revision, 'reparent'))
            }
          >
            Reparent children
          </button>
          <button
            type="button"
            className="text-[10px]"
            onClick={() =>
              void run(() => window.api.invoke('nav:trashNode', node.id, node.revision, 'subtree'))
            }
          >
            Delete subsection
          </button>
        </>
      ) : (
        <button
          type="button"
          className="text-[10px]"
          onClick={() =>
            void run(() => window.api.invoke('nav:trashNode', node.id, node.revision, 'reparent'))
          }
        >
          Remove
        </button>
      )}
      {retarget && node.destination && (
        <select
          aria-label="Retarget board"
          defaultValue=""
          className="w-full rounded border border-line bg-canvas px-1 py-0.5 text-xs"
          onChange={(event) => {
            if (!event.target.value) return
            void run(() =>
              window.api.invoke('nav:setDestination', node.id, node.revision, {
                kind: 'board',
                boardId: event.target.value
              })
            )
          }}
        >
          <option value="">Choose a board</option>
          {boards.map((board) => (
            <option key={board.id} value={board.id}>
              {board.title}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}

function moveBy(
  state: NavState,
  node: TocNodeView,
  direction: -1 | 1,
  run: (work: () => Promise<{ undo?: NavUndo } | void>) => Promise<void>
) {
  const siblings = state.nodes
    .filter((item) => item.parentId === node.parentId)
    .sort((a, b) => a.orderKey - b.orderKey)
  const index = siblings.findIndex((item) => item.id === node.id)
  const next = index + direction
  if (next < 0 || next >= siblings.length) return
  void run(() => window.api.invoke('nav:moveNode', node.id, node.parentId, next, node.revision))
}

function Pins({
  state,
  boardId,
  run,
  onGroup,
  showGroup,
  draft,
  setDraft
}: {
  state: NavState
  boardId: string | null
  run: (work: () => Promise<{ undo?: NavUndo } | void>) => Promise<void>
  onGroup: () => void
  showGroup: boolean
  draft: string
  setDraft: (value: string) => void
}) {
  return (
    <div className="px-1">
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          className="rounded border border-line px-1 py-0.5 text-[10px]"
          disabled={!boardId}
          onClick={() =>
            boardId &&
            void run(() =>
              window.api.invoke('nav:addPin', { destination: { kind: 'board', boardId } })
            )
          }
        >
          Pin this board
        </button>
        <button
          type="button"
          className="rounded border border-line px-1 py-0.5 text-[10px]"
          onClick={onGroup}
        >
          New pin group
        </button>
      </div>
      {showGroup && (
        <form
          className="mt-1 flex gap-1"
          onSubmit={(event) => {
            event.preventDefault()
            void run(async () => {
              await window.api.invoke('nav:createGroup', draft)
            })
            setDraft('')
          }}
        >
          <input
            aria-label="Pin group name"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            className="w-full rounded border border-line bg-canvas px-1 py-0.5 text-xs"
          />
          <button type="submit" className="text-xs">
            Add
          </button>
        </form>
      )}
      <ul aria-label="Pins" className="mt-1 max-h-40 overflow-auto">
        {state.groups.map((group) => (
          <li key={group.id} className="text-[10px] text-muted">
            {group.name}
            <button
              type="button"
              className="ml-1"
              onClick={() =>
                void run(async () => {
                  await window.api.invoke('nav:trashGroup', group.id, 'ungroup')
                })
              }
            >
              Ungroup
            </button>
          </li>
        ))}
        {state.pins.map((pin) => (
          <li key={pin.id} className="flex items-center gap-1 py-0.5 text-xs">
            <button
              type="button"
              className="truncate text-left"
              onClick={() => void navigateTo(pin.destination)}
            >
              {pin.label}
            </button>
            {!pin.available && <span className="text-[10px] text-amber-800">Unavailable</span>}
            {pin.preview !== 'none' && (
              <button
                type="button"
                className="text-[10px]"
                onClick={() => void previewDestination(pin.destination)}
              >
                Preview
              </button>
            )}
            <button
              type="button"
              aria-label={`Unpin ${pin.label}`}
              className="text-[10px]"
              onClick={() =>
                void run(() => window.api.invoke('nav:trashPin', pin.id, pin.revision))
              }
            >
              Unpin
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
