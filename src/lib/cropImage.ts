export type CropBox = { left: number; top: number; right: number; bottom: number } // 0-1000 fractions

// Cuts a photo down to a box (in 0-1000 fractions of its size) plus a little
// padding, so a screenshot or shelf shot keeps just the figure. The server
// then trims and centres it like any other photo.
export async function cropImage(file: File, box: CropBox, padding = 0.06): Promise<File> {
  const bitmap = await createImageBitmap(file)
  const W = bitmap.width
  const H = bitmap.height
  const bw = ((box.right - box.left) / 1000) * W
  const bh = ((box.bottom - box.top) / 1000) * H
  const pad = Math.max(bw, bh) * padding
  const x = Math.max(0, Math.floor((box.left / 1000) * W - pad))
  const y = Math.max(0, Math.floor((box.top / 1000) * H - pad))
  const w = Math.min(W - x, Math.ceil(bw + pad * 2))
  const h = Math.min(H - y, Math.ceil(bh + pad * 2))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    return file
  }
  ctx.drawImage(bitmap, x, y, w, h, 0, 0, w, h)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
  if (!blob) return file
  return new File([blob], file.name.replace(/\.[^.]+$/, '') + '-crop.jpg', { type: 'image/jpeg' })
}
