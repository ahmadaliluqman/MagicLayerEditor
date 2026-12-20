import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
} from 'lucide-react'
import { IconBtn } from './ui'

export type AlignKind = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom'

export default function AlignBar({
  onAlign,
  onDistribute,
  target,
}: {
  onAlign: (k: AlignKind) => void
  onDistribute?: (axis: 'h' | 'v') => void
  target: string
}) {
  const items: [AlignKind, typeof AlignStartVertical, string][] = [
    ['left', AlignStartVertical, 'Align left'],
    ['hcenter', AlignCenterVertical, 'Align center'],
    ['right', AlignEndVertical, 'Align right'],
    ['top', AlignStartHorizontal, 'Align top'],
    ['vcenter', AlignCenterHorizontal, 'Align middle'],
    ['bottom', AlignEndHorizontal, 'Align bottom'],
  ]
  return (
    <div className="flex flex-wrap gap-0.5 rounded-lg border border-zinc-200 p-0.5">
      {items.map(([k, Icon, label]) => (
        <IconBtn key={k} label={`${label} (${target})`} onClick={() => onAlign(k)}>
          <Icon className="h-4 w-4" />
        </IconBtn>
      ))}
      {onDistribute && (
        <>
          <IconBtn label="Distribute horizontally" onClick={() => onDistribute('h')}>
            <AlignHorizontalDistributeCenter className="h-4 w-4" />
          </IconBtn>
          <IconBtn label="Distribute vertically" onClick={() => onDistribute('v')}>
            <AlignVerticalDistributeCenter className="h-4 w-4" />
          </IconBtn>
        </>
      )}
    </div>
  )
}
