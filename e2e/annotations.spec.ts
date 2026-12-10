import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { cleanup, createProject, launchApp, objects, toScreen, type TestApp } from './app'

let t: TestApp

test.beforeEach(async () => {
  t = await launchApp()
})

test.afterEach(async () => {
  await t.close()
  cleanup(t)
})

test('annotates a canvas image from the floating toolbar without changing the file', async () => {
  await createProject(t.page, t.projectsDir, 'Marks')
  const bytes = await sharp({
    create: { width: 160, height: 120, channels: 4, background: { r: 200, g: 80, b: 40, alpha: 1 } }
  })
    .png()
    .toBuffer()
  const file = join(t.projectsDir, 'face.png')
  writeFileSync(file, bytes)
  const before = createHash('sha256').update(readFileSync(file)).digest('hex')
  await t.app.evaluate(
    ({ dialog }, files) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: files })) as never
    },
    [file]
  )
  await t.page.getByRole('button', { name: 'Add images' }).click()
  await expect
    .poll(async () => (await objects(t.page)).filter((object) => object.type === 'image').length)
    .toBe(1)
  const image = (await objects(t.page)).find((object) => object.type === 'image')!
  const spot = await toScreen(t.page, {
    x: image.x + image.width / 2,
    y: image.y + image.height / 2
  })
  await t.page.mouse.click(spot.x, spot.y, { button: 'right' })
  await t.page.getByRole('menuitem', { name: 'Annotate', exact: true }).click()
  await expect(t.page.getByTestId('annotation-toolbar')).toBeVisible()
  await t.page.getByRole('button', { name: 'Rectangle' }).click()
  await t.page.mouse.move(spot.x - 30, spot.y - 20)
  await t.page.mouse.down()
  await t.page.mouse.move(spot.x + 30, spot.y + 20)
  await t.page.mouse.up()
  await expect
    .poll(async () =>
      t.page.evaluate(
        (id) =>
          window.api
            .invoke('ann:state', { kind: 'appearance', objectId: id })
            .then((state) => state.marks.length),
        image.id
      )
    )
    .toBe(1)
  await t.page.getByRole('button', { name: 'View uncropped' }).click()
  await expect(t.page.getByRole('button', { name: 'View crop' })).toBeVisible()
  await t.page.getByRole('button', { name: 'Exit' }).click()
  await expect(t.page.getByTestId('annotation-toolbar')).toHaveCount(0)
  expect(createHash('sha256').update(readFileSync(file)).digest('hex')).toBe(before)
})

test('a second window keeps its own annotation visibility', async () => {
  await createProject(t.page, t.projectsDir, 'Two')
  const bytes = await sharp({
    create: { width: 40, height: 40, channels: 3, background: 'green' }
  })
    .png()
    .toBuffer()
  const file = join(t.projectsDir, 'two.png')
  writeFileSync(file, bytes)
  await t.app.evaluate(
    ({ dialog }, files) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: files })) as never
    },
    [file]
  )
  await t.page.getByRole('button', { name: 'Add images' }).click()
  await expect.poll(async () => (await objects(t.page)).length).toBeGreaterThan(0)
  const boardId = await t.page.evaluate(
    () =>
      (
        window as unknown as { __cw: { workspace: { getState: () => { board: { id: string } } } } }
      ).__cw.workspace.getState().board.id
  )
  await t.page.evaluate(() => {
    ;(
      window as unknown as { __cw: { canvas: { setState: (patch: object) => void } } }
    ).__cw.canvas.setState({ showAnnotations: true })
  })
  const [second] = await Promise.all([
    t.app.waitForEvent('window'),
    t.page.evaluate(
      (id) => window.api.invoke('window:openNew', { destination: { kind: 'board', boardId: id } }),
      boardId
    )
  ])
  await second.getByTestId('canvas').waitFor()
  await second.evaluate(() => {
    ;(
      window as unknown as { __cw: { canvas: { setState: (patch: object) => void } } }
    ).__cw.canvas.setState({ showAnnotations: false })
  })
  const firstShown = await t.page.evaluate(
    () =>
      (
        window as unknown as { __cw: { canvas: { getState: () => { showAnnotations: boolean } } } }
      ).__cw.canvas.getState().showAnnotations
  )
  const secondShown = await second.evaluate(
    () =>
      (
        window as unknown as { __cw: { canvas: { getState: () => { showAnnotations: boolean } } } }
      ).__cw.canvas.getState().showAnnotations
  )
  expect(firstShown).toBe(true)
  expect(secondShown).toBe(false)
})

test('the navigator lists a bounded page of many marks', async () => {
  await createProject(t.page, t.projectsDir, 'Many')
  const bytes = await sharp({
    create: { width: 30, height: 30, channels: 3, background: 'navy' }
  })
    .png()
    .toBuffer()
  const file = join(t.projectsDir, 'many.png')
  writeFileSync(file, bytes)
  await t.app.evaluate(
    ({ dialog }, files) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: files })) as never
    },
    [file]
  )
  await t.page.getByRole('button', { name: 'Add images' }).click()
  await expect
    .poll(async () => (await objects(t.page)).filter((item) => item.type === 'image').length)
    .toBe(1)
  const image = (await objects(t.page)).find((item) => item.type === 'image')!
  const started = Date.now()
  await t.page.evaluate(async (id) => {
    for (let index = 0; index < 60; index += 1) {
      await window.api.invoke('ann:create', {
        owner: { kind: 'appearance', objectId: id },
        type: 'rectangle',
        geometry: { x: 0.1, y: 0.1, w: 0.2, h: 0.2, rotation: 0 },
        text: `Mark ${index}`
      })
    }
  }, image.id)
  expect(Date.now() - started).toBeLessThan(20000)
  const spot = await toScreen(t.page, { x: image.x + 8, y: image.y + 8 })
  await t.page.mouse.click(spot.x, spot.y, { button: 'right' })
  await t.page.getByRole('menuitem', { name: 'Annotate', exact: true }).click()
  const list = t.page.getByTestId('annotation-navigator')
  await expect(list).toContainText('Showing the first 40')
  expect(await list.getByRole('listitem').count()).toBeLessThanOrEqual(40)
})
