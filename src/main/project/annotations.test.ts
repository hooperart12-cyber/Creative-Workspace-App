import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ANNOTATION_CONFLICT } from './annotations'
import { Project } from './project'
import { aspectWarning, cardPointToSource, parseGeometry, sourceToCard } from '@shared/annotations'
import { assets, stackSlides } from '../db/schema'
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
})
