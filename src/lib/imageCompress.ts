import {toNepaliDigits} from './nepaliDates.ts'

export const COMPLETION_PHOTO_MAX_BYTES = 110 * 1024
export const COMPLETION_PHOTO_MAX_EDGE = 1024
export const COMPLETION_PHOTO_MIN_QUALITY = 0.44

export interface CompressImageOptions {
 maxEdge?: number
 maxBytes?: number
 minQuality?: number
}

export function estimateDataUrlBytes(dataUrl: string): number {
 const comma = dataUrl.indexOf(',')
 if (comma === -1) return 0
 const payload = dataUrl.slice(comma + 1).trim()
 if (!payload) return 0
 const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0
 return Math.max(0, Math.floor((payload.length * 3) / 4) - padding)
}

export function formatPhotoSizeKb(bytes: number, lang: 'en' | 'ne' = 'en'): string {
 const kb = Math.max(1, Math.round(bytes / 1024))
 return lang === 'ne' ? `${toNepaliDigits(String(kb))} केबी` : `${kb} KB`
}

export async function compressImage(file: File, options?: CompressImageOptions): Promise<string> {
 const maxEdge = options?.maxEdge ?? COMPLETION_PHOTO_MAX_EDGE
 const maxBytes = options?.maxBytes ?? COMPLETION_PHOTO_MAX_BYTES
 const minQuality = options?.minQuality ?? COMPLETION_PHOTO_MIN_QUALITY

 const bitmap = await createImageBitmap(file)
 try {
  const longest = Math.max(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Canvas unavailable')

  const renderAt = (scale: number, quality: number): string => {
   canvas.width = Math.max(1, Math.round(bitmap.width * scale))
   canvas.height = Math.max(1, Math.round(bitmap.height * scale))
   ctx.imageSmoothingEnabled = true
   ctx.imageSmoothingQuality = 'high'
   ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
   return canvas.toDataURL('image/webp', Math.max(minQuality, quality))
  }

  let scale = Math.min(1, maxEdge / Math.max(1, longest))
  const initialQualities = [0.78, 0.70, 0.62, 0.56, 0.50, 0.44]
  let smallest = ''

  // First try stepping WebP quality while preserving target resolution for crisp faces & citizenship text.
  for (const q of initialQualities) {
   if (q < minQuality && q !== initialQualities[initialQualities.length - 1]) continue
   const data = renderAt(scale, q)
   smallest = data
   if (estimateDataUrlBytes(data) <= maxBytes) return data
  }

  // Gently downscale only if still over budget (avoid going below 640px unless truly oversized).
  const downscaleQualities = [0.58, 0.50, 0.44]
  for (let step = 0; step < 5; step++) {
   const nextScale = scale * 0.85
   const nextLongest = Math.round(longest * nextScale)
   if (step > 0 && nextLongest < 640 && estimateDataUrlBytes(smallest) <= maxBytes * 1.35) {
    break
   }
   scale = nextScale
   for (const q of downscaleQualities) {
    const data = renderAt(scale, q)
    smallest = data
    if (estimateDataUrlBytes(data) <= maxBytes) return data
   }
   if (Math.round(longest * scale) <= 480) break
  }

  if (estimateDataUrlBytes(smallest) <= maxBytes * 1.6 && smallest) {
   return smallest
  }
  throw Error('Image is too large')
 } finally {
  bitmap.close()
 }
}
