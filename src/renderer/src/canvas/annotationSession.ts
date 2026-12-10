import { ownerKey, type AnnotationOwner } from '@shared/annotations'

function windowId(): string {
  const existing = sessionStorage.getItem('cw-ann-window')
  if (existing) return existing
  const created = crypto.randomUUID()
  sessionStorage.setItem('cw-ann-window', created)
  return created
}

function key(owner: AnnotationOwner): string {
  return `cw-ann-hide:${windowId()}:${ownerKey(owner)}`
}

/** Layers this window is hiding. Other windows keep their own list. */
export function hiddenLayers(owner: AnnotationOwner): string[] {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(key(owner)) ?? '[]') as unknown
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function setLayerHidden(owner: AnnotationOwner, layerId: string, hidden: boolean): void {
  const next = new Set(hiddenLayers(owner))
  if (hidden) next.add(layerId)
  else next.delete(layerId)
  sessionStorage.setItem(key(owner), JSON.stringify([...next]))
}
