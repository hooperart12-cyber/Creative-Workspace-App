import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ANNOTATION_CONFLICT } from './annotations'
import { flattenAnnotatedPng } from './annotationFlatten'
import { createRecoveryPoint } from './backup'
import { Project } from './project'
import { restoreProject } from './restore'
import {
  aspectWarning,
  cardPointToSource,
  letterboxPoint,
  nudge,
  parseGeometry,
  resizeGeometry,
  sourceToCard
} from '@shared/annotations'
import { defaultComment } from '@shared/comments'
import { assets, collections, stackSlides } from '../db/schema'
import { eq } from 'drizzle-orm'

const migrations = resolve('drizzle')
let dir: string
let project: Project

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cw-m11-'))
  project = Project.create(dir, 'Marks', migrations)
})
afterEach(() => {
  try {
    project?.close()
  } catch {
    // closed by a test
  }
  rmSync(dir, { recursive: true, force: true })
})

describe('annotation geometry', () => {
  it('round-trips a point on a cropped card', () => {
    const image = { width: 200, height: 100 }
    const card = { width: 80, height: 40 }
    const crop = { x: 50, y: 10, w: 100, h: 50 }
    const source = cardPointToSource(40, 20, card, image, crop)
    expect(source).toEqual({ u: 0.5, v: 0.35 })
    expect(sourceToCard(0.5, 0.35, card, image, crop)).toEqual({ x: 40, y: 20 })
  })

  it('rejects a freehand path that is not finite', () => {
    expect(
      parseGeometry('highlight_freehand', {
        points: [
          { u: 0, v: 0 },
          { u: Number.NaN, v: 1 }
        ]
      })
    ).toBeNull()
  })

  it('puts a rotated non-square card back on the same artwork point', () => {
    const card = { width: 180, height: 80 }
    const image = { width: 320, height: 100 }
    const local = cardPointToSource(90, 20, card, image, null)
    expect(local).toEqual({ u: 0.5, v: 0.25 })
    const rad = (40 * Math.PI) / 180
    const world = {
      x: 90 * Math.cos(rad) - 20 * Math.sin(rad),
      y: 90 * Math.sin(rad) + 20 * Math.cos(rad)
    }
    const back = cardPointToSource(
      world.x * Math.cos(rad) + world.y * Math.sin(rad),
      -world.x * Math.sin(rad) + world.y * Math.cos(rad),
      card,
      image,
      null
    )
    expect(back?.u).toBeCloseTo(0.5)
    expect(back?.v).toBeCloseTo(0.25)
    expect(sourceToCard(0.95, 0.95, card, image, { x: 0, y: 0, w: 40, h: 20 })).toBeNull()
    expect(
      resizeGeometry({ x: 0.1, y: 0.2, w: 0.2, h: 0.3, rotation: 4 }, 0.05, -0.05)
    ).toMatchObject({
      x: 0.1,
      y: 0.2,
      w: 0.25,
      h: 0.25,
      rotation: 4
    })
  })

  it('ignores a click on the empty margin of a letterboxed picture', () => {
    const box = { width: 200, height: 100 }
    const image = { width: 100, height: 100 }
    expect(letterboxPoint(10, 50, box, image)).toBeNull()
    expect(letterboxPoint(100, 50, box, image)).toEqual({ u: 0.5, v: 0.5 })
  })

  it('moves a rectangle without changing its size', () => {
    const moved = nudge({ x: 0.1, y: 0.2, w: 0.3, h: 0.4, rotation: 12 }, 0.05, -0.02)
    expect(moved).toMatchObject({ w: 0.3, h: 0.4, rotation: 12 })
    if ('x' in moved) {
      expect(moved.x).toBeCloseTo(0.15)
      expect(moved.y).toBeCloseTo(0.18)
    }
  })

  it('warns when two versions have different proportions', () => {
    expect(aspectWarning({ width: 100, height: 100 }, { width: 200, height: 50 })).toBeTruthy()
    expect(aspectWarning({ width: 100, height: 50 }, { width: 200, height: 100 })).toBeNull()
  })
})

describe('annotation records', () => {
  it('keeps marks on one image card and leaves the asset bytes alone', async () => {
    const png = join(dir, 'face.png')
    writeFileSync(
      png,
      await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } })
        .png()
        .toBuffer()
    )
    const before = createHash('sha256').update(readFileSync(png)).digest('hex')
    const asset = await project.assets.importFile(png)
    const [first, second] = project.objects.createImages({
      boardId: project.mainBoardId,
      assetIds: [asset.id, asset.id],
      center: { x: 40, y: 40 }
    })
    const created = project.annotations.create({
      owner: { kind: 'appearance', objectId: first },
      type: 'rectangle',
      geometry: { x: 0.1, y: 0.2, w: 0.3, h: 0.4, rotation: 0 }
    })
    expect(project.annotations.state({ kind: 'appearance', objectId: first }).marks).toHaveLength(1)
    expect(project.annotations.state({ kind: 'appearance', objectId: second }).marks).toHaveLength(
      0
    )
    const stored = project.db.select().from(assets).all()[0]
    expect(stored?.sha256).toBe(asset.sha256)
    expect(createHash('sha256').update(readFileSync(png)).digest('hex')).toBe(before)
    const updated = project.annotations.update(created.id, created.revision, {
      geometry: { x: 0.2, y: 0.2, w: 0.3, h: 0.4, rotation: 15 }
    })
    expect(() => project.annotations.undo(created.undo)).toThrow(ANNOTATION_CONFLICT)
    project.annotations.undo(updated.undo)
    const mark = project.annotations.state({ kind: 'appearance', objectId: first }).marks[0]
    expect(mark?.geometry).toMatchObject({ x: 0.1, rotation: 0 })
  })

  it('does not copy marks onto a new slide until asked', async () => {
    const png = join(dir, 'slide.png')
    writeFileSync(
      png,
      await sharp({ create: { width: 6, height: 4, channels: 3, background: 'blue' } })
        .png()
        .toBuffer()
    )
    const asset = await project.assets.importFile(png)
    const stack = project.stacks.createFromAssets(project.mainBoardId, [asset.id], { x: 10, y: 10 })
    const added = project.stacks.add({
      stackId: stack.stackId,
      assetIds: [asset.id],
      expectedRevision: stack.revision,
      mode: 'copy'
    })
    const slides = project.db
      .select()
      .from(stackSlides)
      .where(eq(stackSlides.stackId, stack.stackId))
      .all()
    const first = slides?.[0]
    const second = slides?.[1]
    expect(first && second).toBeTruthy()
    project.annotations.create({
      owner: { kind: 'slide', slideId: first!.id },
      type: 'ellipse',
      geometry: { x: 0.2, y: 0.2, w: 0.2, h: 0.2, rotation: 0 }
    })
    expect(project.annotations.state({ kind: 'slide', slideId: second!.id }).marks).toHaveLength(0)
    const copied = project.annotations.copyTo(
      [project.annotations.state({ kind: 'slide', slideId: first!.id }).marks[0]!.id],
      { kind: 'slide', slideId: second!.id }
    )
    expect(copied.created).toHaveLength(1)
    expect(project.annotations.state({ kind: 'slide', slideId: first!.id }).marks).toHaveLength(1)
    expect(project.annotations.state({ kind: 'slide', slideId: second!.id }).marks).toHaveLength(1)
    expect(added.revision).toBeGreaterThanOrEqual(stack.revision)
  })

  it('keeps two page versions of the same file separate and does not move the reader', async () => {
    const png = join(dir, 'page.png')
    writeFileSync(
      png,
      await sharp({ create: { width: 10, height: 8, channels: 3, background: 'white' } })
        .png()
        .toBuffer()
    )
    const asset = await project.assets.importFile(png)
    const collection = project.collections.create({ title: 'Chapter', placeholderCount: 1 })
    const page = project.collections.pages(collection.id)[0]!
    const first = project.collections.addVersion(page.id, { assetId: asset.id, name: 'Sketch' })
    const second = project.collections.addVersion(page.id, { assetId: asset.id, name: 'Ink' })
    const displayed = project.collections.pages(collection.id)[0]?.displayedVersionId
    project.collections.touchReader(collection.id, {
      pageId: page.id,
      layout: 'single',
      zoom: 1.5,
      x: 12,
      y: 8
    })
    project.annotations.create({
      owner: { kind: 'page_version', versionId: first.id },
      type: 'rectangle',
      geometry: { x: 0.1, y: 0.1, w: 0.2, h: 0.2, rotation: 0 },
      text: 'Jaw line'
    })
    expect(
      project.annotations.state({ kind: 'page_version', versionId: second.id }).marks
    ).toHaveLength(0)
    project.annotations.setVersionLineage(second.id, first.id, 'Stronger turn')
    expect(project.collections.pages(collection.id)[0]?.displayedVersionId).toBe(displayed)
    const saved = project.db.select().from(collections).all()[0]
    expect(saved?.readerZoom).toBe(1.5)
    expect(saved?.readerX).toBe(12)
    const hits = project.search.search('Jaw line')
    expect(hits.some((hit) => hit.kind === 'annotation')).toBe(true)
  })

  it('draws a flattened copy and leaves the asset file unchanged', async () => {
    const png = join(dir, 'flat.png')
    const bytes = await sharp({
      create: { width: 20, height: 20, channels: 3, background: 'white' }
    })
      .png()
      .toBuffer()
    writeFileSync(png, bytes)
    const before = createHash('sha256').update(readFileSync(png)).digest('hex')
    const made = await flattenAnnotatedPng({
      source: bytes,
      width: 20,
      height: 20,
      crop: null,
      marks: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          owner: { kind: 'appearance', objectId: '00000000-0000-4000-8000-000000000002' },
          layerId: '00000000-0000-4000-8000-000000000003',
          type: 'rectangle',
          geometry: { x: 0, y: 0, w: 1, h: 1, rotation: 0 },
          style: { stroke: '#ff0000', fill: '#ff0000', opacity: 1, width: 0.02, fontSize: 0.06 },
          text: '',
          status: 'open',
          label: '',
          revision: 0,
          updatedAt: 0
        }
      ]
    })
    const pixel = await sharp(made).ensureAlpha().raw().toBuffer()
    expect(pixel[1]).toBeLessThan(200)
    expect(createHash('sha256').update(readFileSync(png)).digest('hex')).toBe(before)
  })

  it('restores marks from a recovery point by the same id', async () => {
    const png = join(dir, 'keep.png')
    writeFileSync(
      png,
      await sharp({ create: { width: 4, height: 4, channels: 3, background: 'black' } })
        .png()
        .toBuffer()
    )
    const asset = await project.assets.importFile(png)
    const [objectId] = project.objects.createImages({
      boardId: project.mainBoardId,
      assetIds: [asset.id],
      center: { x: 10, y: 10 }
    })
    const created = project.annotations.create({
      owner: { kind: 'appearance', objectId },
      type: 'text',
      geometry: { x: 0.1, y: 0.1, w: 0.4, h: 0.2, rotation: 0 },
      text: 'Keep this note'
    })
    const ink = project.annotations.addLayer({ kind: 'appearance', objectId }, 'Ink')
    const second = project.annotations.create({
      owner: { kind: 'appearance', objectId },
      layerId: ink.id,
      type: 'rectangle',
      geometry: { x: 0.5, y: 0.5, w: 0.1, h: 0.1, rotation: 0 },
      text: 'Second'
    })
    const thread = project.relations.createComment(
      project.mainBoardId,
      { x: 4, y: 4 },
      defaultComment({ x: 4, y: 4 }),
      'Linked note'
    )
    project.annotations.linkThread(created.id, 'm8_comment', thread.id)
    const vault = join(dir, 'vault')
    const manifest = await createRecoveryPoint({
      sqlite: project.connection,
      projectPath: project.path,
      projectId: project.id,
      projectName: 'Marks',
      vaultRoot: vault,
      kind: 'manual'
    })
    project.annotations.trash(created.id, created.revision)
    const restored = await restoreProject({
      vaultRoot: vault,
      manifest,
      parentDir: dir,
      name: 'Restored marks',
      migrationsFolder: migrations,
      vaultFor: () => join(dir, 'vault-2')
    })
    const copy = await Project.open(restored.path, migrations)
    const state = copy.annotations.state({ kind: 'appearance', objectId: objectId! })
    expect(state.marks.map((mark) => mark.id)).toEqual(
      expect.arrayContaining([created.id, second.id])
    )
    expect(state.marks.find((mark) => mark.id === created.id)?.text).toBe('Keep this note')
    expect(state.layers.map((layer) => layer.name)).toContain('Ink')
    expect(state.threads).toEqual([
      expect.objectContaining({ annotationId: created.id, threadId: thread.id, available: true })
    ])
    copy.close()
  })

  it('lists a thousand marks without loading every image', async () => {
    const png = join(dir, 'many.png')
    writeFileSync(
      png,
      await sharp({ create: { width: 2, height: 2, channels: 3, background: 'blue' } })
        .png()
        .toBuffer()
    )
    const asset = await project.assets.importFile(png)
    const [objectId] = project.objects.createImages({
      boardId: project.mainBoardId,
      assetIds: [asset.id],
      center: { x: 4, y: 4 }
    })
    const started = Date.now()
    for (let index = 0; index < 1000; index += 1) {
      project.annotations.create({
        owner: { kind: 'appearance', objectId },
        type: 'rectangle',
        geometry: { x: 0.1, y: 0.1, w: 0.05, h: 0.05, rotation: 0 },
        text: `Mark ${index}`
      })
    }
    const listed = project.annotations.state({ kind: 'appearance', objectId })
    expect(listed.marks).toHaveLength(1000)
    // Windows CI inserted these in about 26s. The canvas frame is measured in Playwright.
    expect(Date.now() - started).toBeLessThan(45000)
  }, 60000)

  it('keeps a mark tag on that mark and off the asset and a second card', async () => {
    const png = join(dir, 'tagged.png')
    writeFileSync(
      png,
      await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } })
        .png()
        .toBuffer()
    )
    const asset = await project.assets.importFile(png)
    const [first, second] = project.objects.createImages({
      boardId: project.mainBoardId,
      assetIds: [asset.id, asset.id],
      center: { x: 10, y: 10 }
    })
    const mark = project.annotations.create({
      owner: { kind: 'appearance', objectId: first! },
      type: 'text',
      geometry: { x: 0.1, y: 0.1, w: 0.3, h: 0.2, rotation: 0 },
      text: 'Tagged note'
    })
    const tag = project.tags.createReusable('Gaze')
    project.tags.assign(tag.id, { type: 'annotation', id: mark.id })
    expect(
      project.tags.pillsFor('annotation', mark.id, null, false).map((item) => item.name)
    ).toEqual(['Gaze'])
    expect(project.tags.pillsFor('asset', asset.id, null, false)).toEqual([])
    expect(
      project.tags.pillsFor('object', second!, asset.id, true).map((item) => item.name)
    ).not.toContain('Gaze')
  })
})
