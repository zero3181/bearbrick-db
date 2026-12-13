'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { capturePhoto, isNative, CameraPermissionDeniedError } from '@/lib/native'

// A control that opens the camera or the photo library. In the app these go
// through the OS pickers; in a browser it's a file input (the camera one asks
// phones to open the rear camera directly). Decided after mount - the server
// can't know which.
export default function PhotoSourceButton({
  source,
  onSelect,
  onOpen,
  className,
  children,
}: {
  source: 'camera' | 'photos'
  onSelect: (file: File) => void
  // Called as the picker opens, e.g. to close the sheet this sits in.
  onOpen?: () => void
  className: string
  children: React.ReactNode
}) {
  const tc = useTranslations('common')
  const [native, setNative] = useState(false)
  useEffect(() => setNative(isNative()), [])

  if (native) {
    return (
      <button
        type="button"
        className={className}
        onClick={async () => {
          onOpen?.()
          try {
            const file = await capturePhoto(source)
            if (file) onSelect(file)
          } catch (error) {
            if (error instanceof CameraPermissionDeniedError) {
              alert(source === 'camera' ? tc('cameraPermissionDenied') : tc('photoLibraryPermissionDenied'))
            }
          }
        }}
      >
        {children}
      </button>
    )
  }

  return (
    <label className={`${className} cursor-pointer`}>
      <input
        type="file"
        accept="image/*"
        {...(source === 'camera' ? { capture: 'environment' as const } : {})}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          onOpen?.()
          if (file) onSelect(file)
        }}
      />
      {children}
    </label>
  )
}
