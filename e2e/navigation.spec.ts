import { expect, test } from '@playwright/test'
import { cleanup, createProject, launchApp, type TestApp } from './app'

let t: TestApp

test.beforeEach(async () => {
  t = await launchApp()
})

test.afterEach(async () => {
  await t.close()
  cleanup(t)
})

test('builds a contents list, a pin, an anchor, and two contents cards', async () => {
  test.setTimeout(90_000)
  const page = t.page
  await createProject(page, t.projectsDir, 'Navigation')
  await expect(page.getByRole('region', { name: 'Navigation', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Add section' }).click()
  await page.getByLabel('Section name').fill('Season 1')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('tree', { name: 'Master contents' })).toContainText('Season 1')

  await page.getByRole('button', { name: 'Pin this board' }).click()
  await expect(page.getByRole('list', { name: 'Pins' })).toContainText('Navigation')

  const boardId = await page.evaluate(async () => (await window.api.invoke('tree:get')).mainBoardId)
  await page.evaluate(
    (id) =>
      window.api.invoke('nav:createAnchor', {
        boardId: id,
        name: 'Rooftop',
        mode: 'fixed_point',
        x: 40,
        y: 80,
        cameraMode: 'saved_zoom',
        savedZoom: 1.5
      }),
    boardId
  )
  await page.evaluate(
    (id) =>
      Promise.all([
        window.api.invoke('nav:placeCard', id, { x: 30, y: 30 }, 'compact'),
        window.api.invoke('nav:placeCard', id, { x: 280, y: 30 }, 'expanded')
      ]),
    boardId
  )
  await expect
    .poll(async () => {
      const board = await page.evaluate((id) => window.api.invoke('board:get', id), boardId)
      return board.objects.filter((object) => object.type === 'toc').length
    })
    .toBe(2)
  const anchor = page.getByRole('button', { name: 'Rooftop' })
  await expect(anchor).toBeVisible()
  await anchor.click()

  const anchorId = await page.evaluate(
    async () => (await window.api.invoke('nav:state')).anchors[0]?.id ?? ''
  )
  const [second] = await Promise.all([
    t.app.waitForEvent('window'),
    page.evaluate(
      (id) =>
        window.api.invoke('window:openNew', {
          destination: { kind: 'anchor', anchorId: id }
        }),
      anchorId
    )
  ])
  await second.getByTestId('canvas').waitFor()
  await expect(second.getByRole('region', { name: 'Navigation', exact: true })).toBeVisible()
})
