import { randomUUID } from 'node:crypto'
import { and, asc, eq, isNull } from 'drizzle-orm'
import { parseDestination, type Destination } from '@shared/destinations'
import { headingLabel, noteHasHeading } from '@shared/notes'
import {
  NAV_CONFLICT,
  NAV_DEPTH_LIMIT,
  NAV_NODE_LIMIT,
  anchorShapeError,
  cleanNavName,
  descendantNodeIds,
  displayLabel,
  followPoint,
  followRegion,
  nodeDepth,
  orderKeyAt,
  parentWouldCycle,
  previewKind,
  renumberOrder,
  type AnchorMode,
  type AnchorView,
  type CameraMode,
  type LabelMode,
  type NavState,
  type NavUndo,
  type NavUndoAnchor,
  type NavUndoNode,
  type NavUndoPin,
  type PinGroupView,
  type PinView,
  type PreparedTarget,
  type TocNodeType,
  type TocNodeView
} from '@shared/navigation'
import type { ProjectDb } from '../db/client'
import {
  assets,
  boardObjects,
  boards,
  collectionPages,
  collections,
  masterToc,
  annotations,
  navAnchors,
  navPins,
  pinGroups,
  stackSlides,
  tocNodes
} from '../db/schema'
import type { BoardRepository } from './boards'
import type { CollectionRepository } from './collections'
import type { ObjectRepository } from './objects'

type NodeRow = typeof tocNodes.$inferSelect
type AnchorRow = typeof navAnchors.$inferSelect
type PinRow = typeof navPins.$inferSelect

/**
 * The project's one contents list, named anchors, and pins.
 * Creating a board, note, or page never inserts a contents row.
 */
export class NavigationRepository {
  constructor(
    private readonly db: ProjectDb,
    private readonly boards: BoardRepository,
    private readonly objects: ObjectRepository,
    private readonly collections: CollectionRepository
  ) {}

  /** The single contents list. A second insert is rejected by the database. */
  ensure(): { id: string; title: string; revision: number } {
    const existing = this.db.select().from(masterToc).get()
    if (existing) return { id: existing.id, title: existing.title, revision: existing.revision }
    const now = new Date()
    const id = randomUUID()
    try {
      this.db
        .insert(masterToc)
        .values({
          id,
          singleton: 1,
          title: 'Master Contents',
          revision: 0,
          createdAt: now,
          updatedAt: now
        })
        .run()
    } catch {
      const again = this.db.select().from(masterToc).get()
      if (!again) throw new Error('The master contents list could not be created.')
      return { id: again.id, title: again.title, revision: again.revision }
    }
    return { id, title: 'Master Contents', revision: 0 }
  }

  state(): NavState {
    const toc = this.ensure()
    const nodes = this.liveNodes().map((row) => this.nodeView(row))
    const anchors = this.db
      .select()
      .from(navAnchors)
      .where(isNull(navAnchors.deletedAt))
      .orderBy(asc(navAnchors.name))
      .all()
      .map((row) => this.anchorView(row))
    const groups = this.db
      .select()
      .from(pinGroups)
      .where(isNull(pinGroups.deletedAt))
      .orderBy(asc(pinGroups.orderKey))
      .all()
      .map((row): PinGroupView => ({
        id: row.id,
        name: row.name,
        orderKey: row.orderKey,
        revision: row.revision
      }))
    const pins = this.livePins().map((row) => this.pinView(row))
    return { toc, nodes, anchors, groups, pins }
  }

  renameToc(title: string, revision: number): { revision: number; undoTitle: string } {
    const name = cleanNavName(title)
    if (!name) throw new Error('The contents list needs a name.')
    const toc = this.ensure()
    if (toc.revision !== revision) throw new Error(NAV_CONFLICT)
    this.db
      .update(masterToc)
      .set({ title: name, revision: revision + 1, updatedAt: new Date() })
      .where(and(eq(masterToc.id, toc.id), eq(masterToc.revision, revision)))
      .run()
    if (this.ensure().revision !== revision + 1) throw new Error(NAV_CONFLICT)
    return { revision: revision + 1, undoTitle: toc.title }
  }

  addSection(
    parentId: string | null,
    label: string
  ): { id: string; revision: number; undo: NavUndo } {
    const name = cleanNavName(label)
    if (!name) throw new Error('A section needs a name.')
    return this.insertNode({
      parentId,
      nodeType: 'section',
      destination: null,
      labelMode: 'custom',
      customLabel: name,
      lastKnownLabel: name
    })
  }

  addEntry(input: {
    parentId: string | null
    destination: unknown
    labelMode?: LabelMode
    customLabel?: string | null
  }): { id: string; revision: number; undo: NavUndo } {
    const destination = parseDestination(input.destination)
    if (!destination) throw new Error('That destination cannot be stored.')
    const custom = input.labelMode === 'custom'
    const name = custom ? cleanNavName(input.customLabel ?? '') : null
    if (custom && !name) throw new Error('A custom label needs text.')
    const known = this.sourceTitle(destination) ?? destination.title ?? null
    return this.insertNode({
      parentId: input.parentId,
      nodeType: 'entry',
      destination,
      labelMode: custom ? 'custom' : 'inherited',
      customLabel: name,
      lastKnownLabel: known
    })
  }

  setLabel(id: string, revision: number, label: string): { revision: number; undo: NavUndo } {
    const name = cleanNavName(label)
    if (!name) throw new Error('A label needs text.')
    const row = this.requireNode(id)
    this.expectRevision(row.revision, revision)
    const undo = this.nodeUndo(row, revision + 1)
    this.db
      .update(tocNodes)
      .set({
        labelMode: 'custom',
        customLabel: name,
        revision: revision + 1,
        updatedAt: new Date()
      })
      .where(and(eq(tocNodes.id, id), eq(tocNodes.revision, revision)))
      .run()
    this.written(id, revision + 1)
    return { revision: revision + 1, undo }
  }

  useSourceLabel(id: string, revision: number): { revision: number; undo: NavUndo } {
    const row = this.requireNode(id)
    this.expectRevision(row.revision, revision)
    const destination = this.readDestination(row.destination)
    const known = destination
      ? (this.sourceTitle(destination) ?? row.lastKnownLabel)
      : row.lastKnownLabel
    const undo = this.nodeUndo(row, revision + 1)
    this.db
      .update(tocNodes)
      .set({
        labelMode: 'inherited',
        customLabel: null,
        lastKnownLabel: known,
        revision: revision + 1,
        updatedAt: new Date()
      })
      .where(and(eq(tocNodes.id, id), eq(tocNodes.revision, revision)))
      .run()
    this.written(id, revision + 1)
    return { revision: revision + 1, undo }
  }

  setDestination(
    id: string,
    revision: number,
    destination: unknown
  ): { revision: number; undo: NavUndo } {
    const parsed = parseDestination(destination)
    if (!parsed) throw new Error('That destination cannot be stored.')
    const row = this.requireNode(id)
    if (row.nodeType !== 'entry') throw new Error('A section is not a link.')
    this.expectRevision(row.revision, revision)
    const undo = this.nodeUndo(row, revision + 1)
    this.db
      .update(tocNodes)
      .set({
        destination: parsed as unknown as Record<string, unknown>,
        lastKnownLabel: this.sourceTitle(parsed) ?? parsed.title ?? row.lastKnownLabel,
        revision: revision + 1,
        updatedAt: new Date()
      })
      .where(and(eq(tocNodes.id, id), eq(tocNodes.revision, revision)))
      .run()
    this.written(id, revision + 1)
    return { revision: revision + 1, undo }
  }

  moveNode(
    id: string,
    parentId: string | null,
    index: number,
    revision: number
  ): { revision: number; undo: NavUndo } {
    const row = this.requireNode(id)
    this.expectRevision(row.revision, revision)
    const live = this.liveNodes()
    const refs = live.map((node) => ({
      id: node.id,
      parentId: node.parentId,
      nodeType: node.nodeType as TocNodeType
    }))
    if (parentId) {
      const parent = live.find((node) => node.id === parentId)
      if (!parent || parent.nodeType !== 'section')
        throw new Error('That section is not available.')
    }
    if (parentWouldCycle(refs, id, parentId))
      throw new Error('A section cannot be moved inside itself.')
    if (nodeDepth(refs, parentId) >= NAV_DEPTH_LIMIT)
      throw new Error('That section is nested too deeply.')
    const siblings = live.filter((node) => node.parentId === parentId && node.id !== id)
    const placed = orderKeyAt(
      siblings.map((node) => node.orderKey),
      index
    )
    const undo = this.nodeUndo(row, revision + 1)
    const now = new Date()
    this.db.transaction((tx) => {
      let orderKey = placed.key
      if (placed.renumber) {
        const ordered = renumberOrder(
          siblings.map((node) => node.id),
          id,
          index
        )
        for (const item of ordered) {
          if (item.id === id) orderKey = item.orderKey
          else
            tx.update(tocNodes)
              .set({ orderKey: item.orderKey, updatedAt: now })
              .where(eq(tocNodes.id, item.id))
              .run()
        }
      }
      const result = tx
        .update(tocNodes)
        .set({ parentId, orderKey, revision: revision + 1, updatedAt: now })
        .where(and(eq(tocNodes.id, id), eq(tocNodes.revision, revision)))
        .run()
      if (result.changes !== 1) throw new Error(NAV_CONFLICT)
    })
    this.written(id, revision + 1)
    return { revision: revision + 1, undo }
  }

  trashNode(
    id: string,
    revision: number,
    mode: 'reparent' | 'subtree'
  ): { revision: number; undo: NavUndo } {
    const row = this.requireNode(id)
    this.expectRevision(row.revision, revision)
    const live = this.liveNodes()
    const refs = live.map((node) => ({
      id: node.id,
      parentId: node.parentId,
      nodeType: node.nodeType as TocNodeType
    }))
    const children = live.filter((node) => node.parentId === id)
    if (
      row.nodeType === 'section' &&
      children.length > 0 &&
      mode !== 'reparent' &&
      mode !== 'subtree'
    ) {
      throw new Error('Choose whether to keep the entries inside this section.')
    }
    const undo = this.nodeUndo(row, revision + 1)
    const now = new Date()
    const childIds = mode === 'subtree' ? descendantNodeIds(refs, id) : []
    this.db.transaction((tx) => {
      if (mode === 'reparent') {
        for (const child of children) {
          tx.update(tocNodes)
            .set({ parentId: row.parentId, updatedAt: now })
            .where(eq(tocNodes.id, child.id))
            .run()
        }
      }
      if (mode === 'subtree') {
        for (const childId of childIds) {
          tx.update(tocNodes)
            .set({ deletedAt: now, updatedAt: now })
            .where(eq(tocNodes.id, childId))
            .run()
        }
      }
      const result = tx
        .update(tocNodes)
        .set({ deletedAt: now, revision: revision + 1, updatedAt: now })
        .where(
          and(eq(tocNodes.id, id), eq(tocNodes.revision, revision), isNull(tocNodes.deletedAt))
        )
        .run()
      if (result.changes !== 1) throw new Error(NAV_CONFLICT)
    })
    return { revision: revision + 1, undo }
  }

  restoreNode(id: string): void {
    const row = this.db.select().from(tocNodes).where(eq(tocNodes.id, id)).get()
    if (!row) throw new Error('That entry is gone.')
    if (!row.deletedAt) return
    if (row.parentId) {
      const parent = this.liveNodes().find((node) => node.id === row.parentId)
      if (!parent) throw new Error('Restore the section it was inside first.')
    }
    const deletedAt = row.deletedAt
    this.db.transaction((tx) => {
      tx.update(tocNodes)
        .set({ deletedAt: null, updatedAt: new Date() })
        .where(eq(tocNodes.id, id))
        .run()
      tx.update(tocNodes)
        .set({ deletedAt: null, updatedAt: new Date() })
        .where(and(eq(tocNodes.deletedAt, deletedAt), eq(tocNodes.tocId, row.tocId)))
        .run()
    })
  }

  undo(action: NavUndo): void {
    if (action.kind === 'node') this.undoNode(action)
    else if (action.kind === 'anchor') this.undoAnchor(action)
    else this.undoPin(action)
  }

  createAnchor(input: {
    boardId: string
    name: string
    mode: AnchorMode
    x?: number | null
    y?: number | null
    width?: number | null
    height?: number | null
    objectId?: string | null
    localX?: number | null
    localY?: number | null
    localW?: number | null
    localH?: number | null
    cameraMode?: CameraMode
    savedZoom?: number | null
  }): { id: string; revision: number } {
    const name = cleanNavName(input.name)
    if (!name) throw new Error('An anchor needs a name.')
    const error = anchorShapeError(input)
    if (error) throw new Error(error)
    this.boards.require(input.boardId)
    if (input.mode === 'follow_object') {
      const object = this.liveObject(input.objectId ?? '')
      if (!object || object.boardId !== input.boardId)
        throw new Error('That object is not on this board.')
    }
    const id = randomUUID()
    const now = new Date()
    this.db
      .insert(navAnchors)
      .values({
        id,
        boardId: input.boardId,
        name,
        mode: input.mode,
        x: input.x ?? null,
        y: input.y ?? null,
        width: input.width ?? null,
        height: input.height ?? null,
        objectId: input.objectId ?? null,
        localX: input.localX ?? null,
        localY: input.localY ?? null,
        localW: input.localW ?? null,
        localH: input.localH ?? null,
        cameraMode: input.cameraMode ?? 'keep_zoom',
        savedZoom: input.savedZoom ?? null,
        revision: 0,
        createdAt: now,
        updatedAt: now
      })
      .run()
    return { id, revision: 0 }
  }

  updateAnchor(
    id: string,
    revision: number,
    patch: {
      name?: string
      x?: number | null
      y?: number | null
      width?: number | null
      height?: number | null
      localX?: number | null
      localY?: number | null
      localW?: number | null
      localH?: number | null
      cameraMode?: CameraMode
      savedZoom?: number | null
    }
  ): { revision: number; undo: NavUndo } {
    const row = this.requireAnchor(id)
    this.expectRevision(row.revision, revision)
    const next = {
      mode: row.mode,
      x: patch.x === undefined ? row.x : patch.x,
      y: patch.y === undefined ? row.y : patch.y,
      width: patch.width === undefined ? row.width : patch.width,
      height: patch.height === undefined ? row.height : patch.height,
      objectId: row.objectId,
      localX: patch.localX === undefined ? row.localX : patch.localX,
      localY: patch.localY === undefined ? row.localY : patch.localY,
      localW: patch.localW === undefined ? row.localW : patch.localW,
      localH: patch.localH === undefined ? row.localH : patch.localH,
      cameraMode: patch.cameraMode ?? row.cameraMode,
      savedZoom: patch.savedZoom === undefined ? row.savedZoom : patch.savedZoom
    }
    const error = anchorShapeError(next)
    if (error) throw new Error(error)
    const name = patch.name == null ? row.name : cleanNavName(patch.name)
    if (!name) throw new Error('An anchor needs a name.')
    const undo = this.anchorUndo(row, revision + 1)
    const result = this.db
      .update(navAnchors)
      .set({
        name,
        x: next.x,
        y: next.y,
        width: next.width,
        height: next.height,
        localX: next.localX,
        localY: next.localY,
        localW: next.localW,
        localH: next.localH,
        cameraMode: next.cameraMode,
        savedZoom: next.savedZoom,
        revision: revision + 1,
        updatedAt: new Date()
      })
      .where(and(eq(navAnchors.id, id), eq(navAnchors.revision, revision)))
      .run()
    if (result.changes !== 1) throw new Error(NAV_CONFLICT)
    return { revision: revision + 1, undo }
  }

  trashAnchor(id: string, revision: number): { revision: number; undo: NavUndo } {
    const row = this.requireAnchor(id)
    this.expectRevision(row.revision, revision)
    const undo = this.anchorUndo(row, revision + 1)
    const result = this.db
      .update(navAnchors)
      .set({ deletedAt: new Date(), revision: revision + 1, updatedAt: new Date() })
      .where(
        and(eq(navAnchors.id, id), eq(navAnchors.revision, revision), isNull(navAnchors.deletedAt))
      )
      .run()
    if (result.changes !== 1) throw new Error(NAV_CONFLICT)
    return { revision: revision + 1, undo }
  }

  restoreAnchor(id: string): void {
    const row = this.db.select().from(navAnchors).where(eq(navAnchors.id, id)).get()
    if (!row) throw new Error('That anchor is gone.')
    if (!row.deletedAt) return
    this.db
      .update(navAnchors)
      .set({ deletedAt: null, updatedAt: new Date() })
      .where(eq(navAnchors.id, id))
      .run()
  }

  createGroup(name: string): { id: string } {
    const title = cleanNavName(name)
    if (!title) throw new Error('A group needs a name.')
    const keys = this.db
      .select({ orderKey: pinGroups.orderKey })
      .from(pinGroups)
      .where(isNull(pinGroups.deletedAt))
      .all()
    const id = randomUUID()
    const now = new Date()
    this.db
      .insert(pinGroups)
      .values({
        id,
        name: title,
        orderKey: orderKeyAt(
          keys.map((row) => row.orderKey),
          keys.length
        ).key,
        revision: 0,
        createdAt: now,
        updatedAt: now
      })
      .run()
    return { id }
  }

  renameGroup(id: string, name: string, revision: number): { revision: number } {
    const title = cleanNavName(name)
    if (!title) throw new Error('A group needs a name.')
    const row = this.db.select().from(pinGroups).where(eq(pinGroups.id, id)).get()
    if (!row || row.deletedAt) throw new Error('That group is gone.')
    this.expectRevision(row.revision, revision)
    const result = this.db
      .update(pinGroups)
      .set({ name: title, revision: revision + 1, updatedAt: new Date() })
      .where(and(eq(pinGroups.id, id), eq(pinGroups.revision, revision)))
      .run()
    if (result.changes !== 1) throw new Error(NAV_CONFLICT)
    return { revision: revision + 1 }
  }

  trashGroup(id: string, mode: 'ungroup' | 'remove'): void {
    const row = this.db.select().from(pinGroups).where(eq(pinGroups.id, id)).get()
    if (!row || row.deletedAt) throw new Error('That group is gone.')
    const now = new Date()
    this.db.transaction((tx) => {
      const pins = tx
        .select()
        .from(navPins)
        .where(and(eq(navPins.groupId, id), isNull(navPins.deletedAt)))
        .all()
      for (const pin of pins) {
        tx.update(navPins)
          .set(
            mode === 'ungroup'
              ? { groupId: null, updatedAt: now }
              : { deletedAt: now, updatedAt: now }
          )
          .where(eq(navPins.id, pin.id))
          .run()
      }
      tx.update(pinGroups).set({ deletedAt: now, updatedAt: now }).where(eq(pinGroups.id, id)).run()
    })
  }

  addPin(input: {
    destination: unknown
    groupId?: string | null
    labelMode?: LabelMode
    customLabel?: string | null
    force?: boolean
  }): { id: string; revision: number; duplicate: boolean; undo: NavUndo } {
    const destination = parseDestination(input.destination)
    if (!destination) throw new Error('That destination cannot be stored.')
    if (input.groupId) {
      const group = this.db.select().from(pinGroups).where(eq(pinGroups.id, input.groupId)).get()
      if (!group || group.deletedAt) throw new Error('That group is gone.')
    }
    const duplicate = this.livePins().some((pin) =>
      sameDestination(this.readDestination(pin.destination), destination)
    )
    if (duplicate && !input.force) throw new Error('That destination is already pinned.')
    const custom = input.labelMode === 'custom'
    const name = custom ? cleanNavName(input.customLabel ?? '') : null
    if (custom && !name) throw new Error('A custom label needs text.')
    const siblings = this.livePins().filter((pin) => pin.groupId === (input.groupId ?? null))
    const id = randomUUID()
    const now = new Date()
    this.db
      .insert(navPins)
      .values({
        id,
        groupId: input.groupId ?? null,
        destination: destination as unknown as Record<string, unknown>,
        labelMode: custom ? 'custom' : 'inherited',
        customLabel: name,
        lastKnownLabel: this.sourceTitle(destination) ?? destination.title ?? null,
        orderKey: orderKeyAt(
          siblings.map((pin) => pin.orderKey),
          siblings.length
        ).key,
        revision: 0,
        createdAt: now,
        updatedAt: now
      })
      .run()
    const undo: NavUndo = {
      kind: 'pin',
      id,
      expectedRevision: 0,
      groupId: input.groupId ?? null,
      orderKey: 0,
      deleted: true,
      labelMode: custom ? 'custom' : 'inherited',
      customLabel: name
    }
    return { id, revision: 0, duplicate, undo }
  }

  movePin(
    id: string,
    groupId: string | null,
    index: number,
    revision: number
  ): { revision: number; undo: NavUndo } {
    const row = this.requirePin(id)
    this.expectRevision(row.revision, revision)
    if (groupId) {
      const group = this.db.select().from(pinGroups).where(eq(pinGroups.id, groupId)).get()
      if (!group || group.deletedAt) throw new Error('That group is gone.')
    }
    const siblings = this.livePins().filter((pin) => pin.groupId === groupId && pin.id !== id)
    const placed = orderKeyAt(
      siblings.map((pin) => pin.orderKey),
      index
    )
    const undo = this.pinUndo(row, revision + 1)
    const result = this.db
      .update(navPins)
      .set({ groupId, orderKey: placed.key, revision: revision + 1, updatedAt: new Date() })
      .where(and(eq(navPins.id, id), eq(navPins.revision, revision)))
      .run()
    if (result.changes !== 1) throw new Error(NAV_CONFLICT)
    return { revision: revision + 1, undo }
  }

  setPinLabel(id: string, revision: number, label: string): { revision: number; undo: NavUndo } {
    const name = cleanNavName(label)
    if (!name) throw new Error('A label needs text.')
    const row = this.requirePin(id)
    this.expectRevision(row.revision, revision)
    const undo = this.pinUndo(row, revision + 1)
    const result = this.db
      .update(navPins)
      .set({
        labelMode: 'custom',
        customLabel: name,
        revision: revision + 1,
        updatedAt: new Date()
      })
      .where(and(eq(navPins.id, id), eq(navPins.revision, revision)))
      .run()
    if (result.changes !== 1) throw new Error(NAV_CONFLICT)
    return { revision: revision + 1, undo }
  }

  trashPin(id: string, revision: number): { revision: number; undo: NavUndo } {
    const row = this.requirePin(id)
    this.expectRevision(row.revision, revision)
    const undo = this.pinUndo(row, revision + 1)
    const result = this.db
      .update(navPins)
      .set({ deletedAt: new Date(), revision: revision + 1, updatedAt: new Date() })
      .where(and(eq(navPins.id, id), eq(navPins.revision, revision)))
      .run()
    if (result.changes !== 1) throw new Error(NAV_CONFLICT)
    return { revision: revision + 1, undo }
  }

  /** Opens a destination in the caller's terms. A moved page follows its current collection. */
  prepare(value: unknown): PreparedTarget {
    const destination = parseDestination(value)
    if (!destination)
      return { ok: false, reason: 'That destination cannot be opened.', preview: 'none' }
    if (destination.kind === 'page') {
      const page = this.db
        .select()
        .from(collectionPages)
        .where(eq(collectionPages.id, destination.pageId))
        .get()
      if (!page || page.deletedAt)
        return { ok: false, reason: 'That page is unavailable.', preview: 'none' }
      const collection = this.db
        .select()
        .from(collections)
        .where(eq(collections.id, page.collectionId))
        .get()
      if (!collection || collection.deletedAt)
        return { ok: false, reason: 'That collection is unavailable.', preview: 'none' }
      return {
        ok: true,
        destination: { ...destination, collectionId: page.collectionId },
        preview: 'none'
      }
    }
    if (destination.kind === 'anchor') {
      const resolved = this.resolveAnchor(destination.anchorId)
      if (!resolved.ok) return { ok: false, reason: resolved.reason, preview: 'none' }
      return {
        ok: true,
        destination: { kind: 'board', boardId: resolved.boardId },
        camera: { mode: resolved.cameraMode, zoom: resolved.savedZoom, rect: resolved.rect },
        preview: 'none'
      }
    }
    if (destination.kind === 'toc') {
      const toc = this.ensure()
      if (destination.tocId !== toc.id)
        return {
          ok: false,
          reason: 'That contents list belongs to another project.',
          preview: 'none'
        }
      return { ok: true, destination, preview: 'none' }
    }
    if (!this.destinationAvailable(destination))
      return { ok: false, reason: 'That destination is unavailable.', preview: 'none' }
    return {
      ok: true,
      destination,
      preview: previewKind(destination, this.objectType(destination))
    }
  }

  restoreTarget(value: unknown): void {
    const destination = parseDestination(value)
    if (!destination) throw new Error('That destination cannot be restored.')
    if (destination.kind === 'board') this.boards.restore(destination.boardId)
    else if (
      destination.kind === 'object' ||
      destination.kind === 'pdf' ||
      destination.kind === 'stack' ||
      destination.kind === 'slide'
    )
      this.objects.restore([destination.objectId])
    else if (destination.kind === 'collection') this.collections.restore(destination.collectionId)
    else if (destination.kind === 'page') this.collections.restorePages([destination.pageId])
    else if (destination.kind === 'anchor') this.restoreAnchor(destination.anchorId)
    else throw new Error('That destination cannot be restored from here.')
  }

  placeCard(
    boardId: string,
    at: { x: number; y: number },
    view: 'compact' | 'expanded'
  ): { id: string } {
    this.boards.require(boardId)
    const toc = this.ensure()
    const id = randomUUID()
    const now = new Date()
    this.db
      .insert(boardObjects)
      .values({
        id,
        boardId,
        type: 'toc',
        x: at.x,
        y: at.y,
        width: view === 'expanded' ? 280 : 220,
        height: view === 'expanded' ? 220 : 96,
        zIndex: this.boards.topZ(boardId) + 1,
        data: { masterTocId: toc.id, view },
        createdAt: now,
        updatedAt: now
      })
      .run()
    return { id }
  }

  find(text: string): {
    kind: 'toc' | 'section' | 'entry' | 'anchor' | 'pin'
    id: string
    label: string
    destination: Destination | null
  }[] {
    const query = text.trim().toLowerCase()
    if (query.length < 1) return []
    const state = this.state()
    const hits: {
      kind: 'toc' | 'section' | 'entry' | 'anchor' | 'pin'
      id: string
      label: string
      destination: Destination | null
    }[] = []
    if (state.toc.title.toLowerCase().includes(query))
      hits.push({
        kind: 'toc',
        id: state.toc.id,
        label: state.toc.title,
        destination: { kind: 'toc', tocId: state.toc.id }
      })
    for (const node of state.nodes) {
      if (node.label.toLowerCase().includes(query))
        hits.push({
          kind: node.nodeType,
          id: node.id,
          label: node.label,
          destination: node.destination
        })
    }
    for (const anchor of state.anchors) {
      if (anchor.name.toLowerCase().includes(query))
        hits.push({
          kind: 'anchor',
          id: anchor.id,
          label: anchor.name,
          destination: { kind: 'anchor', anchorId: anchor.id, boardId: anchor.boardId }
        })
    }
    for (const pin of state.pins) {
      if (pin.label.toLowerCase().includes(query))
        hits.push({ kind: 'pin', id: pin.id, label: pin.label, destination: pin.destination })
    }
    return hits.slice(0, 30)
  }

  /** Resolves an anchor from current geometry. A missing followed object is unavailable, not a stale point. */
  resolveAnchor(id: string):
    | {
        ok: true
        boardId: string
        rect: { x: number; y: number; width: number; height: number }
        cameraMode: CameraMode
        savedZoom: number | null
      }
    | { ok: false; reason: string } {
    const row = this.db.select().from(navAnchors).where(eq(navAnchors.id, id)).get()
    if (!row || row.deletedAt) return { ok: false, reason: 'That anchor is unavailable.' }
    const board = this.db.select().from(boards).where(eq(boards.id, row.boardId)).get()
    if (!board || board.deletedAt) return { ok: false, reason: 'That board is unavailable.' }
    if (row.mode === 'fixed_point') {
      if (row.x == null || row.y == null)
        return { ok: false, reason: 'That anchor is unavailable.' }
      return {
        ok: true,
        boardId: row.boardId,
        rect: { x: row.x, y: row.y, width: 1, height: 1 },
        cameraMode: row.cameraMode as CameraMode,
        savedZoom: row.savedZoom
      }
    }
    if (row.mode === 'fixed_region') {
      if (
        row.x == null ||
        row.y == null ||
        row.width == null ||
        row.height == null ||
        row.width <= 0 ||
        row.height <= 0
      )
        return { ok: false, reason: 'That anchor is unavailable.' }
      return {
        ok: true,
        boardId: row.boardId,
        rect: { x: row.x, y: row.y, width: row.width, height: row.height },
        cameraMode: row.cameraMode as CameraMode,
        savedZoom: row.savedZoom
      }
    }
    const object = row.objectId ? this.liveObject(row.objectId) : null
    if (!object) return { ok: false, reason: 'The followed object is unavailable.' }
    const local = {
      x: row.localX ?? 0,
      y: row.localY ?? 0,
      w: row.localW ?? 0,
      h: row.localH ?? 0
    }
    const point = local.w <= 0 || local.h <= 0 ? followPoint(object, local) : null
    const rect = point
      ? { x: point.x, y: point.y, width: 1, height: 1 }
      : followRegion(object, local)
    return {
      ok: true,
      boardId: row.boardId,
      rect,
      cameraMode: row.cameraMode as CameraMode,
      savedZoom: row.savedZoom
    }
  }

  private insertNode(input: {
    parentId: string | null
    nodeType: TocNodeType
    destination: Destination | null
    labelMode: LabelMode
    customLabel: string | null
    lastKnownLabel: string | null
  }): { id: string; revision: number; undo: NavUndo } {
    const toc = this.ensure()
    const live = this.liveNodes()
    if (live.length >= NAV_NODE_LIMIT) throw new Error('The contents list is full.')
    const refs = live.map((node) => ({
      id: node.id,
      parentId: node.parentId,
      nodeType: node.nodeType as TocNodeType
    }))
    if (input.parentId) {
      const parent = live.find((node) => node.id === input.parentId)
      if (!parent || parent.nodeType !== 'section')
        throw new Error('That section is not available.')
    }
    if (nodeDepth(refs, input.parentId) >= NAV_DEPTH_LIMIT)
      throw new Error('That section is nested too deeply.')
    const siblings = live.filter((node) => node.parentId === input.parentId)
    const id = randomUUID()
    const now = new Date()
    this.db
      .insert(tocNodes)
      .values({
        id,
        tocId: toc.id,
        parentId: input.parentId,
        nodeType: input.nodeType,
        destination: input.destination as unknown as Record<string, unknown> | null,
        labelMode: input.labelMode,
        customLabel: input.customLabel,
        lastKnownLabel: input.lastKnownLabel,
        orderKey: orderKeyAt(
          siblings.map((node) => node.orderKey),
          siblings.length
        ).key,
        revision: 0,
        createdAt: now,
        updatedAt: now
      })
      .run()
    const undo: NavUndo = {
      kind: 'node',
      id,
      expectedRevision: 0,
      parentId: input.parentId,
      orderKey: 0,
      deleted: true,
      nodeType: input.nodeType,
      labelMode: input.labelMode,
      customLabel: input.customLabel,
      lastKnownLabel: input.lastKnownLabel,
      destination: input.destination
    }
    return { id, revision: 0, undo }
  }

  private undoNode(action: NavUndoNode): void {
    const row = this.db.select().from(tocNodes).where(eq(tocNodes.id, action.id)).get()
    if (!row) throw new Error('That entry is gone.')
    this.expectRevision(row.revision, action.expectedRevision)
    const result = this.db
      .update(tocNodes)
      .set({
        parentId: action.parentId,
        orderKey: action.orderKey,
        deletedAt: action.deleted ? new Date() : null,
        nodeType: action.nodeType,
        labelMode: action.labelMode,
        customLabel: action.customLabel,
        lastKnownLabel: action.lastKnownLabel,
        destination: action.destination as unknown as Record<string, unknown> | null,
        revision: action.expectedRevision + 1,
        updatedAt: new Date()
      })
      .where(and(eq(tocNodes.id, action.id), eq(tocNodes.revision, action.expectedRevision)))
      .run()
    if (result.changes !== 1) throw new Error(NAV_CONFLICT)
  }

  private undoAnchor(action: NavUndoAnchor): void {
    const row = this.db.select().from(navAnchors).where(eq(navAnchors.id, action.id)).get()
    if (!row) throw new Error('That anchor is gone.')
    this.expectRevision(row.revision, action.expectedRevision)
    const result = this.db
      .update(navAnchors)
      .set({
        name: action.name,
        x: action.x,
        y: action.y,
        width: action.width,
        height: action.height,
        localX: action.localX,
        localY: action.localY,
        localW: action.localW,
        localH: action.localH,
        cameraMode: action.cameraMode,
        savedZoom: action.savedZoom,
        deletedAt: action.deleted ? new Date() : null,
        revision: action.expectedRevision + 1,
        updatedAt: new Date()
      })
      .where(and(eq(navAnchors.id, action.id), eq(navAnchors.revision, action.expectedRevision)))
      .run()
    if (result.changes !== 1) throw new Error(NAV_CONFLICT)
  }

  private undoPin(action: NavUndoPin): void {
    const row = this.db.select().from(navPins).where(eq(navPins.id, action.id)).get()
    if (!row) throw new Error('That pin is gone.')
    this.expectRevision(row.revision, action.expectedRevision)
    const result = this.db
      .update(navPins)
      .set({
        groupId: action.groupId,
        orderKey: action.orderKey,
        labelMode: action.labelMode,
        customLabel: action.customLabel,
        deletedAt: action.deleted ? new Date() : null,
        revision: action.expectedRevision + 1,
        updatedAt: new Date()
      })
      .where(and(eq(navPins.id, action.id), eq(navPins.revision, action.expectedRevision)))
      .run()
    if (result.changes !== 1) throw new Error(NAV_CONFLICT)
  }

  private nodeUndo(row: NodeRow, expectedRevision: number): NavUndo {
    return {
      kind: 'node',
      id: row.id,
      expectedRevision,
      parentId: row.parentId,
      orderKey: row.orderKey,
      deleted: false,
      nodeType: row.nodeType as TocNodeType,
      labelMode: row.labelMode as LabelMode,
      customLabel: row.customLabel,
      lastKnownLabel: row.lastKnownLabel,
      destination: this.readDestination(row.destination)
    }
  }

  private anchorUndo(row: AnchorRow, expectedRevision: number): NavUndo {
    return {
      kind: 'anchor',
      id: row.id,
      expectedRevision,
      name: row.name,
      x: row.x,
      y: row.y,
      width: row.width,
      height: row.height,
      localX: row.localX,
      localY: row.localY,
      localW: row.localW,
      localH: row.localH,
      cameraMode: row.cameraMode as CameraMode,
      savedZoom: row.savedZoom,
      deleted: false
    }
  }

  private pinUndo(row: PinRow, expectedRevision: number): NavUndo {
    return {
      kind: 'pin',
      id: row.id,
      expectedRevision,
      groupId: row.groupId,
      orderKey: row.orderKey,
      deleted: false,
      labelMode: row.labelMode as LabelMode,
      customLabel: row.customLabel
    }
  }

  private nodeView(row: NodeRow): TocNodeView {
    const destination = this.openedDestination(this.readDestination(row.destination))
    const source = destination ? this.sourceTitle(destination) : null
    return {
      id: row.id,
      parentId: row.parentId,
      nodeType: row.nodeType as TocNodeType,
      label: displayLabel({
        labelMode: row.labelMode as LabelMode,
        customLabel: row.customLabel,
        lastKnownLabel: row.lastKnownLabel,
        sourceTitle: source
      }),
      labelMode: row.labelMode as LabelMode,
      destination,
      available: destination ? this.destinationAvailable(destination) : row.nodeType === 'section',
      orderKey: row.orderKey,
      revision: row.revision
    }
  }

  private anchorView(row: AnchorRow): AnchorView {
    return {
      id: row.id,
      boardId: row.boardId,
      name: row.name,
      mode: row.mode as AnchorMode,
      cameraMode: row.cameraMode as CameraMode,
      savedZoom: row.savedZoom,
      revision: row.revision,
      available: this.resolveAnchor(row.id).ok
    }
  }

  private pinView(row: PinRow): PinView {
    const destination = this.openedDestination(this.readDestination(row.destination)) ?? {
      kind: 'board',
      boardId: '00000000-0000-4000-8000-000000000000'
    }
    const parsed = this.readDestination(row.destination)
    const source = parsed ? this.sourceTitle(this.openedDestination(parsed) ?? parsed) : null
    return {
      id: row.id,
      groupId: row.groupId,
      label: displayLabel({
        labelMode: row.labelMode as LabelMode,
        customLabel: row.customLabel,
        lastKnownLabel: row.lastKnownLabel,
        sourceTitle: source
      }),
      labelMode: row.labelMode as LabelMode,
      destination: parsed ?? destination,
      available: parsed ? this.destinationAvailable(parsed) : false,
      preview: parsed ? previewKind(parsed, this.objectType(parsed)) : 'none',
      orderKey: row.orderKey,
      revision: row.revision,
      duplicate: false
    }
  }

  /** A page link follows the page's current collection. The stored id is not rewritten here. */
  private openedDestination(destination: Destination | null): Destination | null {
    if (!destination || destination.kind !== 'page') return destination
    const page = this.db
      .select({ collectionId: collectionPages.collectionId, deletedAt: collectionPages.deletedAt })
      .from(collectionPages)
      .where(eq(collectionPages.id, destination.pageId))
      .get()
    if (!page || page.deletedAt) return destination
    return { ...destination, collectionId: page.collectionId }
  }

  private destinationAvailable(destination: Destination): boolean {
    if (destination.kind === 'url') return true
    if (destination.kind === 'toc') return destination.tocId === this.ensure().id
    if (destination.kind === 'anchor') return this.resolveAnchor(destination.anchorId).ok
    if (destination.kind === 'annotation') {
      const row = this.db
        .select({ id: annotations.id })
        .from(annotations)
        .where(and(eq(annotations.id, destination.annotationId), isNull(annotations.deletedAt)))
        .get()
      return !!row
    }
    if (destination.kind === 'heading') {
      const object = this.liveObject(destination.objectId)
      if (!object || object.boardId !== destination.boardId) return false
      if (object.type === 'text') return noteHasHeading(object.data, destination.headingId)
      return object.type === 'document'
    }
    if (destination.kind === 'board' || destination.kind === 'camera') {
      const board = this.db.select().from(boards).where(eq(boards.id, destination.boardId)).get()
      return !!board && !board.deletedAt
    }
    if (destination.kind === 'collection') {
      const row = this.db
        .select()
        .from(collections)
        .where(eq(collections.id, destination.collectionId))
        .get()
      return !!row && !row.deletedAt
    }
    if (destination.kind === 'page') {
      const page = this.db
        .select()
        .from(collectionPages)
        .where(eq(collectionPages.id, destination.pageId))
        .get()
      return !!page && !page.deletedAt
    }
    const object = this.liveObject(destination.objectId)
    if (!object) return false
    if (destination.kind === 'slide') {
      const slides = object.slides ?? []
      return slides.some((slide) => slide.id === destination.slideId)
    }
    return true
  }

  private sourceTitle(destination: Destination): string | null {
    if (destination.kind === 'board' || destination.kind === 'camera') {
      const board = this.db
        .select({ title: boards.title })
        .from(boards)
        .where(eq(boards.id, destination.boardId))
        .get()
      return board?.title ?? null
    }
    if (destination.kind === 'collection') {
      const row = this.db
        .select({ title: collections.title })
        .from(collections)
        .where(eq(collections.id, destination.collectionId))
        .get()
      return row?.title ?? null
    }
    if (destination.kind === 'page') {
      const page = this.db
        .select({ title: collectionPages.title })
        .from(collectionPages)
        .where(eq(collectionPages.id, destination.pageId))
        .get()
      return page?.title || null
    }
    if (destination.kind === 'anchor') {
      const anchor = this.db
        .select({ name: navAnchors.name })
        .from(navAnchors)
        .where(eq(navAnchors.id, destination.anchorId))
        .get()
      return anchor?.name ?? null
    }
    if (destination.kind === 'toc') return this.ensure().title
    if (destination.kind === 'heading') {
      const object = this.liveObject(destination.objectId)
      if (!object || object.type !== 'text') return null
      return headingLabel(object.data, destination.headingId)
    }
    if (destination.kind === 'annotation') return destination.title ?? 'Mark'
    if (destination.kind === 'url') return destination.href
    const object = this.db
      .select({ type: boardObjects.type, assetId: boardObjects.assetId })
      .from(boardObjects)
      .where(eq(boardObjects.id, destination.objectId))
      .get()
    if (!object) return null
    if (object.assetId) {
      const asset = this.db
        .select({ name: assets.originalName })
        .from(assets)
        .where(eq(assets.id, object.assetId))
        .get()
      if (asset?.name) return asset.name
    }
    if (destination.kind === 'pdf') return `Page ${destination.page}`
    if (destination.kind === 'slide') return 'Slide'
    if (object.type === 'text') return 'Note'
    if (object.type === 'image') return 'Image'
    if (object.type === 'stack') return 'Stack'
    return object.type
  }

  private objectType(destination: Destination): string | null {
    if (
      destination.kind === 'object' ||
      destination.kind === 'pdf' ||
      destination.kind === 'stack' ||
      destination.kind === 'slide' ||
      destination.kind === 'heading'
    ) {
      return this.liveObject(destination.objectId)?.type ?? null
    }
    return null
  }

  private liveObject(id: string) {
    const row = this.db
      .select()
      .from(boardObjects)
      .where(and(eq(boardObjects.id, id), isNull(boardObjects.deletedAt)))
      .get()
    if (!row) return null
    const slides =
      row.type === 'stack'
        ? this.db
            .select({ id: stackSlides.id })
            .from(stackSlides)
            .where(eq(stackSlides.stackId, row.id))
            .all()
        : null
    return { ...row, slides }
  }

  private liveNodes(): NodeRow[] {
    const toc = this.ensure()
    return this.db
      .select()
      .from(tocNodes)
      .where(and(eq(tocNodes.tocId, toc.id), isNull(tocNodes.deletedAt)))
      .orderBy(asc(tocNodes.orderKey))
      .all()
  }

  private livePins(): PinRow[] {
    return this.db
      .select()
      .from(navPins)
      .where(isNull(navPins.deletedAt))
      .orderBy(asc(navPins.orderKey))
      .all()
  }

  private requireNode(id: string): NodeRow {
    const row = this.db.select().from(tocNodes).where(eq(tocNodes.id, id)).get()
    if (!row || row.deletedAt) throw new Error('That entry is gone.')
    return row
  }

  private requireAnchor(id: string): AnchorRow {
    const row = this.db.select().from(navAnchors).where(eq(navAnchors.id, id)).get()
    if (!row || row.deletedAt) throw new Error('That anchor is gone.')
    return row
  }

  private requirePin(id: string): PinRow {
    const row = this.db.select().from(navPins).where(eq(navPins.id, id)).get()
    if (!row || row.deletedAt) throw new Error('That pin is gone.')
    return row
  }

  private written(id: string, revision: number): void {
    const row = this.db
      .select({ revision: tocNodes.revision })
      .from(tocNodes)
      .where(eq(tocNodes.id, id))
      .get()
    if (row?.revision !== revision) throw new Error(NAV_CONFLICT)
  }

  private expectRevision(current: number, expected: number): void {
    if (current !== expected) throw new Error(NAV_CONFLICT)
  }

  private readDestination(value: unknown): Destination | null {
    return parseDestination(value)
  }
}

function sameDestination(a: Destination | null, b: Destination): boolean {
  if (!a) return false
  return JSON.stringify(a) === JSON.stringify(b)
}
