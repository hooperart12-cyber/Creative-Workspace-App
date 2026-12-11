import { createHash } from 'node:crypto'
import {
  createWriteStream,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import { ZipFile } from 'yazl'
import { pipeline } from 'node:stream/promises'
import { afterEach, describe, expect, it } from 'vitest'
import { defaultComment } from '@shared/comments'
import { defaultConnection, parseConnection } from '@shared/connections'
import { parseDestination } from '@shared/destinations'
import { eq } from 'drizzle-orm'
import { taggings } from '../db/schema'
import { exportBoardPackage, importBoardPackage } from './boardPackage'
import { Project } from './project'
import { extractZip } from './projectZip'

const migrations = resolve('drizzle')

describe('board packages', () => {
  const dirs: string[] = []
  afterEach(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
    dirs.length = 0
  })

  async function project(name: string): Promise<Project> {
    const dir = mkdtempSync(join(tmpdir(), 'cw-board-'))
    dirs.push(dir)
    return Project.create(dir, name, migrations)
  }

  it('round-trips a board and keeps an outside link unresolved in a new project', async () => {
    const source = await project('Source')
    const png = await sharp({
      create: { width: 8, height: 6, channels: 3, background: 'red' }
    })
      .png()
      .toBuffer()
    const asset = await source.assets.importBytes('red.png', png)
    const board = source.mainBoardId
    const other = source.boards.create(board, 'Elsewhere')
    const [imageId] = source.objects.createImages({
      boardId: board,
      assetIds: [asset.id],
      center: { x: 120, y: 80 }
    })
    const connection = defaultConnection({ x: 10, y: 10 }, { x: 200, y: 80 })
    connection.end.attachment = {
      kind: 'object',
      id: imageId,
      placement: 'auto',
      pin: null,
      missing: false,
      userHeld: false
    }
    connection.label = { text: 'allies', t: 0.4, offset: 8 }
    source.relations.createConnection(board, connection.start, connection.end, connection)
    const comment = defaultComment({ x: 30, y: 30 })
    comment.anchor = {
      ...comment.anchor,
      scope: 'object',
      targetId: imageId,
      detached: 'none'
    }
    const thread = source.relations.createComment(board, { x: 30, y: 30 }, comment, 'Hold this')
    source.relations.addReply(thread.id, thread.revision, 'And this')
    source.relations.createLink(
      board,
      { x: 300, y: 40 },
      {
        version: 1,
        title: 'Elsewhere',
        description: '',
        layout: 'compact',
        destination: { kind: 'board', boardId: other.id, title: 'Elsewhere' }
      }
    )
    const tag = source.tags.createReusable('Hero')
    source.tags.assign(tag.id, { type: 'object', id: imageId })
    const zip = join(dirs[0], 'board.zip')
    await exportBoardPackage({
      project: source,
      boardId: board,
      destination: zip,
      includeComments: false
    })
    const quiet = await project('Quiet')
    const imported = await importBoardPackage({
      project: quiet,
      zipPath: zip,
      parentBoardId: quiet.mainBoardId
    })
    const detail = quiet.relations.decorate(quiet.boards.get(imported.boardId).objects)
    expect(detail.some((object) => object.type === 'comment')).toBe(false)
    const image = detail.find((object) => object.type === 'image')
    const line = detail.find((object) => object.type === 'connection')
    const link = detail.find((object) => object.type === 'link')
    expect(image?.asset?.sha256).toBe(asset.sha256)
    expect(image?.id).not.toBe(imageId)
    const data = parseConnection(line?.data)
    expect(data?.label?.text).toBe('allies')
    expect(data?.end.attachment?.id).toBe(image?.id)
    expect(data?.end.attachment?.missing).toBe(false)
    expect(parseDestination(link?.data.destination)).toMatchObject({
      kind: 'board',
      boardId: other.id,
      title: 'Elsewhere'
    })
    expect(quiet.relations.integrity().some((issue) => issue.id === link?.id)).toBe(true)
    expect(
      quiet.db.select().from(taggings).where(eq(taggings.targetId, image!.id)).all().length
    ).toBe(1)
    const before = quiet.boards.get(quiet.mainBoardId).objects.length
    await expect(
      importBoardPackage({
        project: quiet,
        zipPath: await badArchive(dirs[1]),
        parentBoardId: quiet.mainBoardId
      })
    ).rejects.toThrow()
    expect(quiet.boards.get(quiet.mainBoardId).objects.length).toBe(before)
    source.close()
    quiet.close()
  })

  it('keeps comments when asked and resolves a link that still exists', async () => {
    const source = await project('Source')
    const board = source.mainBoardId
    const other = source.boards.create(board, 'Elsewhere')
    const comment = defaultComment({ x: 12, y: 12 })
    source.relations.createComment(board, { x: 12, y: 12 }, comment, 'Note')
    source.relations.createLink(
      board,
      { x: 40, y: 40 },
      {
        version: 1,
        title: 'Elsewhere',
        description: '',
        layout: 'compact',
        destination: { kind: 'board', boardId: other.id, title: 'Elsewhere' }
      }
    )
    const zip = join(dirs[0], 'with-comments.zip')
    await exportBoardPackage({
      project: source,
      boardId: board,
      destination: zip,
      includeComments: true
    })
    const same = await importBoardPackage({
      project: source,
      zipPath: zip,
      parentBoardId: board
    })
    const detail = source.relations.decorate(source.boards.get(same.boardId).objects)
    const thread = detail.find((object) => object.type === 'comment')
    const link = detail.find((object) => object.type === 'link')
    expect(thread?.messages?.map((message) => message.body)).toEqual(['Note'])
    expect(source.relations.integrity().some((issue) => issue.id === link?.id)).toBe(false)
    expect(
      parseDestination(link?.data.destination)?.kind === 'board' &&
        (parseDestination(link?.data.destination) as { boardId: string }).boardId
    ).toBe(other.id)
    source.close()
  })

  it('keeps one master contents list and remaps an in-scope anchor', async () => {
    const source = await project('Source')
    const png = await sharp({
      create: { width: 4, height: 4, channels: 3, background: 'blue' }
    })
      .png()
      .toBuffer()
    const asset = await source.assets.importBytes('blue.png', png)
    const board = source.mainBoardId
    const [imageId] = source.objects.createImages({
      boardId: board,
      assetIds: [asset.id],
      center: { x: 20, y: 20 }
    })
    const original = source.boards.get(board).objects.find((object) => object.id === imageId)
    const master = source.navigation.ensure()
    source.navigation.placeCard(board, { x: 30, y: 30 }, 'compact')
    const anchor = source.navigation.createAnchor({
      boardId: board,
      name: 'Door',
      mode: 'fixed_point',
      x: 8,
      y: 9
    })
    const chapter = source.collections.create({ title: 'Chapter', placeholderCount: 1 })
    source.relations.createLink(
      board,
      { x: 40, y: 40 },
      {
        version: 1,
        title: 'Door',
        description: '',
        layout: 'compact',
        destination: { kind: 'anchor', anchorId: anchor.id, boardId: board }
      }
    )
    source.relations.createLink(
      board,
      { x: 60, y: 60 },
      {
        version: 1,
        title: 'Chapter',
        description: '',
        layout: 'compact',
        destination: { kind: 'collection', collectionId: chapter.id }
      }
    )
    source.navigation.addPin({ destination: { kind: 'board', boardId: board } })
    const zip = join(dirs[0]!, 'nav.zip')
    await exportBoardPackage({
      project: source,
      boardId: board,
      destination: zip,
      includeComments: false
    })
    const dest = await project('Dest')
    const local = dest.navigation.ensure()
    const first = await importBoardPackage({
      project: dest,
      zipPath: zip,
      parentBoardId: dest.mainBoardId
    })
    await importBoardPackage({
      project: dest,
      zipPath: zip,
      parentBoardId: dest.mainBoardId
    })
    const contents = dest.connection.prepare('SELECT COUNT(*) AS n FROM master_toc').get() as {
      n: number
    }
    const stored = dest.connection.prepare('SELECT COUNT(*) AS n FROM assets').get() as {
      n: number
    }
    expect(contents.n).toBe(1)
    expect(stored.n).toBe(1)
    expect(master.id).not.toBe(local.id)
    const imported = dest.boards.get(first.boardId)
    const card = imported.objects.find((object) => object.type === 'toc')
    expect(card?.data).toMatchObject({ masterTocId: master.id })
    const copied = dest.navigation.state().anchors.find((item) => item.name === 'Door')
    expect(copied?.id).not.toBe(anchor.id)
    const links = imported.objects.filter((object) => object.type === 'link')
    const door = links.find(
      (object) => parseDestination(object.data.destination)?.kind === 'anchor'
    )
    const outside = links.find(
      (object) => parseDestination(object.data.destination)?.kind === 'collection'
    )
    expect(parseDestination(door?.data.destination)).toMatchObject({
      kind: 'anchor',
      anchorId: copied?.id
    })
    expect(parseDestination(outside?.data.destination)).toMatchObject({
      kind: 'collection',
      collectionId: chapter.id
    })
    expect(dest.navigation.prepare(outside?.data.destination).ok).toBe(false)
    expect(dest.navigation.prepare({ kind: 'toc', tocId: master.id }).ok).toBe(false)
    const image = imported.objects.find((object) => object.type === 'image')
    expect(image).toMatchObject({ x: original?.x, y: original?.y })
    expect(source.boards.get(board).objects.some((object) => object.id === imageId)).toBe(true)
    expect(dest.navigation.state().pins).toEqual([])
    expect(dest.navigation.state().nodes).toEqual([])
    source.close()
    dest.close()
  })

  it('copies marks only when the package asks for them, and gives them new ids', async () => {
    const source = await project('Marked')
    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: 'blue' }
    })
      .png()
      .toBuffer()
    const asset = await source.assets.importBytes('blue.png', png)
    const [imageId] = source.objects.createImages({
      boardId: source.mainBoardId,
      assetIds: [asset.id],
      center: { x: 20, y: 20 }
    })
    source.annotations.create({
      owner: { kind: 'appearance', objectId: imageId },
      type: 'ellipse',
      geometry: { x: 0.2, y: 0.2, w: 0.3, h: 0.3, rotation: 0 },
      text: 'Gaze'
    })
    const plain = join(source.path, 'plain.zip')
    const marked = join(source.path, 'marked.zip')
    await exportBoardPackage({
      project: source,
      boardId: source.mainBoardId,
      destination: plain,
      includeComments: false,
      includeAnnotations: false
    })
    await exportBoardPackage({
      project: source,
      boardId: source.mainBoardId,
      destination: marked,
      includeComments: false,
      includeAnnotations: true
    })
    const without = await project('Without')
    const withMarks = await project('With')
    const plainBoard = await importBoardPackage({
      project: without,
      zipPath: plain,
      parentBoardId: without.mainBoardId
    })
    const markedBoard = await importBoardPackage({
      project: withMarks,
      zipPath: marked,
      parentBoardId: withMarks.mainBoardId
    })
    const plainImage = without.boards
      .get(plainBoard.boardId)
      .objects.find((item) => item.type === 'image')
    const markedImage = withMarks.boards
      .get(markedBoard.boardId)
      .objects.find((item) => item.type === 'image')
    expect(
      without.annotations.state({ kind: 'appearance', objectId: plainImage!.id }).marks
    ).toHaveLength(0)
    const copied = withMarks.annotations.state({
      kind: 'appearance',
      objectId: markedImage!.id
    }).marks
    expect(copied).toHaveLength(1)
    expect(copied[0]?.text).toBe('Gaze')
    expect(copied[0]?.id).not.toBe(
      source.annotations.state({ kind: 'appearance', objectId: imageId }).marks[0]?.id
    )
    source.close()
    without.close()
    withMarks.close()
  })

  it('keeps an outside comment id and reports it, and remaps one that traveled with the board', async () => {
    const source = await project('Threads')
    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: 'green' }
    })
      .png()
      .toBuffer()
    const asset = await source.assets.importBytes('green.png', png)
    const [imageId] = source.objects.createImages({
      boardId: source.mainBoardId,
      assetIds: [asset.id],
      center: { x: 12, y: 12 }
    })
    const mark = source.annotations.create({
      owner: { kind: 'appearance', objectId: imageId },
      type: 'text',
      geometry: { x: 0.2, y: 0.2, w: 0.2, h: 0.2, rotation: 0 },
      text: 'Gaze'
    })
    const comment = defaultComment({ x: 8, y: 8 })
    const thread = source.relations.createComment(
      source.mainBoardId,
      { x: 8, y: 8 },
      comment,
      'Gaze'
    )
    source.annotations.linkThread(mark.id, 'm8_comment', thread.id)
    const outside = join(source.path, 'outside.zip')
    const inside = join(source.path, 'inside.zip')
    await exportBoardPackage({
      project: source,
      boardId: source.mainBoardId,
      destination: outside,
      includeComments: false,
      includeAnnotations: true
    })
    await exportBoardPackage({
      project: source,
      boardId: source.mainBoardId,
      destination: inside,
      includeComments: true,
      includeAnnotations: true
    })
    const dest = await project('Thread dest')
    const decoy = dest.relations.createComment(
      dest.mainBoardId,
      { x: 1, y: 1 },
      defaultComment({ x: 1, y: 1 }),
      'Gaze'
    )
    const missing = await importBoardPackage({
      project: dest,
      zipPath: outside,
      parentBoardId: dest.mainBoardId
    })
    const image = dest.boards.get(missing.boardId).objects.find((item) => item.type === 'image')
    const state = dest.annotations.state({ kind: 'appearance', objectId: image!.id })
    expect(state.threads[0]?.threadId).toBe(thread.id)
    expect(state.threads[0]?.threadId).not.toBe(decoy.id)
    expect(missing.unresolved).toContain('A mark links to a comment that is not in this package.')
    const other = await project('Thread inside')
    const present = await importBoardPackage({
      project: other,
      zipPath: inside,
      parentBoardId: other.mainBoardId
    })
    const copiedImage = other.boards
      .get(present.boardId)
      .objects.find((item) => item.type === 'image')
    const copiedComment = other.boards
      .get(present.boardId)
      .objects.find((item) => item.type === 'comment')
    const copied = other.annotations.state({ kind: 'appearance', objectId: copiedImage!.id })
    expect(present.unresolved).toEqual([])
    expect(copied.threads[0]?.threadId).toBe(copiedComment?.id)
    expect(copied.threads[0]?.threadId).not.toBe(thread.id)
    const legacy = await packageWithoutThreadField(inside, source.path)
    const legacyProject = await project('Legacy')
    const legacyBoard = await importBoardPackage({
      project: legacyProject,
      zipPath: legacy,
      parentBoardId: legacyProject.mainBoardId
    })
    const legacyImage = legacyProject.boards
      .get(legacyBoard.boardId)
      .objects.find((item) => item.type === 'image')
    const legacyState = legacyProject.annotations.state({
      kind: 'appearance',
      objectId: legacyImage!.id
    })
    expect(legacyState.marks).toHaveLength(1)
    expect(legacyState.threads).toHaveLength(0)
    expect(legacyBoard.unresolved).toEqual([])
    source.close()
    dest.close()
    other.close()
    legacyProject.close()
  })
})

async function packageWithoutThreadField(zipPath: string, dir: string): Promise<string> {
  const root = join(dir, 'legacy-unpacked')
  await extractZip(zipPath, root)
  const boardPath = join(root, 'board.json')
  const board = JSON.parse(readFileSync(boardPath, 'utf8')) as Record<string, unknown>
  delete board.threadLinks
  const bytes = Buffer.from(JSON.stringify(board))
  writeFileSync(boardPath, bytes)
  const manifestPath = join(root, 'manifest.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    files: { path: string; sha256: string; bytes: number }[]
  }
  const entry = manifest.files.find((file) => file.path === 'board.json')
  if (!entry) throw new Error('The package has no board.json.')
  entry.sha256 = createHash('sha256').update(bytes).digest('hex')
  entry.bytes = bytes.length
  writeFileSync(manifestPath, JSON.stringify(manifest))
  const out = join(dir, 'legacy.zip')
  const zip = new ZipFile()
  for (const relative of readdirSync(root, { recursive: true })) {
    const name = String(relative)
    const full = join(root, name)
    if (!statSync(full).isFile()) continue
    zip.addFile(full, name.split('\\').join('/'))
  }
  const done = pipeline(zip.outputStream, createWriteStream(out))
  zip.end()
  await done
  return out
}

async function badArchive(dir: string): Promise<string> {
  const destination = join(dir, 'bad.zip')
  const zip = new ZipFile()
  zip.addBuffer(Buffer.from('{"formatVersion":1,"kind":"nope"}'), 'board.json')
  zip.addBuffer(
    Buffer.from(
      JSON.stringify({
        formatVersion: 1,
        kind: 'creative-workspace-board',
        files: [{ path: 'board.json', sha256: '0'.repeat(64), bytes: 3 }]
      })
    ),
    'manifest.json'
  )
  const done = pipeline(zip.outputStream, createWriteStream(destination))
  zip.end()
  await done
  return destination
}
