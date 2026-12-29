// More ways to read a picture: the main shape, its edges, light and shadow,
// "what if" changes, a taste profile over many pictures, and the look of one picture put on another.
// All of it is plain measuring in the browser, without AI.

import { analyzePicture, drawSmall, toHex, toLab } from './visualAnalysis'
import type { PaletteColor, VisualPassport } from './visualAnalysis'

const SIDE = 200

/** Where the painter tapped on the figure, 0–1 across and down. */
export interface ShapeTap { x: number; y: number }
const shapeTaps = new WeakMap<HTMLImageElement, ShapeTap[]>()
/** The parts of the figure the painter pointed at, used for this picture's silhouette from now on. */
export function setShapeTaps(image: HTMLImageElement, taps: ShapeTap[]) {
  if (taps.length) shapeTaps.set(image, taps)
  else shapeTaps.delete(image)
}

interface LabPicture {
  width: number
  height: number
  lab: Float32Array
  taps?: ShapeTap[]
}

function readLab(image: HTMLImageElement, maxSide: number): LabPicture & { data: Uint8ClampedArray } {
  const { data, width, height } = drawSmall(image, maxSide)
  const lab = new Float32Array(width * height * 3)
  for (let i = 0; i < width * height; i++) {
    const [l, a, b] = toLab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])
    lab[i * 3] = l; lab[i * 3 + 1] = a; lab[i * 3 + 2] = b
  }
  return { data, width, height, lab, taps: shapeTaps.get(image) }
}

export function hexToLab(hex: string) {
  return toLab(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16))
}

/** Back from Lab to sRGB, 0–255, clipped. */
export function labToRgb(l: number, a: number, b: number): [number, number, number] {
  const fy = (l + 16) / 116, fx = fy + a / 500, fz = fy - b / 200
  const f = (t: number) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787)
  const x = f(fx) * 0.95047, y = f(fy), z = f(fz) * 1.08883
  const lr = 3.2406 * x - 1.5372 * y - 0.4986 * z
  const lg = -0.9689 * x + 1.8758 * y + 0.0415 * z
  const lb = 0.0557 * x - 0.204 * y + 1.057 * z
  const g = (c: number) => 255 * Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))
  return [g(lr), g(lg), g(lb)]
}

/** A soft copy of a field of numbers: three passes of a box blur. */
function blurField(values: Float32Array, width: number, height: number, radius: number) {
  let current = Float32Array.from(values)
  const r = Math.max(1, Math.round(radius))
  for (let pass = 0; pass < 3; pass++) {
    const across = new Float32Array(current.length)
    for (let y = 0; y < height; y++) {
      let sum = 0
      for (let x = -r; x <= r; x++) sum += current[y * width + Math.min(width - 1, Math.max(0, x))]
      for (let x = 0; x < width; x++) {
        across[y * width + x] = sum / (2 * r + 1)
        sum += current[y * width + Math.min(width - 1, x + r + 1)] - current[y * width + Math.max(0, x - r)]
      }
    }
    const down = new Float32Array(current.length)
    for (let x = 0; x < width; x++) {
      let sum = 0
      for (let y = -r; y <= r; y++) sum += across[Math.min(height - 1, Math.max(0, y)) * width + x]
      for (let y = 0; y < height; y++) {
        down[y * width + x] = sum / (2 * r + 1)
        sum += across[Math.min(height - 1, y + r + 1) * width + x] - across[Math.max(0, y - r) * width + x]
      }
    }
    current = down
  }
  return current
}

function sobel(field: Float32Array, width: number, height: number) {
  const at = (x: number, y: number) => field[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))]
  const magnitude = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)
      const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)
      magnitude[y * width + x] = Math.hypot(gx, gy) / 4
    }
  }
  return magnitude
}

const hueWord = (a: number, b: number) => {
  if (Math.hypot(a, b) < 5) return 'neutral'
  const hue = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360
  return hue < 105 || hue > 330 ? 'warm' : hue > 140 && hue < 310 ? 'cool' : 'neutral'
}

function toCanvas(width: number, height: number, fill: (out: Uint8ClampedArray) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  const out = context.createImageData(width, height)
  fill(out.data)
  context.putImageData(out, 0, 0)
  return canvas
}

// --- the main shape ----------------------------------------------------------

export interface Silhouette {
  /** The main shapes dark on light, as a painter would block them in. */
  url: string
  share: number
  parts: number
  /** How spread out the outline is: 1 for a circle, more for stars and branches. */
  spread: number
  label: string
  note: string
  /** How much of each of 24 × 24 parts of the picture the figure covers, row by row, to compare figures. */
  grid: number[]
}

/** Groups the border of the picture into a few background colours, then keeps what differs from all of them. */
function maskByBorder({ lab, width, height }: LabPicture) {
  const count = width * height
  const border: number[] = []
  const ring = Math.max(2, Math.round(Math.min(width, height) * 0.03))
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x < ring || y < ring || x >= width - ring || y >= height - ring) border.push(y * width + x)
    }
  }
  // Four background colours from the border, by a few rounds of k-means.
  const k = 4
  const centres = Array.from({ length: k }, (_, n) => {
    const i = border[Math.floor((n + 0.5) / k * border.length)]
    return [lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]]
  })
  let sizes4 = centres.map(() => 0)
  for (let round = 0; round < 8; round++) {
    const sums = centres.map(() => [0, 0, 0, 0])
    for (const i of border) {
      let best = 0, bestD = Infinity
      centres.forEach((c, n) => {
        const d = (lab[i * 3] - c[0]) ** 2 + (lab[i * 3 + 1] - c[1]) ** 2 + (lab[i * 3 + 2] - c[2]) ** 2
        if (d < bestD) { bestD = d; best = n }
      })
      sums[best][0] += lab[i * 3]; sums[best][1] += lab[i * 3 + 1]; sums[best][2] += lab[i * 3 + 2]; sums[best][3]++
    }
    sums.forEach((s, n) => { if (s[3]) centres[n] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]] })
    sizes4 = sums.map((s) => s[3])
  }
  // A colour that touches the border only a little, like a shape cut by the frame, is not background.
  const background = centres.filter((_, n) => sizes4[n] >= border.length * 0.1)
  // Also what stands apart from its own surroundings, so a shape near the frame is still found.
  const channel = (k: number) => blurField(Float32Array.from({ length: count }, (_, i) => lab[i * 3 + k]), width, height, Math.max(width, height) / 7)
  const aroundL = channel(0), aroundA = channel(1), aroundB = channel(2)
  const far = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    let nearest = Infinity
    for (const c of background) {
      nearest = Math.min(nearest, Math.hypot(lab[i * 3] - c[0], (lab[i * 3 + 1] - c[1]) * 1.5, (lab[i * 3 + 2] - c[2]) * 1.5))
    }
    const local = Math.hypot(lab[i * 3] - aroundL[i], (lab[i * 3 + 1] - aroundA[i]) * 1.5, (lab[i * 3 + 2] - aroundB[i]) * 1.5)
    far[i] = (nearest + local) / 2
  }
  const smooth = blurField(far, width, height, 1.5)
  const mask = new Uint8Array(count)
  for (let i = 0; i < count; i++) mask[i] = smooth[i] > 16 ? 1 : 0

  return mask
}

/** Keeps the large pieces of a mask only, at most four, and fills their holes. */
function cleanMask(first: Uint8Array, width: number, height: number) {
  const count = width * height
  let mask = first
  // Keep the large pieces only, then fill their holes.
  const piece = new Int32Array(count).fill(-1)
  const sizes: number[] = []
  const stack: number[] = []
  for (let start = 0; start < count; start++) {
    if (!mask[start] || piece[start] >= 0) continue
    const id = sizes.length
    let size = 0
    stack.push(start)
    piece[start] = id
    while (stack.length) {
      const i = stack.pop()!
      size++
      const x = i % width, y = (i - x) / width
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y > 0 ? i - width : -1, y < height - 1 ? i + width : -1]) {
        if (j >= 0 && mask[j] && piece[j] < 0) { piece[j] = id; stack.push(j) }
      }
    }
    sizes.push(size)
  }
  const kept = new Set(sizes.map((size, id) => ({ size, id })).filter(({ size }) => size >= count * 0.012).sort((p, q) => q.size - p.size).slice(0, 4).map(({ id }) => id))
  mask = mask.map((_, i) => (piece[i] >= 0 && kept.has(piece[i]) ? 1 : 0))
  const outside = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    const x = i % width, y = (i - x) / width
    if ((x === 0 || y === 0 || x === width - 1 || y === height - 1) && !mask[i]) { outside[i] = 1; stack.push(i) }
  }
  while (stack.length) {
    const i = stack.pop()!
    const x = i % width, y = (i - x) / width
    for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y > 0 ? i - width : -1, y < height - 1 ? i + width : -1]) {
      if (j >= 0 && !mask[j] && !outside[j]) { outside[j] = 1; stack.push(j) }
    }
  }
  for (let i = 0; i < count; i++) if (!outside[i]) mask[i] = 1
  return { mask, parts: kept.size }
}

/**
 * The main shapes. First what differs from the border colours; when that takes in most of the
 * picture, as with a busy background around a person, the picture is split into light and dark
 * instead, as a painter blocks in a notan, and the side the border has less of is the shape.
 */
function findShapeMask(picture: LabPicture) {
  if (picture.taps?.length) return maskFromTaps(picture, picture.taps)
  const { width, height } = picture
  const count = width * height
  const first = cleanMask(maskByBorder(picture), width, height)
  let share = 0, edge = 0, edgeCount = 0
  for (let i = 0; i < count; i++) {
    share += first.mask[i]
    const x = i % width, y = (i - x) / width
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) { edgeCount++; edge += first.mask[i] }
  }
  share /= count
  if (share < 0.4 && edge / edgeCount < 0.25) return first
  const { tone, best } = lightAndDark(picture)
  let lightEdge = 0
  for (let i = 0; i < count; i++) {
    const x = i % width, y = (i - x) / width
    if ((x === 0 || y === 0 || x === width - 1 || y === height - 1) && tone[i] > best) lightEdge++
  }
  // Each side of light and dark, cleaned: the figure is the one that keeps off the frame.
  const sides = [lightEdge < edgeCount / 2, lightEdge >= edgeCount / 2].map((lightShape) => {
    const notan = new Uint8Array(count)
    for (let i = 0; i < count; i++) notan[i] = (tone[i] > best) === lightShape ? 1 : 0
    const cleaned = cleanMask(notan, width, height)
    let area = 0, touch = 0
    for (let i = 0; i < count; i++) {
      if (!cleaned.mask[i]) continue
      area++
      const x = i % width, y = (i - x) / width
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touch++
    }
    return { ...cleaned, share: area / count, touch: touch / edgeCount }
  }).filter((side) => side.share > 0.03 && side.share < 0.6)
  sides.sort((p, q) => p.touch - q.touch)
  const second = sides[0]
  if (!second) return first
  return second.touch < edge / edgeCount || second.share < share ? second : first
}

/** Light and dark, cut where the two halves of the tones are best apart (Otsu), on slightly blurred tones. */
function lightAndDark({ lab, width, height }: LabPicture) {
  const count = width * height
  const histogram = new Float64Array(101)
  for (let i = 0; i < count; i++) histogram[Math.max(0, Math.min(100, Math.round(lab[i * 3])))]++
  let total = 0
  for (let v = 0; v <= 100; v++) total += v * histogram[v]
  let below = 0, belowSum = 0, best = 50, bestScore = -1
  for (let v = 0; v < 100; v++) {
    below += histogram[v]; belowSum += v * histogram[v]
    const above = count - below
    if (!below || !above) continue
    const gap = belowSum / below - (total - belowSum) / above
    const score = below * above * gap * gap
    if (score > bestScore) { bestScore = score; best = v }
  }
  const tone = blurField(Float32Array.from({ length: count }, (_, i) => lab[i * 3]), width, height, 1.2)
  return { tone, best }
}

/** Grows or shrinks a mask by one pixel in every direction. */
function spread(mask: Uint8Array, width: number, height: number, grow: boolean) {
  const out = new Uint8Array(mask.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let any = false, all = true
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const v = mask[Math.min(height - 1, Math.max(0, y + dy)) * width + Math.min(width - 1, Math.max(0, x + dx))]
        if (v) any = true
        else all = false
      }
      out[y * width + x] = (grow ? any : all) ? 1 : 0
    }
  }
  return out
}

/** Every part the painter tapped, together, with the holes between them filled. */
function maskFromTaps(picture: LabPicture, taps: ShapeTap[]) {
  const { width, height } = picture
  const joined = new Uint8Array(width * height)
  for (const tap of taps) maskFromTap(picture, tap).mask.forEach((v, i) => { if (v) joined[i] = 1 })
  return { mask: closeMask(joined, width, height), parts: taps.length }
}

/** Fills whatever the mask closes in, so the frame cannot be reached from it. */
function closeMask(mask: Uint8Array, width: number, height: number) {
  const count = width * height
  const outside = new Uint8Array(count)
  const stack: number[] = []
  for (let i = 0; i < count; i++) {
    const x = i % width, y = (i - x) / width
    if ((x === 0 || y === 0 || x === width - 1 || y === height - 1) && !mask[i]) { outside[i] = 1; stack.push(i) }
  }
  while (stack.length) {
    const i = stack.pop()!
    const x = i % width, y = (i - x) / width
    for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y > 0 ? i - width : -1, y < height - 1 ? i + width : -1]) {
      if (j >= 0 && !mask[j] && !outside[j]) { outside[j] = 1; stack.push(j) }
    }
  }
  return mask.map((_, i) => (outside[i] ? 0 : 1))
}

/**
 * The figure the painter tapped: everything close in colour to the place under the finger, cut where the
 * colours of the figure and of the rest are best apart, and kept off thin bridges to the background.
 */
function maskFromTap(picture: LabPicture, tap: ShapeTap) {
  const { lab, width, height } = picture
  const count = width * height
  const tx = Math.min(width - 1, Math.max(0, Math.floor(tap.x * width)))
  const ty = Math.min(height - 1, Math.max(0, Math.floor(tap.y * height)))
  const channel = (c: number) => blurField(Float32Array.from({ length: count }, (_, i) => lab[i * 3 + c]), width, height, 1.2)
  const [L, A, B] = [channel(0), channel(1), channel(2)]
  // The colour under the finger, from a small patch around it.
  const near: number[][] = [[], [], []]
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const x = tx + dx, y = ty + dy
    if (x < 0 || y < 0 || x >= width || y >= height) continue
    const i = y * width + x
    near[0].push(L[i]); near[1].push(A[i]); near[2].push(B[i])
  }
  const median = (values: number[]) => values.sort((p, q) => p - q)[values.length >> 1]
  const [l0, a0, b0] = near.map(median)
  // Light and shade on the figure count for less than a change of colour.
  const distance = Float32Array.from({ length: count }, (_, i) => Math.hypot((L[i] - l0) * 0.5, A[i] - a0, B[i] - b0))
  const histogram = new Float64Array(121)
  for (let i = 0; i < count; i++) histogram[Math.min(120, Math.round(distance[i]))]++
  let total = 0
  for (let v = 0; v <= 120; v++) total += v * histogram[v]
  let below = 0, belowSum = 0, cut = 12, bestScore = -1
  for (let v = 0; v < 120; v++) {
    below += histogram[v]; belowSum += v * histogram[v]
    const above = count - below
    if (!below || !above) continue
    const gap = belowSum / below - (total - belowSum) / above
    const score = below * above * gap * gap
    if (score > bestScore) { bestScore = score; cut = v }
  }
  cut = Math.max(6, Math.min(16, cut))
  const side = Uint8Array.from({ length: count }, (_, i) => (distance[i] <= cut ? 1 : 0))
  const opened = spread(spread(spread(spread(side, width, height, false), width, height, false), width, height, true), width, height, true)
  // The nearest kept pixel to the tap, in case the tap fell on a thin part.
  let start = -1
  for (let r = 0; r < 12 && start < 0; r++) {
    for (let dy = -r; dy <= r && start < 0; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = tx + dx, y = ty + dy
      if (x >= 0 && y >= 0 && x < width && y < height && opened[y * width + x]) { start = y * width + x; break }
    }
  }
  const base = start >= 0 ? opened : side
  if (start < 0) start = ty * width + tx
  const picked = new Uint8Array(count)
  const stack = [start]
  picked[start] = 1
  while (stack.length) {
    const i = stack.pop()!
    const x = i % width, y = (i - x) / width
    for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y > 0 ? i - width : -1, y < height - 1 ? i + width : -1]) {
      if (j >= 0 && base[j] && !picked[j]) { picked[j] = 1; stack.push(j) }
    }
  }
  // Fill its holes.
  const outside = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    const x = i % width, y = (i - x) / width
    if ((x === 0 || y === 0 || x === width - 1 || y === height - 1) && !picked[i]) { outside[i] = 1; stack.push(i) }
  }
  while (stack.length) {
    const i = stack.pop()!
    const x = i % width, y = (i - x) / width
    for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y > 0 ? i - width : -1, y < height - 1 ? i + width : -1]) {
      if (j >= 0 && !picked[j] && !outside[j]) { outside[j] = 1; stack.push(j) }
    }
  }
  for (let i = 0; i < count; i++) if (!outside[i]) picked[i] = 1
  return { mask: picked, parts: 1 }
}

function drawSilhouette(mask: Uint8Array, width: number, height: number) {
  // Drawn small, then enlarged smoothly and cut at half, so the outline comes out round.
  const small = toCanvas(width, height, (out) => {
    for (let i = 0; i < mask.length; i++) { const v = mask[i] ? 0 : 255; out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v; out[i * 4 + 3] = 255 }
  })
  const scale = 4
  const big = document.createElement('canvas')
  big.width = width * scale
  big.height = height * scale
  const context = big.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  context.drawImage(small, 0, 0, big.width, big.height)
  const pixels = context.getImageData(0, 0, big.width, big.height)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const inside = pixels.data[i] < 128
    pixels.data[i] = inside ? 38 : 245; pixels.data[i + 1] = inside ? 38 : 245; pixels.data[i + 2] = inside ? 38 : 244
  }
  context.putImageData(pixels, 0, 0)
  return big.toDataURL('image/png')
}

function describeSilhouette(mask: Uint8Array, width: number, height: number, parts: number): Omit<Silhouette, 'url' | 'grid'> {
  let area = 0, edge = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (!mask[i]) continue
      area++
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - width] || !mask[i + width]) edge++
    }
  }
  const share = area / (width * height)
  // The outline against that of a circle of the same area.
  const spread = area ? (edge * 1.1) / (2 * Math.sqrt(Math.PI * area)) : 0
  const shape = spread > 2.2 ? 'open, spiky shape' : spread > 1.5 ? 'shape with some reach' : 'compact shape'
  if (share < 0.02) return { share, parts, spread, label: 'Not clear', note: 'No shape stands apart from the background' }
  if (share > 0.6) return { share, parts, spread, label: 'Fills the frame', note: `The main shape covers ${Math.round(share * 100)}% of the picture` }
  return {
    share,
    parts,
    spread,
    label: parts <= 3 ? 'Clear' : 'Broken up',
    note: `${parts === 1 ? 'One' : parts} ${parts === 1 ? 'shape' : 'shapes'}, ${Math.round(share * 100)}% of the picture, ${shape}`,
  }
}

// --- edges -------------------------------------------------------------------

export interface EdgeKinds {
  url: string
  hard: number
  soft: number
  lost: number
  label: string
}

/** Hard, soft and lost edges along the main shape, drawn over a faded picture. */
function findEdgeKinds({ lab, width, height }: LabPicture, mask: Uint8Array): EdgeKinds {
  const count = width * height
  const light = new Float32Array(count)
  for (let i = 0; i < count; i++) light[i] = lab[i * 3]
  const magnitude = sobel(light, width, height)
  const kind = new Uint8Array(count)
  let hard = 0, soft = 0, lost = 0
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x
      const outline = mask[i] && (!mask[i - 1] || !mask[i + 1] || !mask[i - width] || !mask[i + width])
      // The strongest edge just around this point of the outline.
      let m = magnitude[i]
      if (outline) for (const j of [i - 1, i + 1, i - width, i + width, i - width - 1, i - width + 1, i + width - 1, i + width + 1]) m = Math.max(m, magnitude[j])
      if (outline) {
        if (m >= 14) { kind[i] = 1; hard++ } else if (m >= 5) { kind[i] = 2; soft++ } else { kind[i] = 3; lost++ }
      } else if (magnitude[i] >= 14) kind[i] = 4
    }
  }
  const total = hard + soft + lost || 1
  const canvas = toCanvas(width, height, (out) => {
    for (let i = 0; i < count; i++) {
      const grey = 40 + lab[i * 3] * 0.6
      const [r, g, b] = kind[i] === 1 ? [239, 68, 68] : kind[i] === 2 ? [56, 189, 248] : kind[i] === 3 ? [250, 204, 21] : kind[i] === 4 ? [grey + 60, grey + 60, grey + 60] : [grey, grey, grey]
      out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b; out[i * 4 + 3] = 255
    }
  })
  const h = hard / total, s = soft / total, l = lost / total
  const label = hard + soft + lost === 0 ? 'No main shape' : h > 0.6 ? 'Mostly hard' : s > 0.5 ? 'Mostly soft' : l > 0.35 ? 'Many lost edges' : 'Hard and soft mixed'
  return { url: canvas.toDataURL('image/png'), hard: h, soft: s, lost: l, label }
}

// --- light and shadow --------------------------------------------------------

export interface LightShadow {
  light: string
  shadow: string
  label: string
  /** Where the light comes from, as a direction in parts of the picture; null when it is even. */
  from: { x: number; y: number; label: string } | null
}

function findLightShadow({ lab, width, height }: LabPicture, mask: Uint8Array): LightShadow {
  const count = width * height
  const order = Array.from({ length: count }, (_, i) => i).sort((p, q) => lab[p * 3] - lab[q * 3])
  const average = (from: number, to: number) => {
    const sum = [0, 0, 0]
    for (let n = Math.floor(from * count); n < Math.floor(to * count); n++) { const i = order[n]; sum[0] += lab[i * 3]; sum[1] += lab[i * 3 + 1]; sum[2] += lab[i * 3 + 2] }
    const size = Math.max(1, Math.floor(to * count) - Math.floor(from * count))
    return sum.map((v) => v / size) as [number, number, number]
  }
  const lightLab = average(0.9, 0.995), shadowLab = average(0.05, 0.3)
  const lightWord = hueWord(lightLab[1], lightLab[2]), shadowWord = hueWord(shadowLab[1], shadowLab[2])
  // Warmth along the yellow–blue and red–green axes: is the shadow cooler than the light?
  const warmth = (c: number[]) => c[2] + c[1] * 0.3
  const gap = warmth(lightLab) - warmth(shadowLab)
  const relation = gap > 4 ? 'shadows cooler than the light' : gap < -4 ? 'shadows warmer than the light' : 'same temperature in light and shadow'
  const label = `${lightWord[0].toUpperCase()}${lightWord.slice(1)} light, ${shadowWord} shadows`

  // Inside the main shape, the side where the lightest parts gather is the side the light comes from.
  let areaX = 0, areaY = 0, area = 0
  for (let i = 0; i < count; i++) if (mask[i]) { areaX += i % width; areaY += Math.floor(i / width); area++ }
  let from: LightShadow['from'] = null
  if (area > count * 0.02) {
    const inside = order.filter((i) => mask[i])
    const top = inside.slice(Math.floor(inside.length * 0.85))
    let lx = 0, ly = 0
    for (const i of top) { lx += i % width; ly += Math.floor(i / width) }
    const size = Math.sqrt(area)
    const dx = (lx / top.length - areaX / area) / size, dy = (ly / top.length - areaY / area) / size
    if (Math.hypot(dx, dy) > 0.08) {
      const words = [dy < -0.05 ? 'top' : dy > 0.05 ? 'bottom' : '', dx < -0.05 ? 'left' : dx > 0.05 ? 'right' : ''].filter(Boolean).join(' ')
      from = { x: dx, y: dy, label: `From the ${words}` }
    }
  }
  return {
    light: toHex(...labToRgb(...lightLab)),
    shadow: toHex(...labToRgb(...shadowLab)),
    label: `${label}: ${relation}`,
    from,
  }
}

// --- everything at once ------------------------------------------------------

export interface VisualExtras {
  silhouette: Silhouette
  edges: EdgeKinds
  light: LightShadow
}

/** The figure on a coarse grid: the share of each part it covers. */
function maskGrid(mask: Uint8Array, width: number, height: number, side = 24) {
  const sum = new Float32Array(side * side), n = new Float32Array(side * side)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = Math.min(side - 1, Math.floor(y * side / height)) * side + Math.min(side - 1, Math.floor(x * side / width))
      sum[cell] += mask[y * width + x] ? 1 : 0
      n[cell]++
    }
  }
  return Array.from(sum, (v, c) => (n[c] ? Math.round(v / n[c] * 100) / 100 : 0))
}

export function analyzeExtras(image: HTMLImageElement): VisualExtras {
  const picture = readLab(image, SIDE)
  const { mask, parts } = findShapeMask(picture)
  return {
    silhouette: { url: drawSilhouette(mask, picture.width, picture.height), ...describeSilhouette(mask, picture.width, picture.height, parts), grid: maskGrid(mask, picture.width, picture.height) },
    edges: findEdgeKinds(picture, mask),
    light: findLightShadow(picture, mask),
  }
}

// --- what if -----------------------------------------------------------------

/**
 * Small points much lighter than what is around them, like a string of city lights: an accent
 * even when they are pale. Large light shapes, like a figure, are left alone.
 */
function findSparkles(lab: Float32Array, soft: Uint8ClampedArray, width: number, height: number) {
  const count = width * height
  const bright = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    const around = toLab(soft[i * 4], soft[i * 4 + 1], soft[i * 4 + 2])[0]
    // Only on a dark ground, so the light fur of a figure is not taken for a string of lights.
    if (lab[i * 3] - around > 10 && around < 40) bright[i] = 1
  }
  const out = new Uint8Array(count)
  const seen = new Uint8Array(count)
  const limit = Math.max(6, count * 0.0015)
  const stack: number[] = [], piece: number[] = []
  for (let start = 0; start < count; start++) {
    if (!bright[start] || seen[start]) continue
    stack.push(start); seen[start] = 1; piece.length = 0
    while (stack.length) {
      const i = stack.pop()!
      piece.push(i)
      const x = i % width
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j >= 0 && j < count && bright[j] && !seen[j]) { seen[j] = 1; stack.push(j) }
      }
    }
    if (piece.length > limit) continue
    // Lights stand alone on the dark: a speck at the edge of a light figure is not one.
    let ring = 0, ringCount = 0
    for (const i of piece) {
      const x = i % width
      for (const j of [x > 2 ? i - 3 : -1, x < width - 3 ? i + 3 : -1, i - 3 * width, i + 3 * width]) {
        if (j >= 0 && j < count && !bright[j]) { ring = Math.max(ring, lab[j * 3]); ringCount++ }
      }
    }
    if (ringCount && ring > 45) continue
    // A little around each point too, so its glow goes with it.
    for (const i of piece) {
      const x = i % width
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx, j = i + dy * width + dx
        if (xx >= 0 && xx < width && j >= 0 && j < count) out[j] = 1
      }
    }
  }
  return out
}

/** Parts of a scheme that are hidden: for each, the colour and one point inside it. */
/** A part to hide: the scheme patch under a tapped point, or an area drawn round, in parts of the picture. */
export type HiddenPart = { x: number; y: number } | { outline: [number, number][] }

// Saved versions with parts hidden, per picture, on this device.
export const savedVersionsKey = (pictureKey: string) => `outfeeder:hidden-saved:${pictureKey}`

export function readSavedVersions(pictureKey: string): HiddenPart[][] {
  try {
    const value = JSON.parse(localStorage.getItem(savedVersionsKey(pictureKey)) ?? '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

/** The original, or the number of a saved version. */
export type Chosen = 'original' | number

/** The patch of the scheme under a point: all touching points of the same colour. */
function schemePatch(index: Uint8Array, width: number, height: number, part: { x: number; y: number }, into: Uint8Array) {
  const start = Math.min(height - 1, Math.floor(part.y * height)) * width + Math.min(width - 1, Math.floor(part.x * width))
  const label = index[start]
  const stack = [start]
  into[start] = 1
  while (stack.length) {
    const i = stack.pop()!
    const x = i % width
    for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
      if (j >= 0 && j < index.length && !into[j] && index[j] === label) { into[j] = 1; stack.push(j) }
    }
  }
}

/**
 * Fills the hidden points from the kept ones around them, near ones counting most: the picture is
 * averaged down to smaller and smaller copies over the kept points only, then the holes are filled
 * back up from those copies. Big holes get the colour of their wide surroundings, small ones of
 * their close ones.
 */
function fillHoles(data: Uint8ClampedArray, keep: Float32Array, width: number, height: number) {
  type Level = { w: number; h: number; colour: Float32Array; weight: Float32Array }
  const first: Level = { w: width, h: height, colour: new Float32Array(width * height * 3), weight: Float32Array.from(keep) }
  for (let i = 0; i < width * height; i++) for (let c = 0; c < 3; c++) first.colour[i * 3 + c] = data[i * 4 + c] * keep[i]
  const levels = [first]
  while (levels[levels.length - 1].w > 1 || levels[levels.length - 1].h > 1) {
    const upper = levels[levels.length - 1]
    const w = Math.max(1, Math.ceil(upper.w / 2)), h = Math.max(1, Math.ceil(upper.h / 2))
    const colour = new Float32Array(w * h * 3), weight = new Float32Array(w * h)
    for (let y = 0; y < upper.h; y++) {
      for (let x = 0; x < upper.w; x++) {
        const from = y * upper.w + x, to = (y >> 1) * w + (x >> 1)
        weight[to] += upper.weight[from]
        for (let c = 0; c < 3; c++) colour[to * 3 + c] += upper.colour[from * 3 + c]
      }
    }
    levels.push({ w, h, colour, weight })
  }
  // Back up: a point with little kept around it takes the colour of the smaller copy.
  for (let n = levels.length - 2; n >= 0; n--) {
    const level = levels[n], lower = levels[n + 1]
    for (let y = 0; y < level.h; y++) {
      for (let x = 0; x < level.w; x++) {
        const i = y * level.w + x
        const known = Math.min(1, level.weight[i])
        if (known >= 1) continue
        // The smaller copy read smoothly between its points, so the fill has no blocks.
        const fx = Math.min(lower.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), fy = Math.min(lower.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5))
        const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(lower.w - 1, x0 + 1), y1 = Math.min(lower.h - 1, y0 + 1)
        const tx = fx - x0, ty = fy - y0
        const corners: [number, number][] = [[y0 * lower.w + x0, (1 - tx) * (1 - ty)], [y0 * lower.w + x1, tx * (1 - ty)], [y1 * lower.w + x0, (1 - tx) * ty], [y1 * lower.w + x1, tx * ty]]
        const scale = level.weight[i] > 0 ? 1 / level.weight[i] : 0
        for (let c = 0; c < 3; c++) {
          let fill = 0
          for (const [j, share] of corners) fill += lower.colour[j * 3 + c] / (lower.weight[j] || 1) * share
          const own = level.colour[i * 3 + c] * scale
          level.colour[i * 3 + c] = own * known + fill * (1 - known)
        }
        level.weight[i] = 1
      }
    }
  }
  for (let i = 0; i < width * height; i++) {
    if (keep[i] >= 1) continue
    for (let c = 0; c < 3; c++) data[i * 4 + c] = first.colour[i * 3 + c]
  }
}

/**
 * The picture with some patches of its scheme taken away and filled from what is around them,
 * to see what the picture does without them.
 */
export function renderHidden(image: HTMLImageElement, scheme: { index: Uint8Array; width: number; height: number }, parts: HiddenPart[], maxSide = 900) {
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
  const width = Math.max(1, Math.round(image.naturalWidth * scale)), height = Math.max(1, Math.round(image.naturalHeight * scale))
  const hidden = new Uint8Array(scheme.width * scheme.height)
  for (const part of parts) if ('x' in part) schemePatch(scheme.index, scheme.width, scheme.height, part, hidden)

  // The hole at full size, a little larger so no rim stays.
  const hole = toCanvas(scheme.width, scheme.height, (out) => {
    for (let i = 0; i < hidden.length; i++) { out[i * 4 + 3] = hidden[i] ? 255 : 0 }
  })
  // Areas drawn round are filled in on the same hole.
  const holeDrawing = hole.getContext('2d')!
  holeDrawing.fillStyle = '#000'
  for (const part of parts) {
    if (!('outline' in part) || part.outline.length < 3) continue
    holeDrawing.beginPath()
    part.outline.forEach(([x, y], n) => (n ? holeDrawing.lineTo(x * scheme.width, y * scheme.height) : holeDrawing.moveTo(x * scheme.width, y * scheme.height)))
    holeDrawing.closePath()
    holeDrawing.fill()
  }
  const holeBig = document.createElement('canvas')
  holeBig.width = width
  holeBig.height = height
  const holeContext = holeBig.getContext('2d')!
  holeContext.filter = `blur(${Math.max(2, width / 120)}px)`
  holeContext.drawImage(hole, 0, 0, width, height)
  holeContext.filter = 'none'
  holeContext.globalCompositeOperation = 'source-in'
  holeContext.fillStyle = '#000'
  holeContext.fillRect(0, 0, width, height)

  // The picture, and how much of each point is kept (1) or hidden (0).
  const base = document.createElement('canvas')
  base.width = width
  base.height = height
  const baseContext = base.getContext('2d', { willReadFrequently: true })!
  baseContext.drawImage(image, 0, 0, width, height)
  const pixels = baseContext.getImageData(0, 0, width, height)
  const holeAlpha = holeBig.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, width, height).data
  const keep = new Float32Array(width * height)
  for (let i = 0; i < keep.length; i++) keep[i] = holeAlpha[i * 4 + 3] > 20 ? 0 : 1
  fillHoles(pixels.data, keep, width, height)
  baseContext.putImageData(pixels, 0, 0)
  const out = base
  return out
}

/** The picture drawn small, already flipped, cropped, padded or softened when the change needs it. */
function readChanged(image: HTMLImageElement, kind: WhatIf, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
  const width = Math.max(1, Math.round(image.naturalWidth * scale)), height = Math.max(1, Math.round(image.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  if (kind === 'mirror') { context.translate(width, 0); context.scale(-1, 1) }
  if (kind === 'soft') context.filter = `blur(${Math.max(1.5, Math.max(width, height) / 160)}px)`
  if (kind === 'sharper') {
    // Sharper: the picture minus a soft copy of itself, added back.
    context.drawImage(image, 0, 0, width, height)
    const plain = context.getImageData(0, 0, width, height)
    context.filter = `blur(${Math.max(1, Math.max(width, height) / 300)}px)`
    context.drawImage(image, 0, 0, width, height)
    context.filter = 'none'
    const soft = context.getImageData(0, 0, width, height)
    for (let i = 0; i < plain.data.length; i += 4) for (let c = 0; c < 3; c++) plain.data[i + c] = plain.data[i + c] + (plain.data[i + c] - soft.data[i + c]) * 1.5
    context.putImageData(plain, 0, 0)
  }
  if (kind === 'soft-background') {
    // The figures stay sharp over a blurred copy of the whole picture.
    context.filter = `blur(${Math.max(3, Math.max(width, height) / 70)}px)`
    context.drawImage(image, 0, 0, width, height)
    context.filter = 'none'
    const blurred = context.getImageData(0, 0, width, height)
    context.drawImage(image, 0, 0, width, height)
    const sharp = context.getImageData(0, 0, width, height)
    const small = readLab(image, SIDE)
    const { soft: figure } = softMask(small)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const keep = Math.min(1, maskAt(figure, small.width, small.height, (x + 0.5) / width, (y + 0.5) / height) * 1.5)
        const i = (y * width + x) * 4
        for (let c = 0; c < 3; c++) sharp.data[i + c] = sharp.data[i + c] * keep + blurred.data[i + c] * (1 - keep)
      }
    }
    context.putImageData(sharp, 0, 0)
  }
  if (kind === 'tighter') {
    const w = image.naturalWidth * 0.72, h = image.naturalHeight * 0.72
    context.drawImage(image, (image.naturalWidth - w) / 2, (image.naturalHeight - h) / 2, w, h, 0, 0, width, height)
  } else if (kind === 'wider') {
    // The edge colours carried outwards, with the picture smaller in the middle.
    context.filter = `blur(${Math.round(Math.max(width, height) / 25)}px)`
    context.drawImage(image, -width * 0.1, -height * 0.1, width * 1.2, height * 1.2)
    context.filter = 'none'
    context.drawImage(image, width * 0.17, height * 0.17, width * 0.66, height * 0.66)
  } else if (kind !== 'sharper' && kind !== 'soft-background') context.drawImage(image, 0, 0, width, height)
  const data = context.getImageData(0, 0, width, height).data
  const lab = new Float32Array(width * height * 3)
  for (let i = 0; i < width * height; i++) {
    const [l, a, b] = toLab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])
    lab[i * 3] = l; lab[i * 3 + 1] = a; lab[i * 3 + 2] = b
  }
  return { data, width, height, lab }
}

export type WhatIf = 'no-accents' | 'cold' | 'warmer' | 'flat' | 'strong' | 'no-light-spot' | 'lighter' | 'darker' | 'clean' | 'vivid' | 'no-colour' | 'soft' | 'mirror' | 'tighter' | 'wider' | 'grain' | 'sharper' | 'soft-background'

export const WHAT_IFS: { key: WhatIf; label: string; note: string }[] = [
  { key: 'no-accents', label: 'No accents', note: 'The small bright colours are taken away' },
  { key: 'cold', label: 'Cold', note: 'Warm colours turn cool and cool turn warm' },
  { key: 'flat', label: 'Low contrast', note: 'Lights and darks are brought close' },
  { key: 'no-light-spot', label: 'No light spot', note: 'The lightest parts are darkened to the middle' },
  { key: 'clean', label: 'Digital', note: 'Pure black and white, brighter colours' },
  { key: 'warmer', label: 'Warmer', note: 'Everything pushed towards yellow and orange' },
  { key: 'strong', label: 'High contrast', note: 'Lights lighter and darks darker' },
  { key: 'lighter', label: 'Lighter', note: 'The whole picture in light tones' },
  { key: 'darker', label: 'Darker', note: 'The whole picture in dark tones' },
  { key: 'vivid', label: 'Vivid', note: 'Colours twice as strong' },
  { key: 'no-colour', label: 'No colour', note: 'Only light and dark are left' },
  { key: 'soft', label: 'Soft focus', note: 'Details and sharp edges are softened' },
  { key: 'mirror', label: 'Mirrored', note: 'Left and right swapped: does it still lead the eye the same way?' },
  { key: 'tighter', label: 'Tighter crop', note: 'Less space around the figures' },
  { key: 'wider', label: 'More space', note: 'More empty space around the picture' },
  { key: 'grain', label: 'Film grain', note: 'Fine grain over the whole picture' },
  { key: 'sharper', label: 'Sharper', note: 'Edges and details made crisper' },
  { key: 'soft-background', label: 'Soft background', note: 'The background blurred, the figures sharp' },
]

export const sortKey = (pictureKey: string) => `outfeeder:whatif-sort:${pictureKey}`

/** How the painter sorted the changed pictures: looks fine or looks worse. */
export function readSort(pictureKey: string): Partial<Record<WhatIf, 'fine' | 'worse'>> {
  try {
    const value = JSON.parse(localStorage.getItem(sortKey(pictureKey)) ?? '{}')
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

/** Chosen pictures in the order they stand in the list: the original first, then the list, Looks fine, Looks worse. */
export function inListOrder(pictureKey: string, chosen: IfChoice[]) {
  const sort = readSort(pictureKey)
  const place = (entry: IfChoice) => entry === 'original' ? -1
    : (sort[entry] === 'fine' ? 100 : sort[entry] === 'worse' ? 200 : 0) + WHAT_IFS.findIndex((item) => item.key === entry)
  return [...chosen].sort((a, b) => place(a) - place(b))
}

/** A changed picture, or the original, chosen to compare. */
export type IfChoice = WhatIf | 'original'

/** What each change tests: if it makes the picture worse, this quality matters in it. */
export type Quality = 'accents' | 'temperature' | 'contrast' | 'lightness' | 'film' | 'saturation' | 'detail' | 'direction' | 'space' | 'texture' | 'depth'

export const QUALITY_OF: Record<WhatIf, Quality> = {
  'no-accents': 'accents', cold: 'temperature', warmer: 'temperature', flat: 'contrast', strong: 'contrast',
  'no-light-spot': 'lightness', lighter: 'lightness', darker: 'lightness', clean: 'film', vivid: 'saturation',
  'no-colour': 'saturation', soft: 'detail', sharper: 'detail', mirror: 'direction', tighter: 'space', wider: 'space',
  grain: 'texture', 'soft-background': 'depth',
}

export const QUALITY_NAMES: Record<Quality, string> = {
  accents: 'the small bright accents', temperature: 'the warmth of the colours', contrast: 'the contrast',
  lightness: 'how light and dark it is', film: 'the soft film blacks and whites', saturation: 'how strong the colours are',
  detail: 'how sharp it is', direction: 'which way it leads the eye', space: 'the space around the figures',
  texture: 'the smooth surface', depth: 'the sharp background',
}

/** From the sorting: the qualities that matter (a change made it worse) and those that can change. */
export function qualitiesFrom(sort: Partial<Record<WhatIf, 'fine' | 'worse'>>) {
  const matters = new Set<Quality>(), free = new Set<Quality>()
  for (const [kind, verdict] of Object.entries(sort) as [WhatIf, 'fine' | 'worse'][]) {
    if (verdict === 'worse') matters.add(QUALITY_OF[kind])
  }
  for (const [kind, verdict] of Object.entries(sort) as [WhatIf, 'fine' | 'worse'][]) {
    if (verdict === 'fine' && !matters.has(QUALITY_OF[kind])) free.add(QUALITY_OF[kind])
  }
  return { matters, free }
}

/** The picture changed in one way, to see what that part does for it. */
export function renderWhatIf(image: HTMLImageElement, kind: WhatIf, passport: VisualPassport, maxSide = 900) {
  const { data, width, height, lab } = readChanged(image, kind, maxSide)
  const count = width * height
  const sorted = Float32Array.from({ length: count }, (_, i) => lab[i * 3]).sort()
  const at = (share: number) => sorted[Math.min(count - 1, Math.floor(share * count))]
  const low = at(0.01), high = at(0.99), middle = at(0.5), bright = at(0.8)
  let meanL = 0
  for (let i = 0; i < count; i++) meanL += lab[i * 3]
  meanL /= count

  let soft: Uint8ClampedArray | null = null
  let sparkles: Uint8Array | null = null
  const accents = passport.accents.map((color) => hexToLab(color.hex))
  if (kind === 'no-accents') {
    // What lies around the accents, to paint over them.
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.putImageData(new ImageData(Uint8ClampedArray.from(data), width, height), 0, 0)
    const blurred = document.createElement('canvas')
    blurred.width = width
    blurred.height = height
    const blurredContext = blurred.getContext('2d', { willReadFrequently: true })!
    blurredContext.filter = `blur(${Math.round(Math.max(width, height) / 40)}px)`
    blurredContext.drawImage(canvas, 0, 0)
    soft = blurredContext.getImageData(0, 0, width, height).data
    sparkles = findSparkles(lab, soft, width, height)
  }

  return toCanvas(width, height, (out) => {
    for (let i = 0; i < count; i++) {
      let l = lab[i * 3], a = lab[i * 3 + 1], b = lab[i * 3 + 2]
      if (kind === 'no-accents' && soft) {
        const chroma = Math.hypot(a, b)
        const near = accents.length ? Math.min(...accents.map((t) => Math.hypot(l - t[0], a - t[1], b - t[2]))) : Infinity
        // Accents and other small bright, colourful points fade into what surrounds them.
        const amount = sparkles?.[i] ? 1 : Math.max(near < 30 ? 1 - near / 30 : 0, chroma > 25 && l > bright ? Math.min(1, (chroma - 25) / 20) : 0)
        if (amount > 0) {
          const [sl, sa, sb] = toLab(soft[i * 4], soft[i * 4 + 1], soft[i * 4 + 2])
          const keep = 1 - Math.min(1, amount * 1.5)
          l = l * keep + sl * (1 - keep); a = a * keep + sa * 0.5 * (1 - keep); b = b * keep + sb * 0.5 * (1 - keep)
        }
      } else if (kind === 'cold') {
        a = -a; b = -b
      } else if (kind === 'flat') {
        l = meanL + (l - meanL) * 0.4
      } else if (kind === 'no-light-spot') {
        if (l > middle) l = middle + (l - middle) * 0.25
      } else if (kind === 'warmer') {
        a += 6; b += 18
      } else if (kind === 'strong') {
        l = Math.min(100, Math.max(0, middle + (l - middle) * 1.7))
      } else if (kind === 'lighter') {
        l = 45 + l * 0.55
      } else if (kind === 'darker') {
        l = l * 0.5
      } else if (kind === 'vivid') {
        a *= 2; b *= 2
      } else if (kind === 'no-colour') {
        a = 0; b = 0
      } else if (kind === 'grain') {
        // The same grain every time: a number made from the point's place.
        const noise = Math.sin(i * 12.9898 + 78.233) * 43758.5453
        l = Math.min(100, Math.max(0, l + (noise - Math.floor(noise) - 0.5) * 14))
      } else if (kind === 'clean') {
        l = Math.min(100, Math.max(0, (l - low) / ((high - low) || 1) * 100))
        // Film keeps a colour in its blacks and whites; digital makes them neutral.
        const edge = Math.min(1, Math.min(l, 100 - l) / 25)
        a = a * 1.7 * edge; b = b * 1.7 * edge
      }
      const [r, g, bl] = labToRgb(l, a, b)
      out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = bl; out[i * 4 + 3] = 255
    }
  })
}

// --- the look of one picture on another --------------------------------------

/** How one part of a picture looks: its share at each lightness, and its colour at each lightness. */
interface PartLook {
  cdf: Float64Array
  colour: Float32Array
  size: number
}

const BINS = 64

function lookOf(lab: Float32Array, weights: Float32Array): PartLook {
  const histogram = new Float64Array(BINS)
  const sums = new Float64Array(101 * 3)
  let size = 0
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i]
    if (w <= 0) continue
    const l = Math.min(100, Math.max(0, lab[i * 3]))
    histogram[Math.min(BINS - 1, Math.floor(l / 100 * BINS))] += w
    const step = Math.round(l)
    sums[step * 3] += lab[i * 3 + 1] * w; sums[step * 3 + 1] += lab[i * 3 + 2] * w; sums[step * 3 + 2] += w
    size += w
  }
  const cdf = new Float64Array(BINS)
  let running = 0
  for (let n = 0; n < BINS; n++) { running += histogram[n] / (size || 1); cdf[n] = running }
  // Colour at each lightness, smoothed over neighbouring lightness so gaps are filled.
  const colour = new Float32Array(101 * 2)
  for (let l = 0; l <= 100; l++) {
    let a = 0, b = 0, weight = 0
    for (let m = Math.max(0, l - 30); m <= Math.min(100, l + 30); m++) {
      const w = sums[m * 3 + 2] * Math.exp(-((l - m) ** 2) / (2 * 6 ** 2))
      a += sums[m * 3] * Math.exp(-((l - m) ** 2) / (2 * 6 ** 2)); b += sums[m * 3 + 1] * Math.exp(-((l - m) ** 2) / (2 * 6 ** 2)); weight += w
    }
    colour[l * 2] = weight ? a / weight : 0
    colour[l * 2 + 1] = weight ? b / weight : 0
  }
  return { cdf, colour, size }
}

/** For each lightness step of one picture part, the lightness with the same rank in the other. */
function matchLightness(from: PartLook, to: PartLook) {
  const map = new Float32Array(BINS)
  for (let n = 0; n < BINS; n++) {
    const p = (n ? from.cdf[n - 1] : 0) / 2 + from.cdf[n] / 2
    let m = 0
    while (m < BINS - 1 && to.cdf[m] < p) m++
    const before = m ? to.cdf[m - 1] : 0
    const part = to.cdf[m] > before ? (p - before) / (to.cdf[m] - before) : 0.5
    map[n] = (m + Math.min(1, Math.max(0, part))) / BINS * 100
  }
  return map
}

/** A mask made for a small copy, read at a point of a larger picture, smoothly. */
function maskAt(mask: Float32Array, width: number, height: number, x: number, y: number) {
  const fx = Math.min(width - 1, Math.max(0, x * width - 0.5)), fy = Math.min(height - 1, Math.max(0, y * height - 0.5))
  const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1)
  const tx = fx - x0, ty = fy - y0
  return (mask[y0 * width + x0] * (1 - tx) + mask[y0 * width + x1] * tx) * (1 - ty) + (mask[y1 * width + x0] * (1 - tx) + mask[y1 * width + x1] * tx) * ty
}

/**
 * The figures of the painter's picture, found the way they stand out in the sample: when the sample's
 * figures are lighter than their background, like white kittens at night, every part that is clearly
 * lighter than its surroundings counts as a figure too, like geese beside the main figure.
 */
function figureMask(picture: LabPicture, lighter: boolean | null) {
  const { mask } = findShapeMask(picture)
  if (lighter === null) return mask
  const { lab, width, height } = picture
  const count = width * height
  const light = Float32Array.from({ length: count }, (_, i) => lab[i * 3])
  const around = blurField(light, width, height, Math.max(width, height) / 10)
  const sorted = Float32Array.from(light).sort()
  const line = sorted[Math.floor(count * (lighter ? 0.6 : 0.4))]
  const raw = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const stands = lighter ? light[i] - around[i] > 6 && light[i] > line : around[i] - light[i] > 6 && light[i] < line
    raw[i] = stands || mask[i] ? 1 : 0
  }
  // Smoothed and cut at half, so the figures come out whole, without specks.
  const smooth = blurField(raw, width, height, 1.5)
  const out = new Uint8Array(count)
  for (let i = 0; i < count; i++) out[i] = smooth[i] > 0.5 ? 1 : 0
  return out
}

function softMask(picture: LabPicture, lighter: boolean | null = null) {
  const mask = figureMask(picture, lighter)
  const share = mask.reduce((sum, v) => sum + v, 0) / mask.length
  return { soft: blurField(Float32Array.from(mask), picture.width, picture.height, 1.2), share }
}

/**
 * Puts the look of a sample on another picture. When both have a clear main shape, the shape takes
 * the tones and colours of the sample's shape and the background those of its background, like
 * light kittens on a dark night. Otherwise the picture as a whole takes the sample's look.
 * Its most colourful points take the sample's accents.
 */
export function transferLook(target: HTMLImageElement, sample: HTMLImageElement, passport: VisualPassport, qualities: { matters: Set<Quality>; free: Set<Quality> } = { matters: new Set(), free: new Set() }, maxSide = 1000) {
  // What the painter found matters is copied closely; what can change keeps more of their own picture.
  const weigh = (...names: Quality[]) => (names.some((q) => qualities.matters.has(q)) ? 1 : names.some((q) => qualities.free.has(q)) ? 0.4 : 0.85)
  const { width, height, lab } = readLab(target, maxSide)
  const count = width * height
  const sampleSmall = readLab(sample, SIDE)
  const targetSmall = readLab(target, SIDE)
  const sampleMask = softMask(sampleSmall)
  // Are the sample's figures lighter or darker than its background?
  let shapeL = 0, backL = 0, shapeW = 0, backW = 0
  sampleMask.soft.forEach((w, i) => { shapeL += sampleSmall.lab[i * 3] * w; shapeW += w; backL += sampleSmall.lab[i * 3] * (1 - w); backW += 1 - w })
  const gap = shapeW && backW ? shapeL / shapeW - backL / backW : 0
  const targetMask = softMask(targetSmall, Math.abs(gap) > 10 ? gap > 0 : null)
  const usable = (share: number) => share > 0.02 && share < 0.6
  const bySilhouette = usable(sampleMask.share) && usable(targetMask.share)

  // How the sample looks: as a whole, or its shape and its background apart.
  const ones = new Float32Array(sampleSmall.width * sampleSmall.height).fill(1)
  const sampleWhole = lookOf(sampleSmall.lab, ones)
  const sampleShape = lookOf(sampleSmall.lab, sampleMask.soft)
  const sampleBack = lookOf(sampleSmall.lab, sampleMask.soft.map((v) => 1 - v))

  // The target's own lightness, at full size, as a whole and in its two parts.
  const shapeHere = new Float32Array(count)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) shapeHere[y * width + x] = bySilhouette ? maskAt(targetMask.soft, targetSmall.width, targetSmall.height, (x + 0.5) / width, (y + 0.5) / height) : 0
  const wholeMap = matchLightness(lookOf(lab, new Float32Array(count).fill(1)), sampleWhole)
  const shapeMap = bySilhouette ? matchLightness(lookOf(lab, shapeHere), sampleShape) : wholeMap
  const backMap = bySilhouette ? matchLightness(lookOf(lab, shapeHere.map((v) => 1 - v)), sampleBack) : wholeMap

  let targetChroma = 0
  for (let i = 0; i < count; i++) targetChroma += Math.hypot(lab[i * 3 + 1], lab[i * 3 + 2])
  targetChroma /= count
  // A little of the picture's own colour stays, scaled to the sample's saturation, so things stay apart.
  const colourWeight = weigh('temperature', 'saturation')
  const own = Math.min(0.5, 0.3 * passport.saturation.value / Math.max(1, targetChroma)) * (colourWeight === 1 ? 0.5 : 1) + (1 - colourWeight) * 0.6
  const lightWeight = weigh('lightness', 'contrast')

  // The most colourful points take the accents, about as much of the picture as in the sample.
  const accents = passport.accents.map((color) => hexToLab(color.hex))
  const accentShare = Math.min(0.03, passport.accents.reduce((sum, color) => sum + color.share, 0))
  let accentLine = Infinity
  const pull = new Float32Array(count)
  if (accents.length && accentShare > 0 && !(qualities.free.has('accents') && !qualities.matters.has('accents'))) {
    for (let i = 0; i < count; i++) pull[i] = Math.hypot(lab[i * 3 + 1], lab[i * 3 + 2]) * (0.5 + lab[i * 3] / 100)
    const order = Float32Array.from(pull).sort()
    accentLine = Math.max(20, order[Math.floor(count * (1 - Math.max(0.002, accentShare)))])
  }

  const canvas = toCanvas(width, height, (out) => {
    for (let i = 0; i < count; i++) {
      const bin = Math.min(BINS - 1, Math.floor(Math.min(100, Math.max(0, lab[i * 3])) / 100 * BINS))
      const inside = shapeHere[i]
      const lShape = shapeMap[bin], lBack = backMap[bin]
      const matched = bySilhouette ? lShape * inside + lBack * (1 - inside) : wholeMap[bin]
      let l = matched * lightWeight + lab[i * 3] * (1 - lightWeight)
      const step = Math.round(Math.min(100, Math.max(0, l)))
      const shapeColour = bySilhouette ? sampleShape.colour : sampleWhole.colour
      const backColour = bySilhouette ? sampleBack.colour : sampleWhole.colour
      let a = (shapeColour[step * 2] * inside + backColour[step * 2] * (1 - inside)) * colourWeight + lab[i * 3 + 1] * own
      let b = (shapeColour[step * 2 + 1] * inside + backColour[step * 2 + 1] * (1 - inside)) * colourWeight + lab[i * 3 + 2] * own
      if (pull[i] >= accentLine) {
        const hue = Math.atan2(lab[i * 3 + 2], lab[i * 3 + 1])
        // The accent closest in hue to the point's own colour.
        const accent = accents.reduce((best, c) => {
          const d = Math.abs(Math.atan2(Math.sin(Math.atan2(c[2], c[1]) - hue), Math.cos(Math.atan2(c[2], c[1]) - hue)))
          return d < best.d ? { d, c } : best
        }, { d: Infinity, c: accents[0] }).c
        l = (l + accent[0]) / 2; a = accent[1]; b = accent[2]
      }
      const [r, g, bl] = labToRgb(l, a, b)
      out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = bl; out[i * 4 + 3] = 255
    }
  })
  return { canvas, bySilhouette }
}

// --- taste over many pictures ------------------------------------------------

export interface TasteTrait { title: string; value: string; count: number }

export interface Taste {
  pictures: number
  traits: TasteTrait[]
  /** The colours that come back across the pictures, largest first. */
  colours: { hex: string; share: number }[]
}

/** What most of the pictures have in common. */
export function findTaste(passports: VisualPassport[]): Taste {
  const most = (title: string, values: string[]): TasteTrait => {
    const counts = new Map<string, number>()
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
    const [value, count] = [...counts.entries()].sort((p, q) => q[1] - p[1])[0] ?? ['—', 0]
    return { title, value, count }
  }
  const traits = [
    most('Lightness', passports.map((p) => p.brightness.label)),
    most('Contrast', passports.map((p) => p.contrast.label)),
    most('Saturation', passports.map((p) => p.saturation.label)),
    most('Temperature', passports.map((p) => p.temperature.label)),
    most('Harmony', passports.map((p) => p.harmony.split(':')[0])),
    most('Accents', passports.map((p) => (p.accents.length ? 'Has small bright accents' : 'No accents'))),
    most('Visual weight', passports.map((p) => p.weightCenter.label)),
    most('Detail', passports.map((p) => p.detail.label)),
    most('Lines', passports.map((p) => p.lines.label)),
  ].sort((p, q) => q.count - p.count)

  // The palettes together, close colours merged.
  const merged: { lab: [number, number, number]; share: number }[] = []
  for (const passport of passports) {
    for (const color of [...passport.palette, ...passport.accents]) {
      const lab = hexToLab(color.hex)
      const share = color.share / passports.length
      const near = merged.find((m) => Math.hypot(m.lab[0] - lab[0], m.lab[1] - lab[1], m.lab[2] - lab[2]) < 12)
      if (near) {
        const sum = near.share + share
        near.lab = near.lab.map((v, n) => (v * near.share + lab[n] * share) / sum) as [number, number, number]
        near.share = sum
      } else merged.push({ lab, share })
    }
  }
  const colours = merged
    .sort((p, q) => q.share - p.share)
    .slice(0, 10)
    .map((m) => ({ hex: toHex(...labToRgb(...m.lab)), share: m.share }))
  return { pictures: passports.length, traits, colours }
}

// --- which picture is closest to the sample ----------------------------------

export interface Likeness {
  total: number
  parts: { key: 'silhouette' | 'colours' | 'tone' | 'composition' | 'accents'; label: string; value: number }[]
  /** The candidate's main shapes, dark on light, to see next to the sample's. */
  silhouette: string
}

/** The main shapes on a small square grid: once as placed in the frame, once fitted to their own box. */
function shapeGrids(image: HTMLImageElement) {
  const picture = readLab(image, SIDE)
  const { mask } = findShapeMask(picture)
  const { width, height } = picture
  const n = 32
  const framed = new Float32Array(n * n), fitted = new Float32Array(n * n)
  let x0 = width, y0 = height, x1 = 0, y1 = 0, area = 0
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (mask[y * width + x]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); area++ }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue
      framed[Math.min(n - 1, Math.floor(y / height * n)) * n + Math.min(n - 1, Math.floor(x / width * n))] += 1
      if (x1 > x0 && y1 > y0) fitted[Math.min(n - 1, Math.floor((y - y0) / (y1 - y0 + 1) * n)) * n + Math.min(n - 1, Math.floor((x - x0) / (x1 - x0 + 1) * n))] += 1
    }
  }
  const binary = (grid: Float32Array) => {
    const max = Math.max(...grid) || 1
    return grid.map((v) => (v > max * 0.25 ? 1 : 0))
  }
  return { framed: binary(framed), fitted: binary(fitted), share: area / (width * height), url: drawSilhouette(mask, width, height) }
}

function overlap(a: Float32Array, b: Float32Array) {
  let both = 0, either = 0
  for (let i = 0; i < a.length; i++) { both += a[i] && b[i] ? 1 : 0; either += a[i] || b[i] ? 1 : 0 }
  return either ? both / either : 0
}

/** How close two palettes are: each colour's distance to the nearest colour of the other, by share. */
function paletteLikeness(a: PaletteColor[], b: PaletteColor[]) {
  const side = (from: PaletteColor[], to: PaletteColor[]) => {
    const targets = to.map((color) => hexToLab(color.hex))
    let sum = 0, weight = 0
    for (const color of from) {
      const lab = hexToLab(color.hex)
      const nearest = Math.min(...targets.map((t) => Math.hypot(lab[0] - t[0], lab[1] - t[1], lab[2] - t[2])))
      sum += nearest * color.share; weight += color.share
    }
    return weight ? sum / weight : 50
  }
  const distance = (side(a, b) + side(b, a)) / 2
  return Math.exp(-distance / 18)
}

const closeness = (a: number, b: number, scale: number) => Math.exp(-Math.abs(a - b) / scale)

/**
 * How much a picture looks like the sample, part by part, from 0 to 1. What the painter found the
 * sample needs (from the What if sorting) counts double.
 */
export function likeness(sampleImage: HTMLImageElement, sample: VisualPassport, candidateImage: HTMLImageElement, matters: Set<Quality> = new Set()): Likeness {
  const candidate = analyzePicture(candidateImage)
  const a = shapeGrids(sampleImage), b = shapeGrids(candidateImage)
  // A shape turned the other way is still the same shape.
  const mirror = (grid: Float32Array) => { const n = Math.sqrt(grid.length), out = new Float32Array(grid.length); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out[y * n + x] = grid[y * n + n - 1 - x]; return out }
  const silhouette = 0.3 * Math.max(overlap(a.framed, b.framed), overlap(a.framed, mirror(b.framed)))
    + 0.5 * Math.max(overlap(a.fitted, b.fitted), overlap(a.fitted, mirror(b.fitted))) + 0.2 * closeness(a.share, b.share, 0.1)
  const histogram = sample.histogram.reduce((sum, v, i) => sum + Math.min(v, candidate.histogram[i] ?? 0), 0)
  const tone = 0.5 * histogram + 0.25 * closeness(sample.contrast.value, candidate.contrast.value, 8) + 0.25 * closeness(sample.brightness.value, candidate.brightness.value, 12)
  const colours = 0.6 * paletteLikeness(sample.palette, candidate.palette) + 0.2 * closeness(sample.saturation.value, candidate.saturation.value, 8)
    + 0.2 * (sample.temperature.label === candidate.temperature.label ? 1 : 0.5)
  const composition = 0.6 * Math.exp(-Math.hypot(sample.weightCenter.x - candidate.weightCenter.x, sample.weightCenter.y - candidate.weightCenter.y) / 0.2)
    + 0.4 * closeness(sample.emptySpace, candidate.emptySpace, 0.15)
  const accents = sample.accents.length === 0 ? (candidate.accents.length === 0 ? 1 : 0.6)
    : candidate.accents.length === 0 ? 0.2 : paletteLikeness(sample.accents.map((c) => ({ ...c, share: 1 })), candidate.accents.map((c) => ({ ...c, share: 1 })))
  const parts: Likeness['parts'] = [
    { key: 'silhouette', label: 'Silhouette', value: silhouette },
    { key: 'colours', label: 'Colours', value: colours },
    { key: 'tone', label: 'Light and dark', value: tone },
    { key: 'composition', label: 'Composition', value: composition },
    { key: 'accents', label: 'Accents', value: accents },
  ]
  const needs: Record<Likeness['parts'][number]['key'], Quality[]> = {
    silhouette: [], colours: ['temperature', 'saturation', 'film'], tone: ['lightness', 'contrast'], composition: ['space', 'direction'], accents: ['accents'],
  }
  // The silhouette matters most here, then whatever the sorting said the sample needs.
  const weights = parts.map((part) => (part.key === 'silhouette' ? 2 : 1) * (needs[part.key].some((q) => matters.has(q)) ? 2 : 1))
  const total = parts.reduce((sum, part, n) => sum + part.value * weights[n], 0) / weights.reduce((sum, w) => sum + w, 0)
  return { total, parts, silhouette: b.url }
}

/** The sample's own silhouette, the same way, for showing next to the candidates'. */
export function sampleSilhouette(image: HTMLImageElement) {
  return shapeGrids(image).url
}
