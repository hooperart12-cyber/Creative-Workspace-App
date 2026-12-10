import { writeFile } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'
import sharp from 'sharp'
import {
  isLine,
  isPath,
  isRect,
  parseOwner,
  type AnnotationRecord,
  type SourceCrop
} from '@shared/annotations'
import { assets, boardObjects, pageVersions, stackSlides } from '../db/schema'
import { eq } from 'drizzle-orm'
import type { Project } from './project'

/** Draws marks onto a copy of the artwork. The Asset Library file is not opened for writing. */
export async function flattenAnnotatedPng(input: {
  source: Buffer
  marks: AnnotationRecord[]
  crop: SourceCrop | null
  width: number
  height: number
}): Promise<Buffer> {
  const crop = input.crop
  let image = sharp(input.source)
  if (
    crop &&
    crop.w > 0 &&
    crop.h > 0 &&
    crop.x >= 0 &&
    crop.y >= 0 &&
    crop.x + crop.w <= input.width + 0.5 &&
    crop.y + crop.h <= input.height + 0.5
  ) {
    image = image.extract({
      left: Math.round(crop.x),
      top: Math.round(crop.y),
      width: Math.max(1, Math.round(crop.w)),
      height: Math.max(1, Math.round(crop.h))
    })
  }
  const png = await image.png().toBuffer()
  return paintMarks(png, input.marks, input.width, input.height, crop)
}

export async function writeFlattenedAnnotation(input: {
  project: Project
  owner: unknown
  destination: string
  layerIds: string[] | null
}): Promise<void> {
  const owner = parseOwner(input.owner)
  if (!owner) throw new Error('That artwork cannot hold a mark.')
  const destination = resolve(input.destination)
  const projectRoot = resolve(input.project.path)
  const inside = relative(projectRoot, destination)
  if (!inside.startsWith('..') && !isAbsolute(inside) && inside.split(/[/\\]/).includes('assets')) {
    throw new Error('Choose a copy outside the asset library.')
  }
  const located = locateAsset(input.project, owner)
  if (!located) throw new Error('That artwork is missing.')
  const source = await sharp(located.path).toBuffer()
  const state = input.project.annotations.state(owner)
  const marks = state.marks.filter(
    (mark) => !input.layerIds || input.layerIds.includes(mark.layerId)
  )
  const png = await flattenAnnotatedPng({
    source,
    marks,
    crop: located.crop,
    width: located.width,
    height: located.height
  })
  const bytes = destination.toLowerCase().endsWith('.pdf') ? await pdfWrap(png) : png
  await writeFile(destination, bytes)
}

function locateAsset(
  project: Project,
  owner: NonNullable<ReturnType<typeof parseOwner>>
): { path: string; width: number; height: number; crop: SourceCrop | null } | null {
  let assetId: string | null
  let crop: SourceCrop | null = null
  if (owner.kind === 'appearance') {
    const row = project.db
      .select({ assetId: boardObjects.assetId, data: boardObjects.data })
      .from(boardObjects)
      .where(eq(boardObjects.id, owner.objectId))
      .get()
    assetId = row?.assetId ?? null
    const raw = row?.data?.crop
    if (raw && typeof raw === 'object') {
      const box = raw as Record<string, unknown>
      if (
        typeof box.x === 'number' &&
        typeof box.y === 'number' &&
        typeof box.width === 'number' &&
        typeof box.height === 'number'
      ) {
        crop = { x: box.x, y: box.y, w: box.width, h: box.height }
      }
    }
  } else if (owner.kind === 'slide') {
    const row = project.db.select().from(stackSlides).where(eq(stackSlides.id, owner.slideId)).get()
    if (!row) return null
    assetId = row.assetId
    if (row.cropX != null && row.cropY != null && row.cropW != null && row.cropH != null) {
      crop = { x: row.cropX, y: row.cropY, w: row.cropW, h: row.cropH }
    }
  } else {
    const row = project.db
      .select()
      .from(pageVersions)
      .where(eq(pageVersions.id, owner.versionId))
      .get()
    if (!row) return null
    assetId = row.assetId
    if (row.cropX != null && row.cropY != null && row.cropW != null && row.cropH != null) {
      crop = { x: row.cropX, y: row.cropY, w: row.cropW, h: row.cropH }
    }
  }
  if (!assetId) return null
  const asset = project.db.select().from(assets).where(eq(assets.id, assetId)).get()
  if (!asset?.width || !asset.height) return null
  return {
    path: project.assets.originalPath(asset.sha256, asset.ext),
    width: asset.width,
    height: asset.height,
    crop
  }
}

async function paintMarks(
  png: Buffer,
  marks: AnnotationRecord[],
  imageW: number,
  imageH: number,
  crop: SourceCrop | null
): Promise<Buffer> {
  if (marks.length === 0) return png
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const pixels = Buffer.from(data)
  const mapX = (u: number) => {
    const px = u * imageW - (crop?.x ?? 0)
    return Math.round((px / (crop?.w ?? imageW)) * info.width)
  }
  const mapY = (v: number) => {
    const py = v * imageH - (crop?.y ?? 0)
    return Math.round((py / (crop?.h ?? imageH)) * info.height)
  }
  const blend = (x: number, y: number, color: [number, number, number], alpha: number) => {
    if (x < 0 || y < 0 || x >= info.width || y >= info.height) return
    const index = (y * info.width + x) * info.channels
    pixels[index] = Math.round(pixels[index]! * (1 - alpha) + color[0] * alpha)
    pixels[index + 1] = Math.round(pixels[index + 1]! * (1 - alpha) + color[1] * alpha)
    pixels[index + 2] = Math.round(pixels[index + 2]! * (1 - alpha) + color[2] * alpha)
  }
  for (const mark of marks) {
    const color = hex(mark.style.stroke)
    if (isRect(mark.geometry)) {
      const x0 = mapX(mark.geometry.x)
      const y0 = mapY(mark.geometry.y)
      const x1 = mapX(mark.geometry.x + mark.geometry.w)
      const y1 = mapY(mark.geometry.y + mark.geometry.h)
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y += 1) {
        for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += 1) blend(x, y, color, 0.45)
      }
    } else if (isLine(mark.geometry)) {
      const x0 = mapX(mark.geometry.x1)
      const y0 = mapY(mark.geometry.y1)
      const x1 = mapX(mark.geometry.x2)
      const y1 = mapY(mark.geometry.y2)
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
      for (let step = 0; step <= steps; step += 1) {
        blend(
          Math.round(x0 + ((x1 - x0) * step) / steps),
          Math.round(y0 + ((y1 - y0) * step) / steps),
          color,
          mark.style.opacity
        )
      }
    } else if (isPath(mark.geometry)) {
      for (const point of mark.geometry.points) blend(mapX(point.u), mapY(point.v), color, 0.6)
    }
  }
  return sharp(pixels, { raw: info }).png().toBuffer()
}

function hex(value: string): [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(value)
  if (!match) return [224, 161, 6]
  const raw = match[1]!
  return [
    parseInt(raw.slice(0, 2), 16),
    parseInt(raw.slice(2, 4), 16),
    parseInt(raw.slice(4, 6), 16)
  ]
}

async function pdfWrap(png: Buffer): Promise<Buffer> {
  const { pdfOfPng } = await import('./boardPicture')
  return pdfOfPng(png)
}
