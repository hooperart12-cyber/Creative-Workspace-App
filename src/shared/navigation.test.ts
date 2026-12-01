import { describe, expect, it } from 'vitest'
import { parseDestination, remapDestination } from './destinations'
import { destinationForCanvasItem, destinationFromNavPayload, dropPlacement } from './navigation'
import {
  anchorShapeError,
  anchorViewport,
  displayLabel,
  followPoint,
  followRegion,
  parentWouldCycle,
  previewKind,
  rememberLaunch,
  takeLaunch,
  tocCardState
} from './navigation'

const id = '11111111-1111-4111-8111-111111111111'

describe('navigation geometry and labels', () => {
  it('follows an object through move, resize, and rotation', () => {
    const object = { x: 10, y: 20, width: 100, height: 40, rotation: 0 }
    expect(followPoint(object, { x: 0.5, y: 0.5 })).toEqual({ x: 60, y: 40 })
    expect(followPoint({ ...object, x: 30 }, { x: 0.5, y: 0.5 })).toEqual({ x: 80, y: 40 })
    expect(followPoint({ ...object, width: 200 }, { x: 0.5, y: 0.5 }).x).toBe(110)
    const turned = followPoint({ ...object, rotation: 90 }, { x: 1, y: 0 })
    expect(turned.x).toBeCloseTo(10)
    expect(turned.y).toBeCloseTo(120)
    const region = followRegion(object, { x: 0, y: 0, w: 0.5, h: 1 })
    expect(region).toEqual({ x: 10, y: 20, width: 50, height: 40 })
  })

  it('rejects an invalid region and keeps the current zoom when asked', () => {
    expect(
      anchorShapeError({ mode: 'fixed_region', x: 0, y: 0, width: Number.NaN, height: 10 })
    ).toMatch(/size/)
    expect(anchorShapeError({ mode: 'fixed_region', x: 0, y: 0, width: 0, height: 10 })).toMatch(
      /width/
    )
    expect(anchorShapeError({ mode: 'fixed_point', x: 1, y: 2 })).toBeNull()
    const kept = anchorViewport(
      2,
      { width: 800, height: 600 },
      {
        mode: 'keep_zoom',
        zoom: 1,
        rect: { x: 100, y: 50, width: 1, height: 1 }
      }
    )
    expect(kept.zoom).toBe(2)
    const fitted = anchorViewport(
      2,
      { width: 800, height: 600 },
      {
        mode: 'fit_region',
        zoom: null,
        rect: { x: 0, y: 0, width: 400, height: 200 }
      }
    )
    expect(fitted.zoom).toBeLessThanOrEqual(1)
  })

  it('updates inherited labels only, and a foreign contents card stays unresolved', () => {
    expect(
      displayLabel({
        labelMode: 'inherited',
        customLabel: null,
        lastKnownLabel: 'Old',
        sourceTitle: 'Cash'
      })
    ).toBe('Cash')
    expect(
      displayLabel({
        labelMode: 'custom',
        customLabel: 'Rooftop Scene',
        lastKnownLabel: 'Old',
        sourceTitle: 'Cash'
      })
    ).toBe('Rooftop Scene')
    expect(
      displayLabel({
        labelMode: 'inherited',
        customLabel: null,
        lastKnownLabel: 'Old',
        sourceTitle: null
      })
    ).toBe('Old')
    expect(tocCardState({ masterTocId: id, view: 'expanded' }, id).unresolved).toBe(false)
    expect(
      tocCardState({ masterTocId: id, view: 'compact' }, '22222222-2222-4222-8222-222222222222')
        .unresolved
    ).toBe(true)
  })

  it('does not treat a heading title as a destination, and keeps anchor ids across a partial copy', () => {
    expect(parseDestination({ kind: 'heading', objectId: id, heading: 'Chapter' })).toBeNull()
    const anchor = parseDestination({ kind: 'anchor', anchorId: id, boardId: id })!
    expect(remapDestination(anchor, new Map(), true)?.kind).toBe('anchor')
    expect(
      remapDestination(
        { kind: 'toc', tocId: id },
        new Map([[id, '33333333-3333-4333-8333-333333333333']])
      )?.kind
    ).toBe('toc')
    if (
      remapDestination(
        { kind: 'toc', tocId: id },
        new Map([[id, '33333333-3333-4333-8333-333333333333']])
      )?.kind === 'toc'
    ) {
      expect(
        remapDestination(
          { kind: 'toc', tocId: id },
          new Map([[id, '33333333-3333-4333-8333-333333333333']])
        )
      ).toMatchObject({ tocId: id })
    }
  })

  it('places a drop before, after, or inside and ignores a bad payload', () => {
    const section = {
      id: '55555555-5555-4555-8555-555555555555',
      nodeType: 'section' as const,
      parentId: null
    }
    const entry = {
      id: '66666666-6666-4666-8666-666666666666',
      nodeType: 'entry' as const,
      parentId: null
    }
    expect(dropPlacement('inside', section, [entry]).parentId).toBe(section.id)
    expect(dropPlacement('before', entry, [entry]).index).toBe(0)
    expect(dropPlacement('after', entry, [entry]).index).toBe(1)
    expect(dropPlacement('inside', entry, [entry]).index).toBe(1)
    expect(destinationFromNavPayload('not json')).toBeNull()
    expect(destinationFromNavPayload(JSON.stringify({ kind: 'page', pageId: id }))).toBeNull()
    const headingId = '77777777-7777-4777-8777-777777777777'
    const heading = parseDestination({
      kind: 'heading',
      boardId: id,
      objectId: id,
      headingId
    })
    expect(heading).toMatchObject({ headingId })
    expect(
      remapDestination(heading!, new Map([[id, '33333333-3333-4333-8333-333333333333']]))
    ).toMatchObject({
      headingId
    })
    expect(
      destinationForCanvasItem({
        boardId: id,
        id,
        type: 'stack',
        data: {},
        slideId: headingId
      })
    ).toMatchObject({ kind: 'slide', slideId: headingId })
    expect(destinationForCanvasItem({ boardId: id, id, type: 'comment', data: {} })).toBeNull()
  })

  it('gives each new window its own destination', () => {
    const pending = new Map()
    rememberLaunch(pending, 1, { kind: 'board', boardId: id })
    rememberLaunch(pending, 2, { kind: 'toc', tocId: id })
    expect(takeLaunch(pending, 2)).toMatchObject({ kind: 'toc' })
    expect(takeLaunch(pending, 1)).toMatchObject({ kind: 'board' })
    expect(takeLaunch(pending, 1)).toBeNull()
  })

  it('offers a read-only preview only for viewers the app already has', () => {
    expect(previewKind({ kind: 'object', boardId: id, objectId: id }, 'image')).toBe('image')
    expect(previewKind({ kind: 'collection', collectionId: id }, null)).toBe('none')
    expect(previewKind({ kind: 'page', collectionId: id, pageId: id }, null)).toBe('none')
    expect(previewKind({ kind: 'pdf', boardId: id, objectId: id, page: 2 }, 'document')).toBe('pdf')
  })

  it('rejects a section moved inside itself', () => {
    const nodes = [
      { id: 'a', parentId: null, nodeType: 'section' as const },
      { id: 'b', parentId: 'a', nodeType: 'section' as const }
    ]
    expect(parentWouldCycle(nodes, 'a', 'b')).toBe(true)
    expect(parentWouldCycle(nodes, 'b', null)).toBe(false)
  })
})
