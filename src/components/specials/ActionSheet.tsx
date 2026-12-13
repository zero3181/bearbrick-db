'use client'

import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import PhotoSourceButton from './PhotoSourceButton'

export type SheetAction = {
  key: string
  label: string
  icon?: React.ReactNode
  trailing?: React.ReactNode
  destructive?: boolean
} & ({ onClick: () => void } | { photo: 'camera' | 'photos'; onPhoto: (file: File) => void })

// iOS-style action sheet: a grouped list of choices above a Cancel button,
// over a dimmed backdrop. Tapping outside or pressing Escape closes it.
export default function ActionSheet({
  open,
  onClose,
  actions,
  label,
}: {
  open: boolean
  onClose: () => void
  actions: SheetAction[]
  label: string
}) {
  const tc = useTranslations('common')
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    panel.current?.querySelector<HTMLElement>('button, label')?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const row =
    'flex h-14 w-full items-center gap-3.5 border-b border-[#e5e5ea] px-5 text-left text-[17px] last:border-b-0 active:bg-black/5'

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={label}>
      <button type="button" aria-label={tc('cancel')} onClick={onClose} className="absolute inset-0 bg-black/40" />
      <div
        ref={panel}
        className="absolute inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] mx-auto max-w-md space-y-2 animate-[sheet-up_.2s_ease-out]"
      >
        <div className="overflow-hidden rounded-2xl bg-white/95 backdrop-blur">
          {actions.map((a) => {
            const content = (
              <>
                {a.icon}
                <span className="flex-1">{a.label}</span>
                {a.trailing}
              </>
            )
            const cls = `${row} ${a.destructive ? 'text-[#d70015]' : 'text-gray-900'}`
            return 'photo' in a ? (
              <PhotoSourceButton key={a.key} source={a.photo} onSelect={a.onPhoto} onOpen={onClose} className={cls}>
                {content}
              </PhotoSourceButton>
            ) : (
              <button
                key={a.key}
                type="button"
                className={cls}
                onClick={() => {
                  onClose()
                  a.onClick()
                }}
              >
                {content}
              </button>
            )
          })}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-14 w-full items-center justify-center rounded-2xl bg-white text-[17px] font-semibold text-gray-900 active:bg-gray-100"
        >
          {tc('cancel')}
        </button>
      </div>
    </div>
  )
}
