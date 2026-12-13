import { compressImage } from '@/lib/compressImage'
import { uploadImage } from '@/lib/uploadImage'
import type { SpecialEntry } from '@/lib/specials'
import type { SpecialFormValues } from '@/components/specials/SpecialForm'

// Uploads the picked photo (if a new file) and returns what imageUrl to send:
// our R2 URL, a linked image's address (the server copies it), or null.
export async function resolvePhotoUrl(values: SpecialFormValues): Promise<string | null> {
  const photo = values.photo
  if (!photo) return null
  if (photo.kind === 'url') return photo.url
  let file = photo.file
  try {
    file = await compressImage(photo.file)
  } catch {
    // Formats the browser can't decode (e.g. HEIC on desktop Chrome) go up as-is.
  }
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const name = `special-upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  const { url } = await uploadImage(name, file)
  return url
}

const numOrNull = (s: string) => (s.trim() === '' ? null : Number(s))

export function formToBody(values: SpecialFormValues, imageUrl: string | null) {
  return {
    name: values.name.trim(),
    sizes: values.sizes,
    otherSize: values.sizes.includes('OTHER') ? numOrNull(values.otherSize) : null,
    brandName: values.brandName,
    releaseYear: numOrNull(values.releaseYear),
    sourceUrl: values.sourceUrl,
    isPublic: values.isPublic,
    imageUrl,
    quantity: numOrNull(values.quantity) ?? 1,
    condition: values.condition || null,
    purchasePrice: numOrNull(values.purchasePrice),
    purchasedAt: values.purchasedAt || null,
    memo: values.memo,
  }
}

export function entryToForm(entry: SpecialEntry): SpecialFormValues {
  const it = entry.item
  return {
    photo: it.imageUrl ? { kind: 'url', url: it.imageUrl } : null,
    name: it.name,
    sizes: it.sizes,
    otherSize: it.otherSize ? String(it.otherSize) : '',
    brandName: it.brandName ?? '',
    releaseYear: it.releaseYear ? String(it.releaseYear) : '',
    sourceUrl: it.sourceUrl ?? '',
    isPublic: it.visibility !== 'PRIVATE',
    quantity: String(entry.quantity),
    condition: entry.condition ?? '',
    purchasePrice: entry.purchasePrice != null ? String(entry.purchasePrice) : '',
    purchasedAt: entry.purchasedAt ? entry.purchasedAt.slice(0, 10) : '',
    memo: entry.memo ?? '',
  }
}
