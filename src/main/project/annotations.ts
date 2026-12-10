import { randomUUID } from 'node:crypto'
import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import {
  defaultStyle,
  ownerId,
  parseGeometry,
  parseOwner,
  parseStyle,
  type AnnotationLayerRecord,
  type AnnotationOwner,
  type AnnotationRecord,
  type AnnotationState,
  type AnnotationUndo,
  type MarkType,
  type ThreadLinkRecord
} from '@shared/annotations'
import type { ProjectDb } from '../db/client'
import {
  annotationLayers,
  annotationThreadLinks,
  annotations,
  assets,
  boardObjects,
  collectionPages,
  commentMessages,
  pageCommentMessages,
  pageComments,
  pageVersions,
  stackSlides
} from '../db/schema'

export const ANNOTATION_CONFLICT = 'Another window changed this mark first.'

export class AnnotationRepository {
  constructor(private readonly db: ProjectDb) {}

  state(value: unknown): AnnotationState {
    const owner = parseOwner(value)
    if (!owner) throw new Error('That artwork cannot hold a mark.')
    this.requireOwner(owner)
    const kind = owner.kind
    const id = ownerId(owner)
    const layers = this.db
      .select()
      .from(annotationLayers)
      .where(and(eq(annotationLayers.ownerKind, kind), eq(annotationLayers.ownerId, id)))
      .orderBy(asc(annotationLayers.position))
      .all()
    const marks = this.db
      .select()
      .from(annotations)
      .where(
        and(
          eq(annotations.ownerKind, kind),
          eq(annotations.ownerId, id),
          isNull(annotations.deletedAt)
        )
      )
      .all()
    const ids = marks.map((mark) => mark.id)
    const threads = ids.length
      ? this.db
          .select()
          .from(annotationThreadLinks)
          .all()
          .filter((link) => ids.includes(link.annotationId))
      : []
    return {
      layers: layers.filter((layer) => layer.deletedAt == null).map(layerView),
      deletedLayers: layers.filter((layer) => layer.deletedAt != null).map(layerView),
      marks: marks.map(markView),
      threads: threads.map((link) => this.threadRecord(link))
    }
  }

  ensureLayer(owner: AnnotationOwner): AnnotationLayerRecord {
    const current = this.state(owner).layers[0]
    if (current) return current
    return this.addLayer(owner, 'Marks')
  }

  addLayer(value: unknown, name: string): AnnotationLayerRecord {
    const owner = parseOwner(value)
    if (!owner) throw new Error('That artwork cannot hold a mark.')
    this.requireOwner(owner)
    const clean = cleanName(name)
    const id = randomUUID()
    const now = new Date()
    const position = this.state(owner).layers.length
    this.db
      .insert(annotationLayers)
      .values({
        id,
        ownerKind: owner.kind,
        ownerId: ownerId(owner),
        name: clean,
        position,
        createdAt: now,
        updatedAt: now
      })
      .run()
    return { id, owner, name: clean, position, revision: 0 }
  }

  renameLayer(id: string, revision: number, name: string): { revision: number } {
    const row = this.layerRow(id)
    this.expect(row.revision, revision)
    const clean = cleanName(name)
    this.db
      .update(annotationLayers)
      .set({ name: clean, revision: revision + 1, updatedAt: new Date() })
      .where(and(eq(annotationLayers.id, id), eq(annotationLayers.revision, revision)))
      .run()
    return { revision: revision + 1 }
  }

  create(input: {
    owner: unknown
    type: MarkType
    geometry: unknown
    style?: unknown
    text?: string
    layerId?: string | null
  }): { id: string; revision: number; undo: AnnotationUndo } {
    const owner = parseOwner(input.owner)
    if (!owner) throw new Error('That artwork cannot hold a mark.')
    this.requireOwner(owner)
    const geometry = parseGeometry(input.type, input.geometry)
    const style = input.style ? parseStyle(input.style) : defaultStyle()
    if (!geometry || !style) throw new Error('That mark cannot be stored.')
    const layer = input.layerId ? this.layerRow(input.layerId) : null
    if (
      layer &&
      (layer.ownerKind !== owner.kind || layer.ownerId !== ownerId(owner) || layer.deletedAt)
    ) {
      throw new Error('That layer is not on this artwork.')
    }
    const layerId = layer?.id ?? this.ensureLayer(owner).id
    const id = randomUUID()
    const now = new Date()
    const text = (input.text ?? '').slice(0, 2000)
    this.db
      .insert(annotations)
      .values({
        id,
        ownerKind: owner.kind,
        ownerId: ownerId(owner),
        layerId,
        type: input.type,
        geometry: geometry as unknown as Record<string, unknown>,
        style: style as unknown as Record<string, unknown>,
        text,
        label: text.slice(0, 80),
        createdAt: now,
        updatedAt: now
      })
      .run()
    this.index(id, text)
    return {
      id,
      revision: 0,
      undo: { action: 'create', id, expectedRevision: 0 }
    }
  }

  update(
    id: string,
    revision: number,
    patch: {
      geometry?: unknown
      style?: unknown
      text?: string
      status?: 'open' | 'resolved'
      layerId?: string
      label?: string
    }
  ): { revision: number; undo: AnnotationUndo } {
    const row = this.markRow(id)
    this.expect(row.revision, revision)
    const type = row.type as MarkType
    const geometry = patch.geometry
      ? parseGeometry(type, patch.geometry)
      : parseGeometry(type, row.geometry)
    const style = patch.style ? parseStyle(patch.style) : parseStyle(row.style)
    if (!geometry || !style) throw new Error('That mark cannot be stored.')
    if (patch.layerId) {
      const layer = this.layerRow(patch.layerId)
      if (layer.ownerKind !== row.ownerKind || layer.ownerId !== row.ownerId || layer.deletedAt) {
        throw new Error('That layer is not on this artwork.')
      }
    }
    const text = patch.text != null ? patch.text.slice(0, 2000) : row.text
    const status = patch.status ?? row.status
    if (status !== 'open' && status !== 'resolved') throw new Error('That status is not available.')
    const undo: AnnotationUndo = {
      action: 'update',
      id,
      expectedRevision: revision + 1,
      before: {
        layerId: row.layerId,
        geometry: row.geometry,
        style: row.style,
        text: row.text,
        status: row.status,
        label: row.label,
        deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null
      }
    }
    this.db
      .update(annotations)
      .set({
        geometry: geometry as unknown as Record<string, unknown>,
        style: style as unknown as Record<string, unknown>,
        text,
        status,
        label: patch.label != null ? patch.label.slice(0, 80) : text.slice(0, 80),
        layerId: patch.layerId ?? row.layerId,
        revision: revision + 1,
        updatedAt: new Date()
      })
      .where(
        and(
          eq(annotations.id, id),
          eq(annotations.revision, revision),
          isNull(annotations.deletedAt)
        )
      )
      .run()
    this.index(id, text)
    return { revision: revision + 1, undo }
  }

  trash(id: string, revision: number): { undo: AnnotationUndo } {
    const row = this.markRow(id)
    this.expect(row.revision, revision)
    this.db
      .update(annotations)
      .set({ deletedAt: new Date(), revision: revision + 1, updatedAt: new Date() })
      .where(and(eq(annotations.id, id), eq(annotations.revision, revision)))
      .run()
    this.db.run(sql`DELETE FROM search_documents WHERE kind = 'annotation' AND source_id = ${id}`)
    return { undo: { action: 'trash', id, expectedRevision: revision + 1 } }
  }

  restore(id: string): void {
    const row = this.db.select().from(annotations).where(eq(annotations.id, id)).get()
    if (!row) throw new Error('That mark is gone.')
    this.db
      .update(annotations)
      .set({ deletedAt: null, updatedAt: new Date() })
      .where(eq(annotations.id, id))
      .run()
    this.index(id, row.text)
  }

  linkThread(
    annotationId: string,
    threadKind: 'm8_comment' | 'm9_page_comment',
    threadId: string
  ): ThreadLinkRecord {
    const mark = this.markRow(annotationId)
    this.requireThread(mark.ownerKind, threadKind, threadId)
    const existing = this.db
      .select()
      .from(annotationThreadLinks)
      .where(
        and(
          eq(annotationThreadLinks.annotationId, annotationId),
          eq(annotationThreadLinks.threadKind, threadKind),
          eq(annotationThreadLinks.threadId, threadId)
        )
      )
      .get()
    if (existing) return this.threadRecord(existing)
    const id = randomUUID()
    this.db.insert(annotationThreadLinks).values({ id, annotationId, threadKind, threadId }).run()
    this.index(annotationId, mark.text)
    return this.threadRecord({ id, annotationId, threadKind, threadId })
  }

  unlinkThread(annotationId: string, linkId: string): void {
    this.db
      .delete(annotationThreadLinks)
      .where(
        and(
          eq(annotationThreadLinks.id, linkId),
          eq(annotationThreadLinks.annotationId, annotationId)
        )
      )
      .run()
  }

  transform(items: { id: string; revision: number; geometry: unknown }[]): {
    undos: AnnotationUndo[]
  } {
    const ready = items.map((item) => {
      const row = this.markRow(item.id)
      this.expect(row.revision, item.revision)
      const geometry = parseGeometry(row.type as MarkType, item.geometry)
      if (!geometry) throw new Error('That mark cannot be stored.')
      return { row, geometry }
    })
    const undos: AnnotationUndo[] = []
    for (const { row, geometry } of ready) {
      undos.push({
        action: 'update',
        id: row.id,
        expectedRevision: row.revision + 1,
        before: {
          layerId: row.layerId,
          geometry: row.geometry,
          style: row.style,
          text: row.text,
          status: row.status,
          label: row.label,
          deletedAt: null
        }
      })
      this.db
        .update(annotations)
        .set({
          geometry: geometry as unknown as Record<string, unknown>,
          revision: row.revision + 1,
          updatedAt: new Date()
        })
        .where(and(eq(annotations.id, row.id), eq(annotations.revision, row.revision)))
        .run()
    }
    return { undos }
  }

  duplicate(ids: string[]): { created: string[] } {
    const created: string[] = []
    for (const id of ids) {
      const row = this.markRow(id)
      const geometry = parseGeometry(row.type as MarkType, row.geometry)
      if (!geometry) continue
      const moved =
        'points' in geometry
          ? { points: geometry.points.map((point) => ({ u: point.u + 0.02, v: point.v + 0.02 })) }
          : 'x1' in geometry
            ? {
                x1: geometry.x1 + 0.02,
                y1: geometry.y1 + 0.02,
                x2: geometry.x2 + 0.02,
                y2: geometry.y2 + 0.02
              }
            : { ...geometry, x: geometry.x + 0.02, y: geometry.y + 0.02 }
      const made = this.create({
        owner: ownerFrom(row.ownerKind, row.ownerId),
        type: row.type as MarkType,
        geometry: moved,
        style: row.style,
        text: row.text,
        layerId: row.layerId
      })
      created.push(made.id)
    }
    return { created }
  }

  reorderLayers(owner: unknown, orderedIds: string[]): void {
    const parsed = parseOwner(owner)
    if (!parsed) throw new Error('That artwork cannot hold a mark.')
    orderedIds.forEach((id, index) => {
      const row = this.layerRow(id)
      if (row.ownerKind !== parsed.kind || row.ownerId !== ownerId(parsed)) {
        throw new Error('That layer is not on this artwork.')
      }
      this.db
        .update(annotationLayers)
        .set({ position: index, updatedAt: new Date() })
        .where(eq(annotationLayers.id, id))
        .run()
    })
  }

  trashLayer(id: string, revision: number, mode: 'move' | 'trash'): void {
    const layer = this.layerRow(id)
    this.expect(layer.revision, revision)
    const owner = ownerFrom(layer.ownerKind, layer.ownerId)
    if (mode === 'move') {
      const fallback =
        this.state(owner).layers.find((item) => item.id !== id) ?? this.addLayer(owner, 'Marks')
      this.db
        .update(annotations)
        .set({ layerId: fallback.id, updatedAt: new Date() })
        .where(and(eq(annotations.layerId, id), isNull(annotations.deletedAt)))
        .run()
    } else {
      this.db
        .update(annotations)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(eq(annotations.layerId, id))
        .run()
    }
    this.db
      .update(annotationLayers)
      .set({ deletedAt: new Date(), revision: revision + 1, updatedAt: new Date() })
      .where(eq(annotationLayers.id, id))
      .run()
  }

  restoreLayer(id: string): void {
    const layer = this.db.select().from(annotationLayers).where(eq(annotationLayers.id, id)).get()
    if (!layer) throw new Error('That layer is gone.')
    this.db
      .update(annotationLayers)
      .set({ deletedAt: null, revision: layer.revision + 1, updatedAt: new Date() })
      .where(eq(annotationLayers.id, id))
      .run()
    const marks = this.db.select().from(annotations).where(eq(annotations.layerId, id)).all()
    for (const mark of marks) {
      if (!mark.deletedAt) continue
      this.db
        .update(annotations)
        .set({ deletedAt: null, updatedAt: new Date() })
        .where(eq(annotations.id, mark.id))
        .run()
      this.index(mark.id, mark.text)
    }
  }

  /** Where a mark should open. The ids are the stored owner, not a filename match. */
  locate(annotationId: string): {
    kind: 'appearance' | 'slide' | 'page_version'
    annotationId: string
    boardId: string | null
    objectId: string | null
    slideId: string | null
    collectionId: string | null
    pageId: string | null
    versionId: string | null
  } {
    const mark = this.db.select().from(annotations).where(eq(annotations.id, annotationId)).get()
    if (!mark || mark.deletedAt) throw new Error('That mark is gone.')
    if (mark.ownerKind === 'appearance') {
      const object = this.db
        .select({ boardId: boardObjects.boardId })
        .from(boardObjects)
        .where(eq(boardObjects.id, mark.ownerId))
        .get()
      return {
        kind: 'appearance',
        annotationId,
        boardId: object?.boardId ?? null,
        objectId: mark.ownerId,
        slideId: null,
        collectionId: null,
        pageId: null,
        versionId: null
      }
    }
    if (mark.ownerKind === 'slide') {
      const slide = this.db
        .select({ stackId: stackSlides.stackId })
        .from(stackSlides)
        .where(eq(stackSlides.id, mark.ownerId))
        .get()
      const object = slide
        ? this.db
            .select({ boardId: boardObjects.boardId })
            .from(boardObjects)
            .where(eq(boardObjects.id, slide.stackId))
            .get()
        : undefined
      return {
        kind: 'slide',
        annotationId,
        boardId: object?.boardId ?? null,
        objectId: slide?.stackId ?? null,
        slideId: mark.ownerId,
        collectionId: null,
        pageId: null,
        versionId: null
      }
    }
    const version = this.db
      .select({ pageId: pageVersions.pageId })
      .from(pageVersions)
      .where(eq(pageVersions.id, mark.ownerId))
      .get()
    const page = version
      ? this.db
          .select({ collectionId: collectionPages.collectionId })
          .from(collectionPages)
          .where(eq(collectionPages.id, version.pageId))
          .get()
      : undefined
    return {
      kind: 'page_version',
      annotationId,
      boardId: null,
      objectId: null,
      slideId: null,
      collectionId: page?.collectionId ?? null,
      pageId: version?.pageId ?? null,
      versionId: mark.ownerId
    }
  }

  eligibleThreads(
    owner: unknown
  ): { id: string; kind: 'm8_comment' | 'm9_page_comment'; body: string }[] {
    const parsed = parseOwner(owner)
    if (!parsed) return []
    if (parsed.kind === 'page_version') {
      const version = this.db
        .select({ pageId: pageVersions.pageId })
        .from(pageVersions)
        .where(eq(pageVersions.id, parsed.versionId))
        .get()
      if (!version) return []
      const threads = this.db
        .select()
        .from(pageComments)
        .where(and(eq(pageComments.pageId, version.pageId), isNull(pageComments.deletedAt)))
        .all()
      return threads.map((thread) => ({
        id: thread.id,
        kind: 'm9_page_comment' as const,
        body: this.pageThreadBody(thread.id)
      }))
    }
    const objectId = parsed.kind === 'appearance' ? parsed.objectId : null
    let boardId: string | null = null
    if (objectId) {
      boardId =
        this.db
          .select({ boardId: boardObjects.boardId })
          .from(boardObjects)
          .where(eq(boardObjects.id, objectId))
          .get()?.boardId ?? null
    } else if (parsed.kind === 'slide') {
      const slide = this.db
        .select({ stackId: stackSlides.stackId })
        .from(stackSlides)
        .where(eq(stackSlides.id, parsed.slideId))
        .get()
      boardId = slide
        ? (this.db
            .select({ boardId: boardObjects.boardId })
            .from(boardObjects)
            .where(eq(boardObjects.id, slide.stackId))
            .get()?.boardId ?? null)
        : null
    }
    if (!boardId) return []
    return this.db
      .select()
      .from(boardObjects)
      .where(
        and(
          eq(boardObjects.boardId, boardId),
          eq(boardObjects.type, 'comment'),
          isNull(boardObjects.deletedAt)
        )
      )
      .all()
      .map((row) => ({
        id: row.id,
        kind: 'm8_comment' as const,
        body: this.boardThreadBody(row.id)
      }))
  }

  messages(
    kind: 'm8_comment' | 'm9_page_comment',
    threadId: string
  ): { available: boolean; messages: { body: string; createdAt: number }[] } {
    if (kind === 'm9_page_comment') {
      const thread = this.db.select().from(pageComments).where(eq(pageComments.id, threadId)).get()
      if (!thread || thread.deletedAt) return { available: false, messages: [] }
      const rows = this.db
        .select()
        .from(pageCommentMessages)
        .where(
          and(eq(pageCommentMessages.commentId, threadId), isNull(pageCommentMessages.deletedAt))
        )
        .all()
      return {
        available: true,
        messages: rows.map((row) => ({ body: row.body, createdAt: row.createdAt.getTime() }))
      }
    }
    const thread = this.db
      .select()
      .from(boardObjects)
      .where(and(eq(boardObjects.id, threadId), eq(boardObjects.type, 'comment')))
      .get()
    if (!thread || thread.deletedAt) return { available: false, messages: [] }
    const rows = this.db
      .select()
      .from(commentMessages)
      .where(and(eq(commentMessages.commentId, threadId), isNull(commentMessages.deletedAt)))
      .all()
    return {
      available: true,
      messages: rows.map((row) => ({ body: row.body, createdAt: row.createdAt.getTime() }))
    }
  }

  copyTo(ids: string[], target: unknown): { created: string[] } {
    const owner = parseOwner(target)
    if (!owner) throw new Error('Choose an artwork to receive the marks.')
    this.requireOwner(owner)
    const layer = this.ensureLayer(owner)
    const created: string[] = []
    const now = new Date()
    for (const id of ids) {
      const row = this.markRow(id)
      const copyId = randomUUID()
      this.db
        .insert(annotations)
        .values({
          id: copyId,
          ownerKind: owner.kind,
          ownerId: ownerId(owner),
          layerId: layer.id,
          type: row.type,
          geometry: row.geometry,
          style: row.style,
          text: row.text,
          status: 'open',
          label: row.label,
          createdAt: now,
          updatedAt: now
        })
        .run()
      this.index(copyId, row.text)
      created.push(copyId)
    }
    return { created }
  }

  readLineage(
    kind: 'slide' | 'page_version',
    id: string
  ): { parentId: string | null; notes: string } {
    if (kind === 'slide') {
      const row = this.db.select().from(stackSlides).where(eq(stackSlides.id, id)).get()
      if (!row) throw new Error('That slide is gone.')
      return { parentId: row.parentSlideId, notes: row.revisionNotes ?? '' }
    }
    const row = this.db.select().from(pageVersions).where(eq(pageVersions.id, id)).get()
    if (!row) throw new Error('That version is gone.')
    return { parentId: row.parentVersionId, notes: row.revisionNotes ?? '' }
  }

  setSlideLineage(slideId: string, parentSlideId: string | null, notes: string): void {
    const slide = this.db.select().from(stackSlides).where(eq(stackSlides.id, slideId)).get()
    if (!slide) throw new Error('That slide is gone.')
    if (parentSlideId) {
      const parent = this.db
        .select()
        .from(stackSlides)
        .where(eq(stackSlides.id, parentSlideId))
        .get()
      if (!parent || parent.stackId !== slide.stackId)
        throw new Error('A parent slide must be in the same stack.')
      if (this.slideCycle(slideId, parentSlideId))
        throw new Error('A revision cannot be its own parent.')
    }
    this.db
      .update(stackSlides)
      .set({ parentSlideId, revisionNotes: notes.slice(0, 2000) })
      .where(eq(stackSlides.id, slideId))
      .run()
  }

  setVersionLineage(versionId: string, parentVersionId: string | null, notes: string): void {
    const version = this.db.select().from(pageVersions).where(eq(pageVersions.id, versionId)).get()
    if (!version) throw new Error('That version is gone.')
    if (parentVersionId) {
      const parent = this.db
        .select()
        .from(pageVersions)
        .where(eq(pageVersions.id, parentVersionId))
        .get()
      if (!parent || parent.pageId !== version.pageId) {
        throw new Error('A parent version must belong to the same page.')
      }
      if (this.versionCycle(versionId, parentVersionId))
        throw new Error('A revision cannot be its own parent.')
    }
    this.db
      .update(pageVersions)
      .set({ parentVersionId, revisionNotes: notes.slice(0, 2000) })
      .where(eq(pageVersions.id, versionId))
      .run()
  }

  undo(undo: AnnotationUndo): void {
    const row = this.db.select().from(annotations).where(eq(annotations.id, undo.id)).get()
    if (!row || row.revision !== undo.expectedRevision) throw new Error(ANNOTATION_CONFLICT)
    if (undo.action === 'create') {
      this.db
        .update(annotations)
        .set({ deletedAt: new Date(), revision: row.revision + 1, updatedAt: new Date() })
        .where(eq(annotations.id, undo.id))
        .run()
      this.db.run(
        sql`DELETE FROM search_documents WHERE kind = 'annotation' AND source_id = ${undo.id}`
      )
      return
    }
    if (undo.action === 'trash') {
      this.restore(undo.id)
      return
    }
    if (!undo.before) throw new Error(ANNOTATION_CONFLICT)
    this.db
      .update(annotations)
      .set({
        layerId: undo.before.layerId,
        geometry: undo.before.geometry,
        style: undo.before.style,
        text: undo.before.text,
        status: undo.before.status,
        label: undo.before.label,
        deletedAt: undo.before.deletedAt ? new Date(undo.before.deletedAt) : null,
        revision: row.revision + 1,
        updatedAt: new Date()
      })
      .where(eq(annotations.id, undo.id))
      .run()
    this.index(undo.id, undo.before.text)
  }

  imageSize(owner: AnnotationOwner): { width: number; height: number } | null {
    if (owner.kind === 'appearance') {
      const row = this.db
        .select({ assetId: boardObjects.assetId })
        .from(boardObjects)
        .where(eq(boardObjects.id, owner.objectId))
        .get()
      return row?.assetId ? this.assetSize(row.assetId) : null
    }
    if (owner.kind === 'slide') {
      const row = this.db
        .select({ assetId: stackSlides.assetId })
        .from(stackSlides)
        .where(eq(stackSlides.id, owner.slideId))
        .get()
      return row ? this.assetSize(row.assetId) : null
    }
    const row = this.db
      .select({ assetId: pageVersions.assetId })
      .from(pageVersions)
      .where(eq(pageVersions.id, owner.versionId))
      .get()
    return row ? this.assetSize(row.assetId) : null
  }

  private assetSize(assetId: string): { width: number; height: number } | null {
    const asset = this.db
      .select({ width: assets.width, height: assets.height })
      .from(assets)
      .where(eq(assets.id, assetId))
      .get()
    if (!asset?.width || !asset.height) return null
    return { width: asset.width, height: asset.height }
  }

  private requireOwner(owner: AnnotationOwner): void {
    if (owner.kind === 'appearance') {
      const row = this.db
        .select()
        .from(boardObjects)
        .where(eq(boardObjects.id, owner.objectId))
        .get()
      if (!row || row.type !== 'image') throw new Error('Only an image card can hold these marks.')
      return
    }
    if (owner.kind === 'slide') {
      const row = this.db.select().from(stackSlides).where(eq(stackSlides.id, owner.slideId)).get()
      if (!row) throw new Error('That slide is gone.')
      return
    }
    const row = this.db
      .select()
      .from(pageVersions)
      .where(eq(pageVersions.id, owner.versionId))
      .get()
    if (!row) throw new Error('That artwork version is gone.')
  }

  private requireThread(ownerKind: string, threadKind: string, threadId: string): void {
    if (ownerKind === 'page_version') {
      if (threadKind !== 'm9_page_comment') throw new Error('A page version uses a page comment.')
      const row = this.db.select().from(pageComments).where(eq(pageComments.id, threadId)).get()
      if (!row || row.deletedAt) throw new Error('That comment is unavailable.')
      return
    }
    if (threadKind !== 'm8_comment') throw new Error('This artwork uses a board comment.')
    const row = this.db
      .select()
      .from(boardObjects)
      .where(and(eq(boardObjects.id, threadId), eq(boardObjects.type, 'comment')))
      .get()
    if (!row || row.deletedAt) throw new Error('That comment is unavailable.')
  }

  private layerRow(id: string) {
    const row = this.db.select().from(annotationLayers).where(eq(annotationLayers.id, id)).get()
    if (!row) throw new Error('That layer is gone.')
    return row
  }

  private markRow(id: string) {
    const row = this.db.select().from(annotations).where(eq(annotations.id, id)).get()
    if (!row || row.deletedAt) throw new Error('That mark is gone.')
    return row
  }

  private expect(actual: number, expected: number): void {
    if (actual !== expected) throw new Error(ANNOTATION_CONFLICT)
  }

  private index(id: string, text: string): void {
    const links = this.db
      .select()
      .from(annotationThreadLinks)
      .where(eq(annotationThreadLinks.annotationId, id))
      .all()
    const replies = links
      .map((link) =>
        link.threadKind === 'm9_page_comment'
          ? this.pageThreadBody(link.threadId)
          : this.boardThreadBody(link.threadId)
      )
      .filter(Boolean)
      .join('\n')
    const body = replies ? `${text}\n${replies}` : text
    const title = text.trim().slice(0, 80) || 'Mark'
    this.db.run(sql`DELETE FROM search_documents WHERE kind = 'annotation' AND source_id = ${id}`)
    this.db.run(sql`
      INSERT INTO search_documents (kind, source_id, title, body)
      VALUES ('annotation', ${id}, ${title}, ${body})
    `)
  }

  private threadRecord(row: {
    id: string
    annotationId: string
    threadKind: string
    threadId: string
  }): ThreadLinkRecord {
    const kind = row.threadKind === 'm9_page_comment' ? 'm9_page_comment' : 'm8_comment'
    return {
      id: row.id,
      annotationId: row.annotationId,
      threadKind: kind,
      threadId: row.threadId,
      available: this.messages(kind, row.threadId).available
    }
  }

  private boardThreadBody(commentId: string): string {
    return this.db
      .select({ body: commentMessages.body })
      .from(commentMessages)
      .where(and(eq(commentMessages.commentId, commentId), isNull(commentMessages.deletedAt)))
      .all()
      .map((row) => row.body)
      .join('\n')
  }

  private pageThreadBody(commentId: string): string {
    return this.db
      .select({ body: pageCommentMessages.body })
      .from(pageCommentMessages)
      .where(
        and(eq(pageCommentMessages.commentId, commentId), isNull(pageCommentMessages.deletedAt))
      )
      .all()
      .map((row) => row.body)
      .join('\n')
  }

  private slideCycle(slideId: string, parentId: string): boolean {
    let current: string | null = parentId
    const seen = new Set<string>([slideId])
    while (current) {
      if (seen.has(current)) return true
      seen.add(current)
      const row: { parentSlideId: string | null } | undefined = this.db
        .select({ parentSlideId: stackSlides.parentSlideId })
        .from(stackSlides)
        .where(eq(stackSlides.id, current))
        .get()
      current = row?.parentSlideId ?? null
    }
    return false
  }

  private versionCycle(versionId: string, parentId: string): boolean {
    let current: string | null = parentId
    const seen = new Set<string>([versionId])
    while (current) {
      if (seen.has(current)) return true
      seen.add(current)
      const row: { parentVersionId: string | null } | undefined = this.db
        .select({ parentVersionId: pageVersions.parentVersionId })
        .from(pageVersions)
        .where(eq(pageVersions.id, current))
        .get()
      current = row?.parentVersionId ?? null
    }
    return false
  }
}

function cleanName(value: string): string {
  const name = value.trim().slice(0, 80)
  if (!name) throw new Error('A layer needs a name.')
  return name
}

function layerView(row: typeof annotationLayers.$inferSelect): AnnotationLayerRecord {
  return {
    id: row.id,
    owner: ownerFrom(row.ownerKind, row.ownerId),
    name: row.name,
    position: row.position,
    revision: row.revision
  }
}

function markView(row: typeof annotations.$inferSelect): AnnotationRecord {
  const owner = ownerFrom(row.ownerKind, row.ownerId)
  const type = row.type as MarkType
  const geometry = parseGeometry(type, row.geometry)
  const style = parseStyle(row.style) ?? defaultStyle()
  if (!geometry) throw new Error('A stored mark could not be read.')
  return {
    id: row.id,
    owner,
    layerId: row.layerId,
    type,
    geometry,
    style,
    text: row.text,
    status: row.status === 'resolved' ? 'resolved' : 'open',
    label: row.label,
    revision: row.revision,
    updatedAt: row.updatedAt.getTime()
  }
}

function ownerFrom(kind: string, id: string): AnnotationOwner {
  if (kind === 'slide') return { kind: 'slide', slideId: id }
  if (kind === 'page_version') return { kind: 'page_version', versionId: id }
  return { kind: 'appearance', objectId: id }
}
