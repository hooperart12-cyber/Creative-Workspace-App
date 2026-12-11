/** Opens an internal destination in this window only. */
import { destinationFromHref, type Destination } from '@shared/destinations'
import { beginEditing } from '../notes/session'
import { anchorViewport, type PreparedTarget } from '@shared/navigation'
import { fitViewport } from '../canvas/geometry'
import { objectBounds } from '../canvas/geometry'
import { useCanvasStore } from '../store/canvasStore'
import { showNotice } from '../store/projectStore'
import { useWorkspaceStore } from '../store/workspaceStore'

export async function navigateTo(destination: Destination): Promise<void> {
  if (destination.kind === 'url') {
    await window.api.invoke('links:open', destination.href)
    return
  }
  const prepared = await window.api.invoke('nav:prepare', destination)
  if (!prepared.ok || !prepared.destination) {
    showNotice(prepared.reason ?? 'That destination is unavailable.')
    return
  }
  await openPrepared(prepared)
}

/** A preview uses an existing read-only viewer. It does not open the M9 reader. */
export async function previewDestination(destination: Destination): Promise<void> {
  const prepared = await window.api.invoke('nav:prepare', destination)
  if (!prepared.ok || !prepared.destination) {
    showNotice(prepared.reason ?? 'That destination is unavailable.')
    return
  }
  if (prepared.preview === 'image' && prepared.destination.kind === 'object') {
    useCanvasStore.getState().setViewerObjectId(prepared.destination.objectId)
    return
  }
  if (
    prepared.preview === 'pdf' &&
    (prepared.destination.kind === 'pdf' || prepared.destination.kind === 'object')
  ) {
    const page = prepared.destination.kind === 'pdf' ? prepared.destination.page : 1
    useCanvasStore.getState().setPdfReader(prepared.destination.objectId, page)
    return
  }
  if (prepared.preview === 'stack') {
    await openPrepared(prepared)
    return
  }
  showNotice('Open the original. This item has no separate preview.')
}

async function openPrepared(prepared: PreparedTarget): Promise<void> {
  const destination = prepared.destination
  if (!destination) return
  if (destination.kind === 'toc') {
    document.dispatchEvent(new CustomEvent('cw-open-toc'))
    return
  }
  if (destination.kind === 'collection') {
    useWorkspaceStore.getState().openPlanner(destination.collectionId, null)
    return
  }
  if (destination.kind === 'page') {
    useWorkspaceStore.getState().openPlanner(destination.collectionId, destination.pageId)
    return
  }
  if (destination.kind === 'url') {
    await window.api.invoke('links:open', destination.href)
    return
  }
  if (destination.kind === 'anchor') return
  if (destination.kind === 'annotation') {
    let place: Awaited<ReturnType<typeof window.api.invoke>>
    try {
      place = await window.api.invoke('ann:locate', destination.annotationId)
    } catch {
      showNotice('That mark is unavailable.')
      return
    }
    if (place.kind === 'slide' && place.boardId && place.objectId && place.slideId) {
      const workspace = useWorkspaceStore.getState()
      if (workspace.board?.id !== place.boardId) await workspace.openBoard(place.boardId)
      useWorkspaceStore.getState().showCanvas()
      useCanvasStore.setState({
        showAnnotations: true,
        annotationSelectedId: place.annotationId,
        annotationSelectedIds: [place.annotationId]
      })
      useCanvasStore.getState().setStackViewer({
        objectId: place.objectId,
        mode: 'focus',
        slideId: place.slideId
      })
      return
    }
    if (place.kind === 'page_version' && place.collectionId && place.pageId && place.versionId) {
      useWorkspaceStore.getState().openReview(place.collectionId, place.pageId, place.versionId)
      useCanvasStore.setState({
        showAnnotations: true,
        annotationSelectedId: place.annotationId,
        annotationSelectedIds: [place.annotationId]
      })
      return
    }
    if (!place.objectId || !place.boardId) {
      showNotice('That mark is unavailable.')
      return
    }
    const workspace = useWorkspaceStore.getState()
    if (workspace.board?.id !== place.boardId) await workspace.openBoard(place.boardId)
    useWorkspaceStore.getState().showCanvas()
    useCanvasStore.setState({
      showAnnotations: true,
      annotationSelectedId: place.annotationId,
      annotationSelectedIds: [place.annotationId],
      annotateObjectId: place.objectId
    })
    return
  }
  if (destination.kind === 'heading') {
    const workspace = useWorkspaceStore.getState()
    if (workspace.board?.id !== destination.boardId) await workspace.openBoard(destination.boardId)
    const object = useWorkspaceStore
      .getState()
      .board?.objects.find((item) => item.id === destination.objectId)
    if (!object) {
      showNotice('That heading is unavailable.')
      return
    }
    if (object.type === 'text') {
      const opened = await beginEditing(object.id, { mode: 'expanded' })
      if (!opened) return
      document.dispatchEvent(
        new CustomEvent('cw-focus-heading', { detail: { headingId: destination.headingId } })
      )
      return
    }
    if (object.type === 'document') {
      useCanvasStore.getState().setPdfReader(object.id, 1, destination.headingId)
      return
    }
    showNotice('That heading is unavailable.')
    return
  }
  const workspace = useWorkspaceStore.getState()
  if (workspace.board?.id !== destination.boardId) await workspace.openBoard(destination.boardId)
  const board = useWorkspaceStore.getState().board
  const canvas = useCanvasStore.getState()
  if (prepared.camera) {
    canvas.setViewport(anchorViewport(canvas.viewport.zoom, canvas.viewSize, prepared.camera))
    return
  }
  if (destination.kind === 'camera') {
    canvas.setViewport({ x: destination.x, y: destination.y, zoom: destination.zoom })
    return
  }
  if (destination.kind === 'board') return
  const object = board?.objects.find((item) => item.id === destination.objectId)
  if (!object) return
  canvas.setSelection([object.id])
  const fitted = fitViewport(objectBounds(object), canvas.viewSize)
  canvas.setViewport(fitted)
  if (destination.kind === 'pdf') canvas.setPdfReader(object.id, destination.page)
  if (destination.kind === 'stack' || destination.kind === 'slide') {
    const slideId = destination.kind === 'slide' ? destination.slideId : object.slides?.[0]?.id
    if (slideId) {
      canvas.setStackPreview({ objectId: object.id, slideId })
      canvas.setStackViewer({ objectId: object.id, mode: 'focus', slideId })
    }
  }
}

export function openHref(href: string): void {
  const destination = destinationFromHref(href)
  if (destination) {
    void navigateTo(destination)
    return
  }
  void window.api.invoke('links:open', href)
}
