// Tall enough for a gallery row on a sharp phone screen.
export const THUMBNAIL_HEIGHT = 640
// Smaller files open fast enough as they are.
const MIN_BYTES = 120_000
// Shown behind transparent pictures, because JPEG has no transparency. Same as the page background.
const BACKGROUND = '#f7f7f5'

let queue: Promise<unknown> = Promise.resolve()

async function drawThumbnail(url: string): Promise<Blob | null> {
  const image = new Image()
  image.src = url
  await image.decode()
  const scale = Math.min(1, THUMBNAIL_HEIGHT / image.naturalHeight)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = BACKGROUND
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82))
}

/**
 * Makes a light copy of a picture. Copies are made one at a time with pauses,
 * so that a phone stays responsive. Returns the original when a copy would not be lighter.
 */
export function makeThumbnail(url: string): Promise<Blob> {
  const job = queue.then(async () => {
    await new Promise((resolve) => window.setTimeout(resolve, 60))
    const original = await (await fetch(url)).blob()
    if (original.size < MIN_BYTES) return original
    const copy = await drawThumbnail(url)
    return copy && copy.size < original.size ? copy : original
  })
  queue = job.catch(() => {})
  return job
}
