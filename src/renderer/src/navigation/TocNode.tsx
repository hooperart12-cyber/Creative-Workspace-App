import { memo, useEffect, useState } from 'react'
import { Group, Rect, Text } from 'react-konva'
import type { NavState } from '@shared/navigation'
import { tocCardState } from '@shared/navigation'
import type { CanvasObject } from '@shared/types'
import { COLORS } from '../canvas/BoardCardNode'
import { navigateTo } from '../relations/navigate'

interface Props {
  object: CanvasObject
  x: number
  y: number
  faded: boolean
  zoom: number
}

/** One canvas appearance of the single master contents list. Deleting the card does not delete the list. */
export const TocNode = memo(function TocNode({ object, x, y, faded, zoom }: Props) {
  const [state, setState] = useState<NavState | null>(null)
  const appearance = tocCardState(object.data, state?.toc.id ?? null)
  useEffect(() => {
    if (appearance.view !== 'expanded') return
    let cancel = false
    void window.api.invoke('nav:state').then((next) => {
      if (!cancel) setState(next)
    })
    return () => {
      cancel = true
    }
  }, [appearance.view, object.id])
  const hairline = 1 / zoom
  const title = appearance.unresolved
    ? 'Contents from another project'
    : (state?.toc.title ?? 'Master Contents')
  const rows =
    appearance.view === 'expanded' && !appearance.unresolved ? (state?.nodes ?? []).slice(0, 8) : []
  return (
    <Group
      id={object.id}
      name="object"
      x={x}
      y={y}
      width={object.width}
      height={object.height}
      rotation={object.rotation}
      opacity={faded ? 0.4 : 1}
    >
      <Rect
        width={object.width}
        height={object.height}
        cornerRadius={12}
        fill={COLORS.surface}
        stroke={appearance.unresolved ? '#b45309' : COLORS.line}
        strokeWidth={hairline}
      />
      <Text
        text={title}
        x={12}
        y={12}
        width={object.width - 24}
        fontSize={14}
        fontStyle="600"
        fill={COLORS.ink}
        listening={false}
      />
      <Text
        text={
          appearance.view === 'compact' ? 'Open contents' : `${state?.nodes.length ?? 0} entries`
        }
        x={12}
        y={34}
        fontSize={11}
        fill={COLORS.muted}
        onClick={() => document.dispatchEvent(new CustomEvent('cw-open-toc'))}
        onTap={() => document.dispatchEvent(new CustomEvent('cw-open-toc'))}
      />
      {rows.map((node, index) => (
        <Text
          key={node.id}
          text={node.available ? node.label : `${node.label} (unavailable)`}
          x={node.parentId ? 28 : 16}
          y={56 + index * 16}
          width={object.width - 28}
          fontSize={11}
          fill={node.destination ? COLORS.accent : COLORS.ink}
          onClick={() => {
            if (node.destination) void navigateTo(node.destination)
          }}
          onTap={() => {
            if (node.destination) void navigateTo(node.destination)
          }}
        />
      ))}
    </Group>
  )
})
