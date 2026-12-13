'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { capturePhoto, isNative, CameraPermissionDeniedError } from '@/lib/native'

// Camera and photo library. In the app these go through the OS pickers; in
// a browser they are file inputs (the camera one asks phones to open the
// rear camera directly). Decided after mount - the server can't know.
export default function PhotoPicker({
  onSelect,
  variant,
}: {
  onSelect: (file: File) => void
  variant: 'hero' | 'compact'
}) {
  const t = useTranslations('specials')
  const tc = useTranslations('common')
  const [native, setNative] = useState(false)
  useEffect(() => setNative(isNative()), [])

  const pickNative = async (source: 'camera' | 'photos') => {
    try {
      const file = await capturePhoto(source)
      if (file) onSelect(file)
    } catch (error) {
      if (error instanceof CameraPermissionDeniedError) {
        alert(source === 'camera' ? tc('cameraPermissionDenied') : tc('photoLibraryPermissionDenied'))
      }
    }
  }

  const fileInput = (capture: boolean) => (
    <input
      type="file"
      accept="image/*"
      {...(capture ? { capture: 'environment' as const } : {})}
      className="hidden"
      onChange={(e) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) onSelect(file)
      }}
    />
  )

  const Trigger = ({ source, className, children }: { source: 'camera' | 'photos'; className: string; children: React.ReactNode }) =>
    native ? (
      <button type="button" onClick={() => pickNative(source)} className={className}>
        {children}
      </button>
    ) : (
      <label className={`${className} cursor-pointer`}>
        {fileInput(source === 'camera')}
        {children}
      </label>
    )

  if (variant === 'compact') {
    return (
      <>
        <Trigger source="camera" className="rounded-full px-3 py-1.5 text-sm font-medium text-gray-700 ring-1 ring-gray-200 hover:ring-gray-400">
          {t('retakePhoto')}
        </Trigger>
        <Trigger source="photos" className="rounded-full px-3 py-1.5 text-sm font-medium text-gray-700 ring-1 ring-gray-200 hover:ring-gray-400">
          {t('album')}
        </Trigger>
      </>
    )
  }

  return (
    <div className="space-y-2">
      <Trigger
        source="camera"
        className="flex w-full flex-col items-center justify-center gap-2 rounded-3xl bg-blue-50 py-10 ring-2 ring-blue-500 transition-colors hover:bg-blue-100"
      >
        <svg width="44" height="44" viewBox="0 0 24 24" fill="none" className="text-blue-600" aria-hidden>
          <path
            d="M4 8.5A2.5 2.5 0 016.5 6h1.2l1.1-1.6A1 1 0 019.6 4h4.8a1 1 0 01.8.4L16.3 6h1.2A2.5 2.5 0 0120 8.5v8a2.5 2.5 0 01-2.5 2.5h-11A2.5 2.5 0 014 16.5v-8z"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <circle cx="12" cy="12.5" r="3.5" stroke="currentColor" strokeWidth="1.6" />
        </svg>
        <span className="text-lg font-bold text-gray-900">{t('takePhoto')}</span>
        <span className="text-sm text-gray-600">{t('takePhotoSub')}</span>
      </Trigger>
      <Trigger source="photos" className="flex w-full items-center justify-center rounded-2xl py-3 text-sm font-semibold text-gray-700 ring-1 ring-gray-200 hover:ring-gray-400">
        {t('album')}
      </Trigger>
    </div>
  )
}
