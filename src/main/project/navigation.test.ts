import Database from 'better-sqlite3'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { assets } from '../db/schema'
import { exportCollectionPackage } from './collectionPackage'
import { extractComicEntries, listComicArchive } from './comicArchive'
import { NAV_CONFLICT } from '@shared/navigation'
import { createRecoveryPoint } from './backup'
import { Project } from './project'
import { restoreProject } from './restore'

const migrations = resolve('drizzle')
let dir: string
let project: Project

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cw-m10-'))
  project = Project.create(dir, 'Navigation', migrations)
})
afterEach(() => {
  try {
    project?.close()
  } catch {
    // A migration test may have closed it.
  }
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      rmSync(dir, { recursive: true, force: true })
      return
    } catch {
      // Windows can keep the database file locked for a moment after close.
    }
  }
})

describe('master contents, anchors, and pins', () => {
  it('creates one contents list, and a new board does not add entries', () => {
    const first = project.navigation.ensure()
    const second = project.navigation.ensure()
    expect(second.id).toBe(first.id)
    expect(project.navigation.state().nodes).toEqual([])
    project.boards.create(project.mainBoardId, 'Cash')
    expect(project.navigation.state().nodes).toEqual([])
    expect(() =>
      project.connection
        .prepare(
          'INSERT INTO master_toc (id, singleton, title, revision, created_at, updated_at) VALUES (?, 1, ?, 0, 0, 0)'
        )
        .run('22222222-2222-4222-8222-222222222222', 'Second')
    ).toThrow()
  })

  it('nests sections, rejects a cycle, and keeps custom labels when a source is renamed', () => {
    const season = project.navigation.addSection(null, 'Season 1')
    const scripts = project.navigation.addSection(season.id, 'Scripts')
    const board = project.boards.create(project.mainBoardId, 'Cash')
    const entry = project.navigation.addEntry({
      parentId: scripts.id,
      destination: { kind: 'board', boardId: board.id }
    })
    project.boards.rename(board.id, 'Cash Designs')
    const inherited = project.navigation.state().nodes.find((node) => node.id === entry.id)
    expect(inherited?.label).toBe('Cash Designs')
    expect(inherited?.labelMode).toBe('inherited')
    project.navigation.setLabel(entry.id, entry.revision, 'Rooftop Scene')
    project.boards.rename(board.id, 'Something else')
    const custom = project.navigation.state().nodes.find((node) => node.id === entry.id)
    expect(custom?.label).toBe('Rooftop Scene')
    project.navigation.useSourceLabel(entry.id, 1)
    expect(project.navigation.state().nodes.find((node) => node.id === entry.id)?.label).toBe(
      'Something else'
    )
    expect(() => project.navigation.moveNode(season.id, scripts.id, 0, season.revision)).toThrow(
      /inside itself/
    )
    const moved = project.navigation.moveNode(scripts.id, null, 0, scripts.revision)
    expect(
      project.navigation.state().nodes.find((node) => node.id === scripts.id)?.parentId
    ).toBeNull()
    expect(moved.revision).toBe(scripts.revision + 1)
  })

  it('keeps a trashed destination visible and heals it when the same id returns', () => {
    const board = project.boards.create(project.mainBoardId, 'Rooftop')
    const entry = project.navigation.addEntry({
      parentId: null,
      destination: { kind: 'board', boardId: board.id },
      labelMode: 'custom',
      customLabel: 'Keep this name'
    })
    const removed = project.boards.delete(board.id)
    expect(removed.deletedBoardIds).toContain(board.id)
    const stale = project.navigation.state().nodes.find((node) => node.id === entry.id)
    expect(stale?.available).toBe(false)
    expect(stale?.label).toBe('Keep this name')
    project.navigation.restoreTarget({ kind: 'board', boardId: board.id })
    expect(project.navigation.state().nodes.find((node) => node.id === entry.id)?.available).toBe(
      true
    )
  })

  it('follows an object, and a trashed object makes the anchor unavailable', () => {
    const note = project.notes.create({ boardId: project.mainBoardId, at: { x: 10, y: 20 } })
    project.objects.update([{ id: note.id, x: 10, y: 20, width: 100, height: 40, rotation: 0 }])
    const anchor = project.navigation.createAnchor({
      boardId: project.mainBoardId,
      name: 'On the note',
      mode: 'follow_object',
      objectId: note.id,
      localX: 0.5,
      localY: 0.5,
      localW: 0.1,
      localH: 0.1,
      cameraMode: 'saved_zoom',
      savedZoom: 2
    })
    const before = project.navigation.resolveAnchor(anchor.id)
    expect(before.ok).toBe(true)
    if (before.ok) expect(before.rect.x).toBeCloseTo(60)
    project.objects.update([{ id: note.id, x: 30, y: 20, width: 200, height: 40, rotation: 0 }])
    const after = project.navigation.resolveAnchor(anchor.id)
    expect(after.ok).toBe(true)
    if (after.ok) expect(after.rect.x).toBeCloseTo(130)
    project.objects.delete([note.id])
    expect(project.navigation.resolveAnchor(anchor.id).ok).toBe(false)
    project.objects.restore([note.id])
    expect(project.navigation.resolveAnchor(anchor.id).ok).toBe(true)
    expect(() =>
      project.navigation.createAnchor({
        boardId: project.mainBoardId,
        name: 'Bad',
        mode: 'fixed_region',
        x: 0,
        y: 0,
        width: Number.NaN,
        height: 4
      })
    ).toThrow()
  })

  it('pins into a group and ungrouping does not remove the source', () => {
    const board = project.boards.create(project.mainBoardId, 'Cash')
    const group = project.navigation.createGroup('Current Work')
    const pin = project.navigation.addPin({
      destination: { kind: 'board', boardId: board.id },
      groupId: group.id
    })
    expect(pin.duplicate).toBe(false)
    expect(() =>
      project.navigation.addPin({ destination: { kind: 'board', boardId: board.id } })
    ).toThrow(/already pinned/)
    project.navigation.trashGroup(group.id, 'ungroup')
    const state = project.navigation.state()
    expect(state.groups).toEqual([])
    expect(state.pins).toHaveLength(1)
    expect(state.pins[0]?.groupId).toBeNull()
    expect(project.boards.get(project.mainBoardId)).toBeTruthy()
    project.navigation.trashPin(pin.id, pin.revision)
    expect(project.navigation.state().pins).toEqual([])
    expect(project.boards.get(board.id).title).toBe('Cash')
  })

  it('refuses undo after another edit, and a page move still resolves the same page', () => {
    const section = project.navigation.addSection(null, 'Season')
    const renamed = project.navigation.setLabel(section.id, section.revision, 'Season 2')
    project.navigation.setLabel(section.id, renamed.revision, 'Season 3')
    expect(() => project.navigation.undo(renamed.undo)).toThrow(NAV_CONFLICT)
    const first = project.collections.create({ title: 'Chapter 1', placeholderCount: 1 })
    const second = project.collections.create({ title: 'Chapter 2', placeholderCount: 0 })
    const pageId = first.pageIds[0]!
    const entry = project.navigation.addEntry({
      parentId: null,
      destination: { kind: 'page', collectionId: first.id, pageId }
    })
    project.collections.movePages([pageId], second.id, null)
    const prepared = project.navigation.prepare(
      project.navigation.state().nodes.find((node) => node.id === entry.id)?.destination
    )
    expect(prepared.ok).toBe(true)
    expect(prepared.destination).toMatchObject({ kind: 'page', pageId, collectionId: second.id })
  })

  it('copies a contents card without creating a second contents list', () => {
    const card = project.navigation.placeCard(project.mainBoardId, { x: 12, y: 12 }, 'compact')
    const again = project.navigation.placeCard(project.mainBoardId, { x: 40, y: 40 }, 'expanded')
    const tocId = project.navigation.ensure().id
    const rows = project.connection
      .prepare("SELECT data FROM board_objects WHERE type = 'toc'")
      .all() as { data: string }[]
    expect(rows).toHaveLength(2)
    expect(rows.every((row) => String(row.data).includes(tocId))).toBe(true)
    expect(card.id).not.toBe(again.id)
    project.objects.delete([card.id])
    expect(project.navigation.ensure().id).toBe(tocId)
    expect(project.connection.prepare('SELECT count(*) AS n FROM master_toc').get()).toMatchObject({
      n: 1
    })
  })

  it('does not put pins or the master contents list in a collection package', async () => {
    const created = project.collections.create({ title: 'Chapter', placeholderCount: 1 })
    project.navigation.addPin({
      destination: { kind: 'collection', collectionId: created.id },
      labelMode: 'custom',
      customLabel: 'Secret pin label'
    })
    project.navigation.addSection(null, 'Secret section')
    const destination = join(dir, 'chapter.cwcollection.zip')
    await exportCollectionPackage({
      project,
      collectionId: created.id,
      destination,
      includeComments: false
    })
    const names = await listComicArchive(destination)
    const extracted = await extractComicEntries(destination, names, join(dir, 'unpacked'))
    const manifest = readFileSync(extracted.get('manifest.json')!, 'utf8')
    expect(manifest).not.toMatch(/Secret pin label|Secret section|master_toc/)
  })

  it('keeps navigation rows in a database snapshot and does not add asset files', async () => {
    const before = project.db.select().from(assets).all().length
    const board = project.boards.create(project.mainBoardId, 'Sheet')
    project.navigation.addEntry({
      parentId: null,
      destination: { kind: 'board', boardId: board.id }
    })
    project.navigation.createAnchor({
      boardId: project.mainBoardId,
      name: 'Here',
      mode: 'fixed_point',
      x: 4,
      y: 8
    })
    project.navigation.addPin({ destination: { kind: 'board', boardId: board.id } })
    expect(project.db.select().from(assets).all()).toHaveLength(before)
    const snapshot = join(dir, 'snapshot.db')
    await project.connection.backup(snapshot)
    const copy = new Database(snapshot, { readonly: true })
    try {
      expect((copy.prepare('SELECT count(*) AS n FROM master_toc').get() as { n: number }).n).toBe(
        1
      )
      expect((copy.prepare('SELECT count(*) AS n FROM nav_anchors').get() as { n: number }).n).toBe(
        1
      )
      expect((copy.prepare('SELECT count(*) AS n FROM nav_pins').get() as { n: number }).n).toBe(1)
    } finally {
      copy.close()
    }
  })

  it('lists a thousand entries without writing asset bytes', () => {
    const started = Date.now()
    for (let index = 0; index < 1000; index += 1) {
      project.navigation.addSection(null, `Section ${index}`)
    }
    const state = project.navigation.state()
    expect(state.nodes).toHaveLength(1000)
    expect(Date.now() - started).toBeLessThan(20000)
    expect(project.db.select().from(assets).all()).toHaveLength(0)
  })

  it('opens an older project and then creates the contents list', async () => {
    project.close()
    const oldMigrations = join(dir, 'before-m10')
    cpSync(migrations, oldMigrations, { recursive: true })
    const journalPath = join(oldMigrations, 'meta', '_journal.json')
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { tag: string }[] }
    journal.entries = journal.entries.filter(
      (entry) =>
        entry.tag !== '0009_linked_navigation' &&
        entry.tag !== '0010_artwork_annotations' &&
        entry.tag !== '0011_annotation_tags'
    )
    writeFileSync(journalPath, JSON.stringify(journal))
    const legacy = Project.create(dir, 'Legacy', oldMigrations)
    const note = legacy.notes.create({ boardId: legacy.mainBoardId, at: { x: 1, y: 1 } })
    legacy.close()
    const current = await Project.open(join(dir, 'Legacy.cwproj'), migrations, {
      vaultFor: () => join(dir, 'vault')
    })
    project = current
    expect(
      current.boards.get(current.mainBoardId).objects.some((object) => object.id === note.id)
    ).toBe(true)
    expect(current.navigation.state().nodes).toEqual([])
    expect(current.navigation.ensure().title).toBe('Master Contents')
  })

  it('follows a note heading through a rename and a deletion without matching its text', () => {
    const headingId = '44444444-4444-4444-8444-444444444444'
    const heading = (text: string) => ({
      schemaVersion: 1 as const,
      doc: {
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 1, headingId },
            content: text ? [{ type: 'text', text }] : []
          }
        ]
      }
    })
    const note = project.notes.create({
      boardId: project.mainBoardId,
      at: { x: 12, y: 34 },
      content: heading('Cold open')
    })
    const before = project.boards
      .get(project.mainBoardId)
      .objects.find((item) => item.id === note.id)
    const entry = project.navigation.addEntry({
      parentId: null,
      destination: {
        kind: 'heading',
        boardId: project.mainBoardId,
        objectId: note.id,
        headingId
      }
    })
    expect(project.navigation.state().nodes[0]).toMatchObject({
      label: 'Cold open',
      available: true
    })
    const renamed = project.notes.saveContent({
      id: note.id,
      baseRevision: note.revision,
      content: heading('Renamed')
    })
    expect(renamed.ok).toBe(true)
    if (!renamed.ok) return
    expect(project.navigation.state().nodes[0]?.label).toBe('Renamed')
    project.navigation.setLabel(entry.id, entry.revision, 'Keep mine')
    const again = project.notes.saveContent({
      id: note.id,
      baseRevision: renamed.revision,
      content: heading('Renamed again')
    })
    expect(again.ok).toBe(true)
    if (!again.ok) return
    expect(project.navigation.state().nodes.find((node) => node.id === entry.id)?.label).toBe(
      'Keep mine'
    )
    const cleared = project.notes.saveContent({
      id: note.id,
      baseRevision: again.revision,
      content: { schemaVersion: 1, doc: { type: 'doc', content: [{ type: 'paragraph' }] } }
    })
    expect(cleared.ok).toBe(true)
    const gone = project.navigation.state().nodes.find((node) => node.id === entry.id)
    expect(gone?.available).toBe(false)
    expect(gone?.label).toBe('Keep mine')
    const after = project.boards
      .get(project.mainBoardId)
      .objects.find((item) => item.id === note.id)
    expect(after).toMatchObject({ x: before?.x, y: before?.y })
    expect(JSON.stringify(after?.data)).not.toContain(headingId)
  })

  it('keeps contents, anchors, and pins through a project restore', async () => {
    const section = project.navigation.addSection(null, 'Kept')
    const anchor = project.navigation.createAnchor({
      boardId: project.mainBoardId,
      name: 'Door',
      mode: 'fixed_point',
      x: 3,
      y: 4
    })
    const pin = project.navigation.addPin({
      destination: { kind: 'board', boardId: project.mainBoardId }
    })
    const vault = join(dir, 'vault')
    const manifest = await createRecoveryPoint({
      sqlite: project.connection,
      projectPath: project.path,
      projectId: project.id,
      projectName: 'Navigation',
      vaultRoot: vault,
      kind: 'manual'
    })
    const restored = await restoreProject({
      vaultRoot: vault,
      manifest,
      parentDir: dir,
      name: 'Restored',
      migrationsFolder: migrations,
      vaultFor: () => join(dir, 'vault-restored')
    })
    const opened = await Project.open(restored.path, migrations, {
      vaultFor: () => join(dir, 'vault-restored')
    })
    const state = opened.navigation.state()
    expect(state.nodes.map((node) => node.id)).toContain(section.id)
    expect(state.anchors.map((item) => item.id)).toContain(anchor.id)
    expect(state.pins.map((item) => item.id)).toContain(pin.id)
    opened.close()
  })

  it('does not change the reader resume while preparing a collection link', () => {
    const created = project.collections.create({ title: 'Chapter', placeholderCount: 2 })
    project.collections.touchReader(created.id, {
      pageId: created.pageIds[1]!,
      layout: 'spread',
      zoom: 2.5,
      x: 9,
      y: 4
    })
    const before = project.collections.reader(created.id).resume
    project.navigation.prepare({ kind: 'collection', collectionId: created.id })
    project.navigation.addPin({ destination: { kind: 'collection', collectionId: created.id } })
    const after = project.collections.reader(created.id).resume
    expect(after).toEqual(before)
  })
})
