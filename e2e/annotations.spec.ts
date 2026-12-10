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
  await t.page.getByRole('button', { name: 'Exit' }).click()
  await expect(t.page.getByTestId('annotation-toolbar')).toHaveCount(0)
  expect(createHash('sha256').update(readFileSync(file)).digest('hex')).toBe(before)
})
