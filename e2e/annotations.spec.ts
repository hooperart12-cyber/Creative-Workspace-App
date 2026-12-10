import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { sourceToCard } from '@shared/annotations'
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
  const toggle = t.page.getByRole('button', { name: /Marks \(/ })
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  const list = t.page.getByTestId('annotation-navigator')
  await expect(list).toContainText('Showing the first 40')
  expect(await list.getByRole('listitem').count()).toBeLessThanOrEqual(40)
})

test('draws each markup tool from the floating toolbar', async () => {
  const image = await placeImage('Tools', 'tools.png')
  const spot = await toScreen(t.page, {
    x: image.x + image.width / 2,
    y: image.y + image.height / 2
  })
  await t.page.mouse.click(spot.x, spot.y, { button: 'right' })
  await t.page.getByRole('menuitem', { name: 'Annotate', exact: true }).click()
  const tools = ['Highlight', 'Freehand', 'Circle', 'Rectangle', 'Line', 'Arrow', 'Note', 'Callout']
  for (const [index, name] of tools.entries()) {
    await t.page.getByRole('button', { name, exact: true }).click()
    await t.page.mouse.move(spot.x - 40, spot.y - 24)
    await t.page.mouse.down()
    await t.page.mouse.move(spot.x + 20 + index, spot.y + 16, { steps: 4 })
    await t.page.mouse.up()
    await t.page.evaluate(() => {
      ;(
        window as unknown as { __cw: { canvas: { setState: (patch: object) => void } } }
      ).__cw.canvas.setState({ viewerObjectId: null })
    })
    await expect.poll(async () => markCount(image.id)).toBe(index + 1)
  }
})

test('resizes and rotates a selected rectangle', async () => {
  const image = await placeImage('Handles', 'handles.png')
  const spot = await toScreen(t.page, {
    x: image.x + image.width / 2,
    y: image.y + image.height / 2
  })
  await t.page.mouse.click(spot.x, spot.y, { button: 'right' })
  await t.page.getByRole('menuitem', { name: 'Annotate', exact: true }).click()
  await t.page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await t.page.mouse.move(spot.x - 30, spot.y - 20)
  await t.page.mouse.down()
  await t.page.mouse.move(spot.x + 30, spot.y + 20, { steps: 4 })
  await t.page.mouse.up()
  await expect.poll(async () => markCount(image.id)).toBe(1)
  await t.page.getByRole('button', { name: 'Select', exact: true }).click()
  const before = await markGeometry(image.id)
  const corner = await markScreen(image, before.x + before.w, before.y + before.h)
  await t.page.mouse.move(corner.x, corner.y)
  await t.page.mouse.down()
  await t.page.mouse.move(corner.x + 24, corner.y + 18, { steps: 4 })
  await t.page.mouse.up()
  await expect.poll(async () => (await markGeometry(image.id)).w).toBeGreaterThan(before.w)
  const grown = await markGeometry(image.id)
  const top = await markScreen(image, grown.x + grown.w / 2, grown.y)
  const zoom = await t.page.evaluate(
    () =>
      (
        window as unknown as {
          __cw: { canvas: { getState: () => { viewport: { zoom: number } } } }
        }
      ).__cw.canvas.getState().viewport.zoom
  )
  await t.page.mouse.move(top.x, top.y - 18 * zoom)
  await t.page.mouse.down()
  await t.page.mouse.move(top.x + 48, top.y, { steps: 6 })
  await t.page.mouse.up()
  await expect.poll(async () => (await markGeometry(image.id)).rotation).not.toBe(0)
})

test('links a comment, resolves the mark, and keeps the thread', async () => {
  const image = await placeImage('Comments', 'comments.png')
  const boardId = await t.page.evaluate(
    () =>
      (
        window as unknown as { __cw: { workspace: { getState: () => { board: { id: string } } } } }
      ).__cw.workspace.getState().board.id
  )
  await t.page.evaluate(
    async ({ boardId, objectId }) => {
      await window.api.invoke(
        'relations:createComment',
        boardId,
        { x: 900, y: 700 },
        {
          version: 1,
          presentation: 'card',
          status: 'open',
          anchor: {
            scope: 'object',
            targetId: objectId,
            slideId: null,
            u: 0.2,
            v: 0.2,
            x: 900,
            y: 700,
            detached: 'none'
          }
        },
        'Jaw note'
      )
      await window.api.invoke('ann:create', {
        owner: { kind: 'appearance', objectId },
        type: 'text',
        geometry: { x: 0.2, y: 0.2, w: 0.3, h: 0.2, rotation: 0 },
        text: 'Note'
      })
    },
    { boardId, objectId: image.id }
  )
  const spot = await toScreen(t.page, {
    x: image.x + image.width / 2,
    y: image.y + image.height / 2
  })
  await t.page.mouse.click(spot.x, spot.y, { button: 'right' })
  await t.page.getByRole('menuitem', { name: 'Annotate', exact: true }).click()
  await t.page.getByRole('button', { name: /Note · open/ }).click()
  await t.page.getByLabel('Existing comment').selectOption({ label: 'Jaw note' })
  await expect(t.page.getByText('Linked comment')).toBeVisible()
  await expect(t.page.getByRole('listitem').filter({ hasText: 'Jaw note' })).toBeVisible()
  await t.page.getByRole('button', { name: 'Resolve' }).click()
  await expect
    .poll(async () => {
      const state = await t.page.evaluate(
        (id) => window.api.invoke('ann:state', { kind: 'appearance', objectId: id }),
        image.id
      )
      return state.marks[0]?.status
    })
    .toBe('resolved')
  const threads = await t.page.evaluate(
    (id) => window.api.invoke('ann:state', { kind: 'appearance', objectId: id }),
    image.id
  )
  expect(threads.threads).toHaveLength(1)
})

test('reorders a layer and keeps visibility local to one window', async () => {
  const image = await placeImage('Layers', 'layers.png')
  await t.page.evaluate(
    (id) =>
      window.api.invoke('ann:create', {
        owner: { kind: 'appearance', objectId: id },
        type: 'rectangle',
        geometry: { x: 0.1, y: 0.1, w: 0.2, h: 0.2, rotation: 0 }
      }),
    image.id
  )
  const spot = await toScreen(t.page, { x: image.x + 8, y: image.y + 8 })
  await t.page.mouse.click(spot.x, spot.y, { button: 'right' })
  await t.page.getByRole('menuitem', { name: 'Annotate', exact: true }).click()
  await t.page.getByLabel('New layer').fill('Ink')
  await t.page.getByLabel('New layer').press('Enter')
  await expect(t.page.getByLabel('Move Ink up')).toBeVisible()
  await t.page.getByLabel('Move Ink up').click()
  await expect
    .poll(async () => {
      const state = await t.page.evaluate(
        (id) => window.api.invoke('ann:state', { kind: 'appearance', objectId: id }),
        image.id
      )
      return state.layers[0]?.name
    })
    .toBe('Ink')
  await t.page.getByLabel('Show Ink').uncheck()
  const boardId = await t.page.evaluate(
    () =>
      (
        window as unknown as { __cw: { workspace: { getState: () => { board: { id: string } } } } }
      ).__cw.workspace.getState().board.id
  )
  const [second] = await Promise.all([
    t.app.waitForEvent('window'),
    t.page.evaluate(
      (id) => window.api.invoke('window:openNew', { destination: { kind: 'board', boardId: id } }),
      boardId
    )
  ])
  await second.getByTestId('canvas').waitFor()
  await second.evaluate((id) => {
    ;(
      window as unknown as { __cw: { canvas: { setState: (patch: object) => void } } }
    ).__cw.canvas.setState({ annotateObjectId: id })
  }, image.id)
  await expect(second.getByLabel('Show Ink')).toBeChecked()
  await expect(t.page.getByLabel('Show Ink')).not.toBeChecked()
  await t.page.getByLabel('Delete Ink').click()
  await t.page.getByLabel('Restore Ink').click()
  await expect
    .poll(async () => {
      const state = await t.page.evaluate(
        (id) => window.api.invoke('ann:state', { kind: 'appearance', objectId: id }),
        image.id
      )
      return state.layers.some((layer) => layer.name === 'Ink')
    })
    .toBe(true)
})

test('a second window cannot overwrite a newer annotation edit', async () => {
  const image = await placeImage('Conflict', 'conflict.png')
  const boardId = await t.page.evaluate(
    () =>
      (
        window as unknown as { __cw: { workspace: { getState: () => { board: { id: string } } } } }
      ).__cw.workspace.getState().board.id
  )
  const created = await t.page.evaluate(
    (id) =>
      window.api.invoke('ann:create', {
        owner: { kind: 'appearance', objectId: id },
        type: 'text',
        geometry: { x: 0.1, y: 0.1, w: 0.2, h: 0.2, rotation: 0 },
        text: 'First'
      }),
    image.id
  )
  const [second] = await Promise.all([
    t.app.waitForEvent('window'),
    t.page.evaluate(
      (id) => window.api.invoke('window:openNew', { destination: { kind: 'board', boardId: id } }),
      boardId
    )
  ])
  await second.getByTestId('canvas').waitFor()
  await t.page.evaluate(
    (mark) => window.api.invoke('ann:update', mark.id, mark.revision, { text: 'Newer' }),
    created
  )
  const stale = await second.evaluate(async (mark) => {
    try {
      await window.api.invoke('ann:update', mark.id, mark.revision, { text: 'Stale' })
      return 'saved'
    } catch (error) {
      return error instanceof Error ? error.message : 'rejected'
    }
  }, created)
  expect(stale).toContain('Another window')
  const text = await t.page.evaluate(
    (id) =>
      window.api
        .invoke('ann:state', { kind: 'appearance', objectId: id })
        .then((state) => state.marks[0]?.text),
    image.id
  )
  expect(text).toBe('Newer')
})

test('opens a slide mark and a page-version mark by their ids', async () => {
  test.setTimeout(60_000)
  const image = await placeImage('Nav marks', 'nav.png')
  await t.page.evaluate((id) => {
    ;(
      window as unknown as {
        __cw: { canvas: { getState: () => { setSelection: (ids: string[]) => void } } }
      }
    ).__cw.canvas
      .getState()
      .setSelection([id])
  }, image.id)
  const bytes = await sharp({
    create: { width: 80, height: 60, channels: 3, background: 'purple' }
  })
    .png()
    .toBuffer()
  const extra = join(t.projectsDir, 'nav-b.png')
  writeFileSync(extra, bytes)
  await t.app.evaluate(
    ({ dialog }, files) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: files })) as never
    },
    [extra]
  )
  await t.page.getByRole('button', { name: 'Add images' }).click()
  await expect
    .poll(async () => (await objects(t.page)).filter((item) => item.type === 'image').length)
    .toBe(2)
  const images = (await objects(t.page)).filter((item) => item.type === 'image')
  await t.page.evaluate(
    (ids) => {
      ;(
        window as unknown as {
          __cw: { canvas: { getState: () => { setSelection: (ids: string[]) => void } } }
        }
      ).__cw.canvas
        .getState()
        .setSelection(ids)
    },
    images.map((item) => item.id)
  )
  const spot = await toScreen(t.page, {
    x: images[0]!.x + images[0]!.width / 2,
    y: images[0]!.y + images[0]!.height / 2
  })
  await t.page.mouse.click(spot.x, spot.y, { button: 'right' })
  await t.page.getByRole('menuitem', { name: 'Combine into stack' }).click()
  await expect
    .poll(async () => (await objects(t.page)).some((item) => item.type === 'stack'))
    .toBe(true)
  const slideId = await t.page.evaluate(() => {
    const stack = (
      window as unknown as {
        __cw: {
          workspace: {
            getState: () => { board: { objects: { type: string; slides?: { id: string }[] }[] } }
          }
        }
      }
    ).__cw.workspace
      .getState()
      .board.objects.find((item) => item.type === 'stack')
    return stack?.slides?.[0]?.id ?? ''
  })
  const slideMark = await t.page.evaluate(
    (id) =>
      window.api.invoke('ann:create', {
        owner: { kind: 'slide', slideId: id },
        type: 'ellipse',
        geometry: { x: 0.2, y: 0.2, w: 0.2, h: 0.2, rotation: 0 },
        text: 'Slide mark'
      }),
    slideId
  )
  await t.page.evaluate(
    (id) =>
      (
        window as unknown as { __cw: { navigate: (destination: unknown) => Promise<void> } }
      ).__cw.navigate({
        kind: 'annotation',
        annotationId: id,
        ownerKind: 'slide',
        ownerId: id
      }),
    slideMark.id
  )
  await expect
    .poll(async () =>
      t.page.evaluate(
        () =>
          (
            window as unknown as {
              __cw: { canvas: { getState: () => { stackViewer: { slideId: string } | null } } }
            }
          ).__cw.canvas.getState().stackViewer?.slideId ?? ''
      )
    )
    .toBe(slideId)

  const pageFile = join(t.projectsDir, 'page-art.png')
  writeFileSync(
    pageFile,
    await sharp({ create: { width: 40, height: 40, channels: 3, background: 'orange' } })
      .png()
      .toBuffer()
  )
  const versionId = await t.page.evaluate(async (file) => {
    const created = await window.api.invoke('collections:create', {
      title: 'Nav chapter',
      placeholderCount: 1
    })
    const version = await window.api.invoke('collections:addVersion', created.pageIds[0], file)
    return version.id
  }, pageFile)
  const pageMark = await t.page.evaluate(
    (id) =>
      window.api.invoke('ann:create', {
        owner: { kind: 'page_version', versionId: id },
        type: 'text',
        geometry: { x: 0.1, y: 0.1, w: 0.4, h: 0.2, rotation: 0 },
        text: 'Page mark'
      }),
    versionId
  )
  await t.page.evaluate(
    (id) =>
      (
        window as unknown as { __cw: { navigate: (destination: unknown) => Promise<void> } }
      ).__cw.navigate({
        kind: 'annotation',
        annotationId: id,
        ownerKind: 'page_version',
        ownerId: id
      }),
    pageMark.id
  )
  await expect(t.page.locator('#artwork-review')).toBeVisible()
  await expect(t.page.getByLabel('Artwork version').first()).toHaveValue(versionId)
})

test('cancels a copy after showing where the marks would land', async () => {
  const image = await placeImage('Copy', 'copy.png')
  await t.page.evaluate((id) => {
    ;(
      window as unknown as {
        __cw: { canvas: { getState: () => { setSelection: (ids: string[]) => void } } }
      }
    ).__cw.canvas
      .getState()
      .setSelection([id])
  }, image.id)
  const extra = join(t.projectsDir, 'copy-b.png')
  writeFileSync(
    extra,
    await sharp({ create: { width: 90, height: 70, channels: 3, background: 'teal' } })
      .png()
      .toBuffer()
  )
  await t.app.evaluate(
    ({ dialog }, files) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: files })) as never
    },
    [extra]
  )
  await t.page.getByRole('button', { name: 'Add images' }).click()
  await expect
    .poll(async () => (await objects(t.page)).filter((item) => item.type === 'image').length)
    .toBe(2)
  const images = (await objects(t.page)).filter((item) => item.type === 'image')
  await t.page.evaluate(
    (ids) => {
      ;(
        window as unknown as {
          __cw: { canvas: { getState: () => { setSelection: (ids: string[]) => void } } }
        }
      ).__cw.canvas
        .getState()
        .setSelection(ids)
    },
    images.map((item) => item.id)
  )
  const spot = await toScreen(t.page, {
    x: images[0]!.x + 8,
    y: images[0]!.y + 8
  })
  await t.page.mouse.click(spot.x, spot.y, { button: 'right' })
  await t.page.getByRole('menuitem', { name: 'Combine into stack' }).click()
  await expect
    .poll(async () => (await objects(t.page)).some((item) => item.type === 'stack'))
    .toBe(true)
  const stack = (await objects(t.page)).find((item) => item.type === 'stack')!
  const stackSpot = await toScreen(t.page, {
    x: stack.x + stack.width / 2,
    y: stack.y + stack.height / 2
  })
  await t.page.mouse.click(stackSpot.x, stackSpot.y, { button: 'right' })
  await t.page.getByRole('menuitem', { name: 'Open stack' }).click()
  const slideId = await t.page.evaluate(() => {
    const found = (
      window as unknown as {
        __cw: {
          workspace: {
            getState: () => { board: { objects: { type: string; slides?: { id: string }[] }[] } }
          }
        }
      }
    ).__cw.workspace
      .getState()
      .board.objects.find((item) => item.type === 'stack')
    return found?.slides?.[0]?.id ?? ''
  })
  await t.page.evaluate(
    (id) =>
      window.api.invoke('ann:create', {
        owner: { kind: 'slide', slideId: id },
        type: 'rectangle',
        geometry: { x: 0.15, y: 0.15, w: 0.3, h: 0.25, rotation: 0 },
        text: 'Carry'
      }),
    slideId
  )
  await t.page.getByRole('button', { name: 'Copy marks' }).click()
  await expect(t.page.getByTestId('copy-preview')).toBeVisible()
  await t.page
    .getByRole('dialog', { name: 'Copy marks' })
    .getByRole('button', { name: 'Cancel' })
    .click()
  const other = await t.page.evaluate(() => {
    const found = (
      window as unknown as {
        __cw: {
          workspace: {
            getState: () => { board: { objects: { type: string; slides?: { id: string }[] }[] } }
          }
        }
      }
    ).__cw.workspace
      .getState()
      .board.objects.find((item) => item.type === 'stack')
    return found?.slides?.[1]?.id ?? ''
  })
  expect(
    await t.page.evaluate(
      (id) =>
        window.api
          .invoke('ann:state', { kind: 'slide', slideId: id })
          .then((state) => state.marks.length),
      other
    )
  ).toBe(0)
})

test('paints a thousand marks on the card', async () => {
  test.setTimeout(120_000)
  const image = await placeImage('Thousand', 'thousand.png')
  await t.page.evaluate(async (id) => {
    for (let index = 0; index < 1000; index += 1) {
      await window.api.invoke('ann:create', {
        owner: { kind: 'appearance', objectId: id },
        type: 'rectangle',
        geometry: {
          x: (index % 25) / 25,
          y: Math.floor(index / 25) / 40,
          w: 0.03,
          h: 0.02,
          rotation: 0
        },
        text: ''
      })
    }
  }, image.id)
  await t.page.evaluate(() => {
    ;(
      window as unknown as { __cw: { canvas: { setState: (patch: object) => void } } }
    ).__cw.canvas.setState({ showAnnotations: true })
  })
  const paint = await t.page.waitForFunction(() => {
    const hook = (
      window as unknown as { __cw?: { annotationPaint?: { count: number; ms: number } } }
    ).__cw?.annotationPaint
    return hook && hook.count >= 1000 ? hook : undefined
  })
  const measured = await paint.jsonValue()
  expect(measured).toBeTruthy()
  expect(measured!.count).toBeGreaterThanOrEqual(1000)
  expect(measured!.ms).toBeLessThan(5000)
})

test('reveals an off-crop mark without saving a new crop', async () => {
  const image = await placeImage('Off crop', 'offcrop.png')
  const revision = await t.page.evaluate((id) => {
    const object = (
      window as unknown as {
        __cw: {
          workspace: { getState: () => { board: { objects: { id: string; revision: number }[] } } }
        }
      }
    ).__cw.workspace
      .getState()
      .board.objects.find((item) => item.id === id)
    return object?.revision ?? 0
  }, image.id)
  await t.page.evaluate(
    ({ id, expected }) =>
      window.api.invoke('stacks:setImageCrop', id, { x: 0, y: 0, width: 40, height: 30 }, expected),
    { id: image.id, expected: revision }
  )
  await t.page.evaluate(
    (id) =>
      window.api.invoke('ann:create', {
        owner: { kind: 'appearance', objectId: id },
        type: 'rectangle',
        geometry: { x: 0.75, y: 0.75, w: 0.2, h: 0.2, rotation: 0 },
        text: 'Outside'
      }),
    image.id
  )
  await t.page.evaluate((id) => {
    ;(
      window as unknown as { __cw: { canvas: { setState: (patch: object) => void } } }
    ).__cw.canvas.setState({ annotateObjectId: id, showAnnotations: true })
  }, image.id)
  await t.page.getByRole('button', { name: /Outside · open/ }).click()
  await expect
    .poll(() =>
      t.page.evaluate(
        () =>
          (
            window as unknown as {
              __cw: { canvas: { getState: () => { annotationUncropped: boolean } } }
            }
          ).__cw.canvas.getState().annotationUncropped
      )
    )
    .toBe(true)
  const crop = await t.page.evaluate((id) => {
    const object = (
      window as unknown as {
        __cw: {
          workspace: {
            getState: () => { board: { objects: { id: string; data: { crop?: unknown } }[] } }
          }
        }
      }
    ).__cw.workspace
      .getState()
      .board.objects.find((item) => item.id === id)
    return object?.data.crop ?? null
  }, image.id)
  expect(crop).toEqual({ x: 0, y: 0, width: 40, height: 30 })
})

test('chooses a parent version without changing the displayed artwork', async () => {
  await createProject(t.page, t.projectsDir, 'Parents')
  const file = join(t.projectsDir, 'parent.png')
  writeFileSync(
    file,
    await sharp({ create: { width: 32, height: 32, channels: 3, background: 'navy' } })
      .png()
      .toBuffer()
  )
  const made = await t.page.evaluate(async (path) => {
    const created = await window.api.invoke('collections:create', {
      title: 'Parents',
      placeholderCount: 1
    })
    const pageId = created.pageIds[0]
    if (!pageId) throw new Error('The page was not created.')
    const first = await window.api.invoke('collections:addVersion', pageId, path)
    const second = await window.api.invoke('collections:addVersion', pageId, path)
    return { collectionId: created.id, pageId, firstId: first.id, secondId: second.id }
  }, file)
  const displayed = await t.page.evaluate(async (id) => {
    const detail = await window.api.invoke('collections:detail', id)
    return detail.pages[0]?.displayedVersionId ?? null
  }, made.collectionId)
  await t.page.evaluate(
    ({ collectionId, pageId, versionId }) => {
      ;(
        window as unknown as {
          __cw: {
            workspace: {
              getState: () => {
                openReview: (collectionId: string, pageId: string, versionId: string) => void
              }
            }
          }
        }
      ).__cw.workspace
        .getState()
        .openReview(collectionId, pageId, versionId)
    },
    { collectionId: made.collectionId, pageId: made.pageId, versionId: made.secondId }
  )
  await expect(t.page.locator('#artwork-review')).toBeVisible()
  await t.page.getByLabel('Parent version').selectOption({ index: 1 })
  await expect
    .poll(() =>
      t.page.evaluate(
        (id) =>
          window.api.invoke('ann:readLineage', 'page_version', id).then((line) => line.parentId),
        made.secondId
      )
    )
    .toBe(made.firstId)
  const after = await t.page.evaluate(async (id) => {
    const detail = await window.api.invoke('collections:detail', id)
    return detail.pages[0]?.displayedVersionId ?? null
  }, made.collectionId)
  expect(after).toBe(displayed)
})

async function placeImage(project: string, fileName: string) {
  await createProject(t.page, t.projectsDir, project)
  const bytes = await sharp({
    create: { width: 160, height: 120, channels: 3, background: { r: 40, g: 90, b: 160 } }
  })
    .png()
    .toBuffer()
  const file = join(t.projectsDir, fileName)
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
  return (await objects(t.page)).find((item) => item.type === 'image')!
}

function markCount(id: string): Promise<number> {
  return t.page.evaluate(
    (objectId) =>
      window.api
        .invoke('ann:state', { kind: 'appearance', objectId })
        .then((state) => state.marks.length),
    id
  )
}

async function markGeometry(
  id: string
): Promise<{ x: number; y: number; w: number; h: number; rotation: number }> {
  const geometry = await t.page.evaluate(
    (objectId) =>
      window.api
        .invoke('ann:state', { kind: 'appearance', objectId })
        .then((state) => state.marks[0]?.geometry),
    id
  )
  if (!geometry || !('w' in geometry)) throw new Error('The mark is not a rectangle.')
  return geometry
}

async function markScreen(
  image: {
    x: number
    y: number
    width: number
    height: number
    asset?: { width: number | null; height: number | null } | null
  },
  u: number,
  v: number
) {
  const local = sourceToCard(
    u,
    v,
    { width: image.width, height: image.height },
    { width: image.asset?.width ?? image.width, height: image.asset?.height ?? image.height },
    null
  )
  if (!local) throw new Error('The mark is outside the card.')
  return toScreen(t.page, { x: image.x + local.x, y: image.y + local.y })
}
