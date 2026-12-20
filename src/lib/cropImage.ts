export interface Area { x: number; y: number; width: number; height: number }

// Sharp enough for any screen, and much quicker to save and send than a full camera photo.
const MAX_CROP_SIDE = 1600
const MAX_PREVIEW_SOURCE_SIDE = 1400

function draw(source: CanvasImageSource, area: Area, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(area.width, area.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(area.width * scale))
  canvas.height = Math.max(1, Math.round(area.height * scale))
  // Read back right away, so keep it out of the graphics card.
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Canvas context is unavailable')
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** A small copy of the photo, so that previews don't have to read the huge original. */
export function makePreviewSource(image: HTMLImageElement) {
  const area = { x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight }
  return draw(image, area, MAX_PREVIEW_SOURCE_SIDE)
}

/** Cuts an area out of the small copy at once. The area is in pixels of the original photo. */
export function makeCropPreview(image: HTMLImageElement, source: HTMLCanvasElement, area: Area) {
  const scale = source.width / image.naturalWidth
  const scaled = { x: area.x * scale, y: area.y * scale, width: area.width * scale, height: area.height * scale }
  return draw(source, scaled, MAX_PREVIEW_SOURCE_SIDE).toDataURL('image/jpeg', 0.85)
}

/** Cuts the area out of the original photo, after the screen has had time to show the preview. */
export async function cropImage(image: HTMLImageElement, area: Area): Promise<Blob> {
  await new Promise((resolve) => window.setTimeout(resolve, 50))
  const canvas = draw(image, area, MAX_CROP_SIDE)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
  if (!blob) throw new Error('Canvas crop encoding failed')
  return blob
}
