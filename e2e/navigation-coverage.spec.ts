import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import sharp from 'sharp'
import { buildPdf } from '../src/main/project/buildPdf'
import { cleanup, createProject, launchApp, objects, toScreen, type TestApp } from './app'

let t: TestApp

test.beforeEach(async () => {
  t = await launchApp()
})

test.afterEach(async () => {
  await t.close()
  cleanup(t)
})

test('opens an exact page, slide, collection page, anchor, and a second window', async () => {
  test.setTimeout(120_000)
  const page = t.page
  await createProject(page, t.projectsDir, 'Coverage')
  const png = await sharp({
    create: { width: 12, height: 8, channels: 3, background: 'green' }
  })
    .png()
    .toBuffer()
  const pdfPath = join(t.projectsDir, 'chapter.pdf')
  writeFileSync(
    pdfPath,
    buildPdf(['First page', 'Second page'], {
      outline: [{ title: 'Second', page: 2, name: 'ColdOpen' }]
    })
  )
  const missingPath = join(t.projectsDir, 'missing.pdf')
  writeFileSync(
    missingPath,
    buildPdf(['Only'], { outline: [{ title: 'Only', page: 1, name: 'OnlyPage' }] })
  )

  const ids = await page.evaluate(
    async ({ pngBytes, pdfPath: chapter, missingPath: missing }) => {
      const boardId = (await window.api.invoke('tree:get')).mainBoardId
      const images = await window.api.invoke('assets:importBytes', [
        { name: 'one.png', bytes: Uint8Array.from(pngBytes) },
        { name: 'two.png', bytes: Uint8Array.from(pngBytes) }
      ])
      const files = await window.api.invoke('assets:importFiles', [chapter, missing])
      const imageIds = images.imported.map((asset) => asset.id)
      const fileIds = files.imported.map((asset) => asset.id)
      await window.api.invoke('objects:createFromAssets', {
        boardId,
        assetIds: fileIds,
        center: { x: 200, y: 80 }
      })
      const stack = await window.api.invoke('stacks:createFromAssets', boardId, imageIds, {
        x: 40,
        y: 40
      })
      const board = await window.api.invoke('board:get', boardId)
      const pdf = board.objects.find((object) => object.asset?.originalName === 'chapter.pdf')
      const other = board.objects.find((object) => object.asset?.originalName === 'missing.pdf')
      const pdfId = pdf?.id ?? ''
      const otherId = other?.id ?? ''
      const stacked = board.objects.find((object) => object.id === stack.stackId)
      const slideId = stacked?.slides?.[1]?.id ?? stacked?.slides?.[0]?.id ?? ''
      const chapterCollection = await window.api.invoke('collections:create', {
        title: 'Chapter',
        placeholderCount: 2
      })
      await window.api.invoke('nav:addEntry', {
        parentId: null,
        destination: { kind: 'pdf', boardId, objectId: pdfId, page: 2 },
        labelMode: 'custom',
        customLabel: 'Exact page'
      })
      await window.api.invoke('nav:addEntry', {
        parentId: null,
        destination: {
          kind: 'heading',
          boardId,
          objectId: pdfId,
          headingId: 'ColdOpen',
          title: 'Cold open'
        },
        labelMode: 'custom',
        customLabel: 'Named heading'
      })
      await window.api.invoke('nav:addEntry', {
        parentId: null,
        destination: {
          kind: 'heading',
          boardId,
          objectId: otherId,
          headingId: 'DoesNotExist',
          title: 'Missing heading'
        },
        labelMode: 'custom',
        customLabel: 'Missing heading'
      })
      await window.api.invoke('nav:addEntry', {
        parentId: null,
        destination: { kind: 'slide', boardId, objectId: stack.stackId, slideId },
        labelMode: 'custom',
        customLabel: 'Exact slide'
      })
      await window.api.invoke('nav:addEntry', {
        parentId: null,
        destination: {
          kind: 'page',
          collectionId: chapterCollection.id,
          pageId: chapterCollection.pageIds[1] ?? ''
        },
        labelMode: 'custom',
        customLabel: 'Exact collection page'
      })
      await window.api.invoke('nav:createAnchor', {
        boardId,
        name: 'Rooftop',
        mode: 'fixed_point',
        x: 40,
        y: 80,
        cameraMode: 'saved_zoom',
        savedZoom: 2
      })
      const section = await window.api.invoke('nav:addSection', null, 'Season')
      await window.api.invoke('nav:addEntry', {
        parentId: section.id,
        destination: { kind: 'board', boardId }
      })
      for (let index = 0; index < 24; index += 1) {
        await window.api.invoke('nav:addSection', null, `Extra ${index}`)
      }
      return { boardId, slideId, pageId: chapterCollection.pageIds[1] ?? '' }
    },
    { pngBytes: [...png], pdfPath, missingPath }
  )
  expect(ids.slideId).not.toBe('')

  await page.getByRole('button', { name: 'Exact page' }).click()
  await expect(page.getByRole('dialog', { name: 'PDF reader' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Page' })).toHaveValue('2')
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Named heading' }).click()
  const reader = page.getByRole('dialog', { name: 'PDF reader' })
  await expect(reader).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Page' })).toHaveValue('2')
  await expect(reader).not.toContainText('That heading is unavailable.')
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Missing heading' }).click()
  await expect(page.getByRole('dialog', { name: 'PDF reader' })).toContainText(
    'That heading is unavailable.'
  )
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Exact slide' }).click()
  await expect(page.getByRole('dialog').filter({ hasText: 'of' })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Exact collection page' }).click()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const state = (
          window as unknown as {
            __cw: {
              workspace: {
                getState: () => { surface: string; plannerFocusId: string | null }
              }
            }
          }
        ).__cw.workspace.getState()
        return { surface: state.surface, focus: state.plannerFocusId }
      })
    )
    .toEqual({ surface: 'planner', focus: ids.pageId })

  await page.getByRole('button', { name: 'Back to canvas' }).click()
  await page.getByRole('button', { name: 'Rooftop' }).click()
  const firstCamera = await camera(page)
  expect(firstCamera.zoom).toBe(2)

  const season = page.getByRole('treeitem', { name: 'Expand section Season' })
  await season.getByRole('button', { name: 'Expand section' }).click()
  await expect(page.getByRole('tree', { name: 'Master contents' })).toContainText('Coverage')
  const tree = page.getByRole('tree', { name: 'Master contents' })
  await tree.evaluate((node) => {
    node.scrollTop = 48
    node.dispatchEvent(new Event('scroll'))
  })

  const [second] = await Promise.all([
    t.app.waitForEvent('window'),
    page.evaluate((boardId) => {
      return window.api.invoke('window:openNew', {
        destination: { kind: 'board', boardId }
      })
    }, ids.boardId)
  ])
  await second.getByTestId('canvas').waitFor()
  await expect.poll(() => camera(page)).toEqual(firstCamera)
  await expect(second.getByRole('tree', { name: 'Master contents' })).not.toContainText('Coverage')
  await second
    .getByRole('treeitem', { name: 'Expand section Season' })
    .getByRole('button', { name: 'Expand section' })
    .click()
  await expect(page.getByRole('tree', { name: 'Master contents' })).toContainText('Coverage')
  const secondScroll = await second
    .getByRole('tree', { name: 'Master contents' })
    .evaluate((node) => node.scrollTop)
  expect(secondScroll).toBe(0)
  const firstScroll = await tree.evaluate((node) => node.scrollTop)
  expect(firstScroll).toBe(48)
})

test('uses the keyboard, keeps a custom label, previews a pin, and drops a reference', async () => {
  test.setTimeout(120_000)
  const page = t.page
  await createProject(page, t.projectsDir, 'Hands')
  const png = await sharp({
    create: { width: 10, height: 10, channels: 3, background: 'red' }
  })
    .png()
    .toBuffer()
  const imageId = await page.evaluate(
    async (bytes) => {
      const boardId = (await window.api.invoke('tree:get')).mainBoardId
      const images = await window.api.invoke('assets:importBytes', [
        { name: 'pin.png', bytes: Uint8Array.from(bytes) }
      ])
      const [id] = await window.api.invoke('objects:createImages', {
        boardId,
        assetIds: [images.imported[0]!.id],
        center: { x: 80, y: 80 }
      })
      await window.api.invoke('nav:addEntry', {
        parentId: null,
        destination: { kind: 'board', boardId }
      })
      await window.api.invoke('nav:addPin', {
        destination: { kind: 'object', boardId, objectId: id }
      })
      return id ?? ''
    },
    [...png]
  )

  await page.getByRole('button', { name: 'Add section' }).focus()
  await page.keyboard.press('Enter')
  await page.getByLabel('Section name').fill('From keys')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tree', { name: 'Master contents' })).toContainText('From keys')

  await page.getByRole('button', { name: 'From keys' }).focus()
  await page.keyboard.press('ArrowDown')
  await page.getByRole('button', { name: 'Move down' }).focus()
  await page.keyboard.press('Enter')
  const contents = page.getByRole('tree', { name: 'Master contents' })
  await expect
    .poll(async () => {
      const labels = await contents.getByRole('button').allTextContents()
      return labels.filter((label) => label === 'Hands' || label === 'From keys')
    })
    .toEqual(['From keys', 'Hands'])

  await page.getByRole('button', { name: 'Hands', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('canvas')).toBeVisible()

  await page.getByRole('button', { name: 'Pin this board' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Preview' }).click()
  const viewer = page.getByRole('dialog', { name: 'pin.png' })
  await expect(viewer.getByRole('img', { name: 'pin.png' })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.evaluate(() => {
    const boardId = (
      window as unknown as { __cw: { workspace: { getState: () => { board: { id: string } } } } }
    ).__cw.workspace.getState().board.id
    return window.api.invoke('board:rename', boardId, 'Renamed board')
  })
  await expect(page.getByRole('tree', { name: 'Master contents' })).toContainText('Renamed board')
  await page
    .getByRole('tree', { name: 'Master contents' })
    .getByRole('button', { name: 'Renamed board' })
    .click()
  await page.getByRole('button', { name: 'Rename', exact: true }).click()
  await page.getByLabel('Custom label').fill('Keep mine')
  await page.getByRole('button', { name: 'Save label' }).click()
  await page.evaluate(() => {
    const boardId = (
      window as unknown as { __cw: { workspace: { getState: () => { board: { id: string } } } } }
    ).__cw.workspace.getState().board.id
    return window.api.invoke('board:rename', boardId, 'Renamed again')
  })
  await expect(page.getByRole('button', { name: 'Keep mine' })).toBeVisible()
  await expect(page.getByRole('tree', { name: 'Master contents' })).not.toContainText(
    'Renamed again'
  )

  const before = await page.evaluate((id) => {
    const board = (
      window as unknown as {
        __cw: {
          workspace: {
            getState: () => { board: { objects: { id: string; x: number; y: number }[] } }
          }
        }
      }
    ).__cw.workspace.getState().board
    const object = board.objects.find((item) => item.id === id)
    return { x: object?.x ?? null, y: object?.y ?? null, count: board.objects.length }
  }, imageId)
  await page.evaluate((id) => {
    ;(
      window as unknown as {
        __cw: { canvas: { getState: () => { setSelection: (ids: string[]) => void } } }
      }
    ).__cw.canvas
      .getState()
      .setSelection([id])
  }, imageId)
  await expect(page.getByRole('button', { name: 'Drag to contents' })).toBeVisible()
  const image = (await objects(page)).find((object) => object.asset?.originalName === 'pin.png')
  if (!image) throw new Error('The image card is missing.')
  const point = await toScreen(page, {
    x: image.x + image.width / 2,
    y: image.y + image.height / 2
  })
  await page.mouse.click(point.x, point.y, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Add to master contents' }).click()
  await expect(page.getByRole('tree', { name: 'Master contents' })).toContainText('pin.png')
  const after = await page.evaluate((id) => {
    const board = (
      window as unknown as {
        __cw: {
          workspace: {
            getState: () => { board: { objects: { id: string; x: number; y: number }[] } }
          }
        }
      }
    ).__cw.workspace.getState().board
    const object = board.objects.find((item) => item.id === id)
    return { x: object?.x ?? null, y: object?.y ?? null, count: board.objects.length }
  }, imageId)
  expect(after).toEqual(before)
})

async function camera(page: Page): Promise<{ x: number; y: number; zoom: number }> {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __cw: { canvas: { getState: () => { viewport: { x: number; y: number; zoom: number } } } }
        }
      ).__cw.canvas.getState().viewport
  )
}
