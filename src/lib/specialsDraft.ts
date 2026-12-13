import type { SpecialFormValues } from '@/components/specials/SpecialForm'

// Hand-off between the list's "add" sheet and the add screen. A picked photo
// is a File, which can't travel in a URL, so it waits here for the next
// client-side navigation to pick it up. Also remembers the last save's size
// and brand, since several of a set are usually registered in a row.
let pendingPhoto: File | null = null
let lastSaved: Pick<SpecialFormValues, 'sizes' | 'otherSize' | 'brandName'> | null = null

export function setPendingPhoto(file: File) {
  pendingPhoto = file
}

export function takePendingPhoto(): File | null {
  const file = pendingPhoto
  pendingPhoto = null
  return file
}

export function rememberSaved(values: SpecialFormValues) {
  lastSaved = { sizes: values.sizes, otherSize: values.otherSize, brandName: values.brandName }
}

export function lastSavedDefaults() {
  return lastSaved ?? {}
}
