import type { DragEvent as ReactDragEvent } from 'react'
import type { Destination } from '@shared/destinations'
import { destinationFromNavPayload, NAV_SOURCE_MIME } from '@shared/navigation'

/** The destination from the drag that started in this window. A drop reads it once. */
let pending: Destination | null = null

export function startNavDrag(event: ReactDragEvent | DragEvent, destination: Destination): void {
  pending = destination
  event.dataTransfer?.setData(NAV_SOURCE_MIME, JSON.stringify(destination))
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'
}

export function navDragDestination(transfer: DataTransfer): Destination | null {
  const parsed = destinationFromNavPayload(transfer.getData(NAV_SOURCE_MIME))
  const value = parsed ?? pending
  pending = null
  return value
}

export function clearNavDrag(): void {
  pending = null
}
