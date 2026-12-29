// Measures a picture: colours, tones, composition, symmetry, lines, rhythm and detail.
// Everything is computed on a small copy in the browser, so the picture never leaves the device.

export interface PaletteColor {
  hex: string
  share: number
  lightness: number
}

export interface RepeatedElement {
  hex: string
  count: number
  /** Where each shape is, in parts of the width and height (0–1). */
  boxes: { x: number; y: number; width: number; height: number }[]
  size: 'small' | 'medium' | 'large'
}

export interface VisualPassport {
  palette: PaletteColor[]
  /** Small but striking colours: bright, and unlike the large areas of the palette. */
  accents: PaletteColor[]
  temperature: { label: string; warm: number; cool: number }
  harmony: string
  brightness: { value: number; label: string }
  /** The lightest and darkest parts, which a palette of large areas can leave out. */
  extremes: { lightest: string; darkest: string }
  contrast: { value: number; label: string }
  saturation: { value: number; label: string }
  /** Where the visual weight is, in parts of the width and height (0–1). */
  weightCenter: { x: number; y: number; label: string }
  emptySpace: number
  /** Shapes of one colour and a similar size that come back in the picture, like three kittens or a row of lights. */
  repeated: RepeatedElement[]
  /** Which of the 12 × 12 parts of the picture are empty, row by row. */
  emptyCells: boolean[]
  /** Share of the picture at each of 32 steps of lightness, dark to light. */
  histogram: number[]
  /** The edges of the picture, white on black: shows how much detail there is and where. */
  edgeMap: string
  /** The lines of the picture coloured by direction: horizontal, vertical, diagonal. */
  lineMap: string
  symmetry: { leftRight: number; topBottom: number }
  lines: { horizontal: number; vertical: number; diagonal: number; label: string }
  rhythm: {
    label: string
    strength: number
    repeats: number | null
    direction: 'across' | 'down' | null
    /** How many edges there are along the direction of the rhythm, 0–1, in 80 steps. */
    profile: number[]
    /** A rhythm in one part of the picture, like a reflection or a fence, in parts of the width and height. */
    local: { x: number; y: number; width: number; height: number; repeats: number; direction: 'across' | 'down' } | null
  }
  detail: { value: number; label: string }
}

const SIZE = 240
const SYMMETRY_SIZE = 64

// --- colour math -------------------------------------------------------------

function toLinear(channel: number) {
  const c = channel / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

export function toLab(r: number, g: number, b: number): [number, number, number] {
  const lr = toLinear(r), lg = toLinear(g), lb = toLinear(b)
  const x = (lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / 0.95047
  const y = lr * 0.2126 + lg * 0.7152 + lb * 0.0722
  const z = (lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / 1.08883
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const fx = f(x), fy = f(y), fz = f(z)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

const hueOf = (a: number, b: number) => (Math.atan2(b, a) * 180 / Math.PI + 360) % 360
const hueDistance = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d }
export const toHex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')

// --- reading pixels ----------------------------------------------------------

export function drawSmall(image: HTMLImageElement, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
  const width = Math.max(1, Math.round(image.naturalWidth * scale))
  const height = Math.max(1, Math.round(image.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(image, 0, 0, width, height)
  return context.getImageData(0, 0, width, height)
}

// A fixed sequence, so the same picture always gets the same palette.
function seededRandom(seed: number) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

function findPalette(rgb: Float32Array, lab: Float32Array, count: number, k = 12): PaletteColor[] {
  const random = seededRandom(7)
  const step = Math.max(1, Math.floor(count / 6000))
  const samples: number[] = []
  for (let i = 0; i < count; i += step) samples.push(i)
  const distance = (i: number, c: number[]) =>
    (lab[i * 3] - c[0]) ** 2 + (lab[i * 3 + 1] - c[1]) ** 2 + (lab[i * 3 + 2] - c[2]) ** 2

  // k-means++ start: each next centre is far from the ones already chosen.
  const centers: number[][] = []
  const first = samples[Math.floor(random() * samples.length)]
  centers.push([lab[first * 3], lab[first * 3 + 1], lab[first * 3 + 2]])
  while (centers.length < k) {
    const weights = samples.map((i) => Math.min(...centers.map((c) => distance(i, c))))
    const total = weights.reduce((sum, w) => sum + w, 0)
    if (total === 0) break
    let pick = random() * total
    let chosen = samples[samples.length - 1]
    for (let s = 0; s < samples.length; s++) {
      pick -= weights[s]
      if (pick <= 0) { chosen = samples[s]; break }
    }
    centers.push([lab[chosen * 3], lab[chosen * 3 + 1], lab[chosen * 3 + 2]])
  }

  const assignment = new Int32Array(count)
  for (let round = 0; round < 12; round++) {
    const sums = centers.map(() => [0, 0, 0, 0])
    for (let i = 0; i < count; i++) {
      let best = 0, bestDistance = Infinity
      for (let c = 0; c < centers.length; c++) {
        const d = distance(i, centers[c])
        if (d < bestDistance) { bestDistance = d; best = c }
      }
      assignment[i] = best
      const sum = sums[best]
      sum[0] += lab[i * 3]; sum[1] += lab[i * 3 + 1]; sum[2] += lab[i * 3 + 2]; sum[3]++
    }
    sums.forEach((sum, c) => { if (sum[3]) centers[c] = [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]] })
  }

  const groups = centers.map(() => ({ r: 0, g: 0, b: 0, n: 0, l: 0 }))
  for (let i = 0; i < count; i++) {
    const group = groups[assignment[i]]
    group.r += rgb[i * 3]; group.g += rgb[i * 3 + 1]; group.b += rgb[i * 3 + 2]; group.l += lab[i * 3]; group.n++
  }
  // Shades that look almost the same are one colour.
  for (let c = 0; c < centers.length; c++) {
    for (let other = c + 1; other < centers.length; other++) {
      if (!groups[c].n || !groups[other].n) continue
      if (Math.hypot(...centers[c].map((v, axis) => v - centers[other][axis])) < 9) {
        const [keep, drop] = groups[c].n >= groups[other].n ? [c, other] : [other, c]
        for (const field of ['r', 'g', 'b', 'n', 'l'] as const) groups[keep][field] += groups[drop][field]
        groups[drop].n = 0
      }
    }
  }
  const palette = groups
    .filter((group) => group.n / count >= 0.01)
    .map((group) => ({
      hex: toHex(group.r / group.n, group.g / group.n, group.b / group.n),
      share: group.n / count,
      lightness: group.l / group.n,
    }))
    .sort((a, b) => b.share - a.share)
    .slice(0, 8)
  return withLightest(rgb, lab, count, palette)
}

/** Small light parts, such as white birds on a dark picture, get lost in the averages and come out
 * beige or pink. Their own colour is added when no palette colour is near it. */
function withLightest(rgb: Float32Array, lab: Float32Array, count: number, palette: PaletteColor[]): PaletteColor[] {
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => lab[b * 3] - lab[a * 3])
  const top = order.slice(0, Math.max(1, Math.round(count * 0.01)))
  const core = [0, 0, 0]
  for (const i of top) { core[0] += lab[i * 3]; core[1] += lab[i * 3 + 1]; core[2] += lab[i * 3 + 2] }
  core.forEach((_, axis) => { core[axis] /= top.length })
  const sum = [0, 0, 0, 0]
  let n = 0
  for (let i = 0; i < count; i++) {
    if (Math.hypot(lab[i * 3] - core[0], lab[i * 3 + 1] - core[1], lab[i * 3 + 2] - core[2]) > 14) continue
    sum[0] += rgb[i * 3]; sum[1] += rgb[i * 3 + 1]; sum[2] += rgb[i * 3 + 2]; sum[3] += lab[i * 3]; n++
  }
  if (n < count * 0.004) return palette
  const color = { hex: toHex(sum[0] / n, sum[1] / n, sum[2] / n), share: n / count, lightness: sum[3] / n }
  const own = toLab(sum[0] / n, sum[1] / n, sum[2] / n)
  const near = palette.some((entry) => {
    const other = toLab(parseInt(entry.hex.slice(1, 3), 16), parseInt(entry.hex.slice(3, 5), 16), parseInt(entry.hex.slice(5, 7), 16))
    return Math.hypot(own[0] - other[0], own[1] - other[1], own[2] - other[2]) < 10
  })
  if (near) return palette
  return [...palette, color].sort((a, b) => b.share - a.share)
}

/** The average colour of the lightest or darkest few percent of the picture. */
function extremeColor(rgb: Float32Array, lab: Float32Array, count: number, lightest: boolean) {
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => lab[a * 3] - lab[b * 3])
  const part = Math.max(1, Math.round(count * 0.03))
  const chosen = lightest ? order.slice(-part) : order.slice(0, part)
  const sum = [0, 0, 0]
  for (const i of chosen) { sum[0] += rgb[i * 3]; sum[1] += rgb[i * 3 + 1]; sum[2] += rgb[i * 3 + 2] }
  return toHex(sum[0] / part, sum[1] / part, sum[2] / part)
}

function findAccents(rgb: Float32Array, lab: Float32Array, chroma: Float32Array, count: number, palette: PaletteColor[]): PaletteColor[] {
  const paletteLab = palette.map((color) => toLab(
    parseInt(color.hex.slice(1, 3), 16), parseInt(color.hex.slice(3, 5), 16), parseInt(color.hex.slice(5, 7), 16),
  ))
  // Pixels that are clearly coloured or much lighter than their surroundings, and far from every palette colour.
  const picked: number[] = []
  for (let i = 0; i < count; i++) {
    const strong = chroma[i] > 28 || (chroma[i] > 18 && lab[i * 3] > 70)
    if (!strong) continue
    const nearest = Math.min(...paletteLab.map((c) => Math.hypot(lab[i * 3] - c[0], lab[i * 3 + 1] - c[1], lab[i * 3 + 2] - c[2])))
    if (nearest > 22) picked.push(i)
  }
  if (picked.length < Math.max(3, count * 0.0005)) return []
  // Group them by hue, so yellow lights and a red dress become separate accents.
  const groups: { hue: number; r: number; g: number; b: number; n: number; c: number; w: number }[] = []
  for (const i of picked) {
    const hue = hueOf(lab[i * 3 + 1], lab[i * 3 + 2])
    let group = groups.find((entry) => hueDistance(entry.hue, hue) < 30)
    if (!group) { group = { hue, r: 0, g: 0, b: 0, n: 0, c: 0, w: 0 }; groups.push(group) }
    // The brightest, most coloured pixels count most: the core of a light, not its halo.
    const w = chroma[i] ** 2 * (lab[i * 3] / 50) ** 3
    group.r += rgb[i * 3] * w; group.g += rgb[i * 3 + 1] * w; group.b += rgb[i * 3 + 2] * w; group.n++; group.c += chroma[i]; group.w += w
  }
  return groups
    // An accent is small: a colour that covers more is part of the picture, not an accent.
    .filter((group) => group.n >= Math.max(3, count * 0.0005) && group.n <= count * 0.03)
    .sort((a, b) => b.c - a.c)
    .slice(0, 4)
    .map((group) => {
      const [r, g, b] = [group.r / group.w, group.g / group.w, group.b / group.w]
      return { hex: toHex(r, g, b), share: group.n / count, lightness: toLab(r, g, b)[0] }
    })
}

function describeHarmony(palette: PaletteColor[]) {
  const hues = palette.flatMap((color) => {
    const r = parseInt(color.hex.slice(1, 3), 16), g = parseInt(color.hex.slice(3, 5), 16), b = parseInt(color.hex.slice(5, 7), 16)
    const [, a, bb] = toLab(r, g, b)
    return Math.hypot(a, bb) > 15 && color.share >= 0.04 ? [hueOf(a, bb)] : []
  })
  if (hues.length === 0) return 'Neutral: no strong colour'
  const spread = Math.max(...hues.flatMap((h) => hues.map((other) => hueDistance(h, other))))
  if (spread <= 25) return 'Monochromatic: one hue'
  if (spread <= 70) return 'Analogous: neighbouring hues'
  const nearOpposite = hues.some((h) => hues.some((other) => Math.abs(hueDistance(h, other) - 180) <= 35))
  const triad = hues.some((h) => hues.some((o) => Math.abs(hueDistance(h, o) - 120) <= 30
    && hues.some((p) => Math.abs(hueDistance(h, p) - 120) <= 30 && Math.abs(hueDistance(o, p) - 120) <= 30)))
  if (triad) return 'Triadic: three hues around the wheel'
  if (nearOpposite) return 'Complementary: opposite hues'
  return 'Mixed hues'
}

const level = (value: number, low: number, high: number, labels: [string, string, string]) =>
  value < low ? labels[0] : value > high ? labels[2] : labels[1]

/** How strongly a line of values repeats itself, and at what step. */
function findRepeat(profile: Float64Array) {
  const n = profile.length
  // Take away slow changes: only the beat of repeated shapes is left.
  const window = Math.max(4, Math.round(n / 4))
  const detrended = profile.map((value, i) => {
    let sum = 0, count = 0
    for (let j = Math.max(0, i - window); j <= Math.min(n - 1, i + window); j++) { sum += profile[j]; count++ }
    return value - sum / count
  })
  const energy = detrended.reduce((sum, v) => sum + v * v, 0)
  const mean = profile.reduce((sum, v) => sum + v, 0) / n
  // Fine noise and soft gradients change too little along the line to have a beat.
  if (energy === 0 || Math.sqrt(energy / n) < mean * 0.2) return { strength: 0, lag: 0 }
  // A rhythm needs at least three repeats, so the step is at most a third of the picture.
  const maxLag = Math.floor(n / 3)
  const values = Array.from({ length: maxLag + 2 }, (_, lag) => {
    if (lag < 4) return 0
    let sum = 0
    for (let i = 0; i + lag < n; i++) sum += detrended[i] * detrended[i + lag]
    return sum / energy
  })
  const peaks: { strength: number; lag: number }[] = []
  // Steps shorter than 1/25 of the picture are texture, not rhythm.
  for (let lag = Math.max(5, Math.ceil(n / 25)); lag <= maxLag; lag++) {
    if (values[lag] > values[lag - 1] && values[lag] >= values[lag + 1] && values[lag] > 0) peaks.push({ strength: values[lag], lag })
  }
  if (peaks.length === 0) return { strength: 0, lag: 0 }
  // Multiples of the step repeat too: the real step is the first peak almost as strong as the best.
  const best = Math.max(...peaks.map((peak) => peak.strength))
  return peaks.find((peak) => peak.strength >= best * 0.85)!
}

export function analyzePicture(image: HTMLImageElement): VisualPassport {
  const { data, width, height } = drawSmall(image, SIZE)
  const count = width * height
  const rgb = new Float32Array(count * 3)
  const lab = new Float32Array(count * 3)
  const chroma = new Float32Array(count)
  let lightSum = 0, chromaSum = 0, warm = 0, cool = 0
  for (let i = 0; i < count; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]
    rgb[i * 3] = r; rgb[i * 3 + 1] = g; rgb[i * 3 + 2] = b
    const [l, a, bb] = toLab(r, g, b)
    lab[i * 3] = l; lab[i * 3 + 1] = a; lab[i * 3 + 2] = bb
    const c = Math.hypot(a, bb)
    chroma[i] = c
    lightSum += l
    chromaSum += c
    if (c > 12) {
      const hue = hueOf(a, bb)
      // Reds, oranges and yellows are warm; greens to violets are cool.
      if (hue < 105 || hue > 330) warm += c
      else if (hue > 140 && hue < 310) cool += c
    }
  }
  const meanLight = lightSum / count
  let deviation = 0
  for (let i = 0; i < count; i++) deviation += (lab[i * 3] - meanLight) ** 2
  const contrast = Math.sqrt(deviation / count)
  const meanChroma = chromaSum / count

  // Edges: Sobel on lightness.
  const magnitude = new Float32Array(count)
  const direction = new Uint8Array(count)
  let horizontal = 0, vertical = 0, diagonal = 0, edgeSum = 0
  const L = (x: number, y: number) => lab[(Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))) * 3]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gx = L(x + 1, y - 1) + 2 * L(x + 1, y) + L(x + 1, y + 1) - L(x - 1, y - 1) - 2 * L(x - 1, y) - L(x - 1, y + 1)
      const gy = L(x - 1, y + 1) + 2 * L(x, y + 1) + L(x + 1, y + 1) - L(x - 1, y - 1) - 2 * L(x, y - 1) - L(x + 1, y - 1)
      const m = Math.hypot(gx, gy) / 4
      magnitude[y * width + x] = m
      edgeSum += m
      if (m < 6) continue
      // The gradient points across the line: a steep gradient means a horizontal line.
      const angle = Math.abs(Math.atan2(gy, gx) * 180 / Math.PI) % 180
      if (angle > 67.5 && angle < 112.5) { horizontal += m; direction[y * width + x] = 1 }
      else if (angle < 22.5 || angle > 157.5) { vertical += m; direction[y * width + x] = 2 }
      else { diagonal += m; direction[y * width + x] = 3 }
    }
  }
  const lineTotal = horizontal + vertical + diagonal || 1
  const meanEdge = edgeSum / count

  // Visual weight: what stands out from the rest of the picture draws the eye. Only the most
  // different parts count, so an even background or a soft gradient does not pull the centre.
  let meanA = 0, meanB = 0
  for (let i = 0; i < count; i++) { meanA += lab[i * 3 + 1]; meanB += lab[i * 3 + 2] }
  meanA /= count; meanB /= count
  const salience = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    salience[i] = Math.hypot(lab[i * 3] - meanLight, lab[i * 3 + 1] - meanA, lab[i * 3 + 2] - meanB) + magnitude[i]
  }
  const threshold = Float32Array.from(salience).sort()[Math.floor(count * 0.75)]
  let weightX = 0, weightY = 0, weightSum = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const w = Math.max(0, salience[y * width + x] - threshold) ** 1.5
      weightX += w * x; weightY += w * y; weightSum += w
    }
  }
  const cx = weightSum ? weightX / weightSum / width : 0.5
  const cy = weightSum ? weightY / weightSum / height : 0.5
  const thirds = [[1 / 3, 1 / 3], [2 / 3, 1 / 3], [1 / 3, 2 / 3], [2 / 3, 2 / 3]]
  const nearThird = thirds.some(([tx, ty]) => Math.hypot(cx - tx, cy - ty) < 0.08)
  const weightLabel = Math.hypot(cx - 0.5, cy - 0.5) < 0.06
    ? 'Centered'
    : nearThird
      ? 'On a thirds point'
      : [cy < 0.44 ? 'upper' : cy > 0.56 ? 'lower' : '', cx < 0.44 ? 'left' : cx > 0.56 ? 'right' : ''].filter(Boolean).join(' ').replace(/^./, (c) => c.toUpperCase())

  // Empty space: parts of the picture with almost no edges and an even tone.
  const cells = 12
  let empty = 0
  const emptyCells: boolean[] = []
  for (let gy = 0; gy < cells; gy++) {
    for (let gx = 0; gx < cells; gx++) {
      let edges = 0, n = 0
      for (let y = Math.floor(gy * height / cells); y < Math.floor((gy + 1) * height / cells); y++) {
        for (let x = Math.floor(gx * width / cells); x < Math.floor((gx + 1) * width / cells); x++) { edges += magnitude[y * width + x]; n++ }
      }
      const isEmpty = n > 0 && edges / n < 2.5
      emptyCells.push(isEmpty)
      if (isEmpty) empty++
    }
  }

  // Rhythm: how regularly edges come back along the width and along the height.
  const columns = new Float64Array(width), rows = new Float64Array(height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { columns[x] += magnitude[y * width + x]; rows[y] += magnitude[y * width + x] }
  const across = findRepeat(columns), down = findRepeat(rows)
  const beat = across.strength >= down.strength
    ? { ...across, direction: 'across' as const, size: width }
    : { ...down, direction: 'down' as const, size: height }
  const hasRhythm = beat.strength > 0.4
  const repeats = hasRhythm ? Math.round(beat.size / beat.lag) : null

  const palette = findPalette(rgb, lab, count)
  const accents = findAccents(rgb, lab, chroma, count, palette)
  const warmShare = warm + cool ? warm / (warm + cool) : 0
  return {
    palette,
    accents,
    repeated: findRepeatedElements(lab, width, height, [...palette, ...accents], palette.length),
    temperature: {
      warm: warmShare,
      cool: warm + cool ? 1 - warmShare : 0,
      label: warm + cool < count * 3 ? 'Neutral' : warmShare > 0.62 ? 'Warm' : warmShare < 0.38 ? 'Cool' : 'Balanced',
    },
    harmony: describeHarmony(palette),
    extremes: { lightest: extremeColor(rgb, lab, count, true), darkest: extremeColor(rgb, lab, count, false) },
    brightness: { value: meanLight, label: level(meanLight, 35, 65, ['Dark', 'Medium', 'Light']) },
    contrast: { value: contrast, label: level(contrast, 14, 26, ['Low', 'Medium', 'High']) },
    saturation: { value: meanChroma, label: level(meanChroma, 12, 32, ['Muted', 'Moderate', 'Vivid']) },
    weightCenter: { x: cx, y: cy, label: weightLabel || 'Centered' },
    emptySpace: empty / (cells * cells),
    symmetry: measureSymmetry(image),
    lines: {
      horizontal: horizontal / lineTotal,
      vertical: vertical / lineTotal,
      diagonal: diagonal / lineTotal,
      label: horizontal / lineTotal > 0.45 ? 'Mostly horizontal' : vertical / lineTotal > 0.45 ? 'Mostly vertical'
        : diagonal / lineTotal > 0.5 ? 'Mostly diagonal' : 'Mixed directions',
    },
    emptyCells,
    histogram: lightnessHistogram(lab, count),
    edgeMap: drawEdges(magnitude, width, height),
    lineMap: drawLines(magnitude, direction, lab, width, height),
    rhythm: {
      local: findLocalRhythm(magnitude, width, height),
      profile: shrinkProfile(beat.direction === 'across' ? columns : rows),
      strength: Math.max(0, Math.min(1, beat.strength)),
      repeats,
      direction: hasRhythm ? beat.direction : null,
      label: !hasRhythm ? 'No clear repeats' : `About ${repeats} repeats ${beat.direction === 'across' ? 'across' : 'top to bottom'}`,
    },
    detail: { value: meanEdge, label: level(meanEdge, 4, 10, ['Calm', 'Moderate', 'Busy']) },
  }
}

const GRID = 96

/**
 * Finds shapes that repeat: for each colour, the patches of that colour (and its close shades)
 * that stand apart, grouped by size. A large patch is background, not a shape.
 */
function findRepeatedElements(lab: Float32Array, width: number, height: number, colors: PaletteColor[], accentStart: number): RepeatedElement[] {
  const scale = Math.min(1, GRID / Math.max(width, height))
  const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale))
  const cells = w * h
  // A coarse copy: the fur of a kitten becomes one patch instead of many specks.
  const small = new Float32Array(cells * 3)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sum = [0, 0, 0]
      let n = 0
      for (let sy = Math.floor(y / scale); sy < Math.min(height, Math.floor((y + 1) / scale)); sy++) {
        for (let sx = Math.floor(x / scale); sx < Math.min(width, Math.floor((x + 1) / scale)); sx++) {
          const i = (sy * width + sx) * 3
          sum[0] += lab[i]; sum[1] += lab[i + 1]; sum[2] += lab[i + 2]; n++
        }
      }
      for (let c = 0; c < 3; c++) small[(y * w + x) * 3 + c] = sum[c] / (n || 1)
    }
  }
  const targets = colors.map((color) => toLab(
    parseInt(color.hex.slice(1, 3), 16), parseInt(color.hex.slice(3, 5), 16), parseInt(color.hex.slice(5, 7), 16),
  ))
  const nearest = new Int16Array(cells)
  for (let i = 0; i < cells; i++) {
    let best = 0, bestDistance = Infinity
    targets.forEach((t, c) => {
      const d = (small[i * 3] - t[0]) ** 2 + (small[i * 3 + 1] - t[1]) ** 2 + (small[i * 3 + 2] - t[2]) ** 2
      if (d < bestDistance) { bestDistance = d; best = c }
    })
    nearest[i] = best
  }

  // The average colour of the picture: shapes that look like it are background, not something that repeats.
  const average = [0, 1, 2].map((axis) => {
    let sum = 0
    for (let i = 0; i < cells; i++) sum += small[i * 3 + axis]
    return sum / cells
  })
  const found: (RepeatedElement & { area: number })[] = []
  targets.forEach((target, c) => {
    if (Math.hypot(target[0] - average[0], target[1] - average[1], target[2] - average[2]) < 25) return
    const isAccent = c >= accentStart
    // This colour and the shades close to it, so light and lighter fur count as one.
    const close = new Set(targets.flatMap((other, o) =>
      Math.hypot(other[0] - target[0], other[1] - target[1], other[2] - target[2]) < 20 ? [o] : []))
    const raw = (i: number) => close.has(nearest[i])
    // One step thinner, so shapes that only touch, like a kitten held by another, count separately.
    // Accents are tiny, so they are kept as they are.
    const inside = isAccent ? raw : (i: number) => {
      const x = i % w, y = Math.floor(i / w)
      return raw(i) && (x === 0 || raw(i - 1)) && (x === w - 1 || raw(i + 1)) && (y === 0 || raw(i - w)) && (y === h - 1 || raw(i + w))
    }
    const seen = new Uint8Array(cells)
    const patches: { area: number; minX: number; minY: number; maxX: number; maxY: number }[] = []
    for (let start = 0; start < cells; start++) {
      if (seen[start] || !inside(start)) continue
      const stack = [start]
      seen[start] = 1
      const patch = { area: 0, minX: w, minY: h, maxX: 0, maxY: 0 }
      while (stack.length) {
        const i = stack.pop()!
        const x = i % w, y = Math.floor(i / w)
        patch.area++
        patch.minX = Math.min(patch.minX, x); patch.maxX = Math.max(patch.maxX, x)
        patch.minY = Math.min(patch.minY, y); patch.maxY = Math.max(patch.maxY, y)
        for (const next of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
          if (next >= 0 && !seen[next] && inside(next)) { seen[next] = 1; stack.push(next) }
        }
      }
      patches.push(patch)
    }
    // Shapes are neither specks nor the background.
    const shapes = patches.filter((p) => p.area >= (isAccent ? 1 : 2) && p.area <= cells * 0.12)
    if (shapes.length < 2) return
    // Group by size: patches up to four times bigger or smaller than each other are alike.
    shapes.sort((a, b) => b.area - a.area)
    const used = new Set<number>()
    shapes.forEach((shape, index) => {
      if (used.has(index)) return
      const group = shapes.filter((other, o) => !used.has(o) && other.area <= shape.area && other.area * 8 >= shape.area)
      if (group.length < 2) return
      group.forEach((member) => used.add(shapes.indexOf(member)))
      const mean = group.reduce((sum, p) => sum + p.area, 0) / group.length
      found.push({
        hex: colors[c].hex,
        count: group.length,
        area: mean,
        size: mean < cells * 0.003 ? 'small' : mean < cells * 0.02 ? 'medium' : 'large',
        boxes: group.map((p) => ({ x: p.minX / w, y: p.minY / h, width: (p.maxX - p.minX + 1) / w, height: (p.maxY - p.minY + 1) / h })),
      })
    })
  })

  // Close shades find the same shapes twice: keep the group whose shapes are not already found.
  const overlaps = (a: RepeatedElement, b: RepeatedElement) => a.boxes.filter((box) => b.boxes.some((other) =>
    Math.max(0, Math.min(box.x + box.width, other.x + other.width) - Math.max(box.x, other.x))
    * Math.max(0, Math.min(box.y + box.height, other.y + other.height) - Math.max(box.y, other.y))
    > 0.5 * Math.min(box.width * box.height, other.width * other.height))).length >= Math.min(a.boxes.length, b.boxes.length) / 2
  const kept: RepeatedElement[] = []
  // Bigger shapes first: they are what a viewer notices as repeated.
  for (const group of found.sort((a, b) => b.area * Math.min(b.count, 6) - a.area * Math.min(a.count, 6))) {
    // The same colour in the same size is one kind of shape, even if found from two shades.
    if (kept.some((other) => overlaps(group, other) || (other.hex === group.hex && other.size === group.size))) continue
    kept.push({ hex: group.hex, count: group.count, size: group.size, boxes: group.boxes })
    if (kept.length === 3) break
  }
  return kept
}

export const LINE_COLORS = { horizontal: '#38bdf8', vertical: '#f472b6', diagonal: '#facc15' }

function drawLines(magnitude: Float32Array, direction: Uint8Array, lab: Float32Array, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  const pixels = context.createImageData(width, height)
  const colors = [null, LINE_COLORS.horizontal, LINE_COLORS.vertical, LINE_COLORS.diagonal]
    .map((hex) => hex && [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)))
  for (let i = 0; i < magnitude.length; i++) {
    // The picture faint and grey underneath, so the lines can be found in it.
    const grey = lab[i * 3] * 0.6
    const color = colors[direction[i]]
    const strength = color ? Math.min(1, magnitude[i] / 18) : 0
    for (let c = 0; c < 3; c++) pixels.data[i * 4 + c] = grey * (1 - strength) + (color ? color[c] * strength : 0)
    pixels.data[i * 4 + 3] = 255
  }
  context.putImageData(pixels, 0, 0)
  return canvas.toDataURL('image/png')
}

/** Looks for a beat in narrow bands of the picture, where the whole picture has none. */
function findLocalRhythm(magnitude: Float32Array, width: number, height: number): VisualPassport['rhythm']['local'] {
  let best: (NonNullable<VisualPassport['rhythm']['local']> & { strength: number }) | null = null
  let total = 0
  for (let i = 0; i < magnitude.length; i++) total += magnitude[i]
  const mean = total / magnitude.length
  const spans = [[0, 1], [0, 0.5], [0.25, 0.75], [0.5, 1], [0, 1 / 3], [1 / 6, 0.5], [1 / 3, 2 / 3], [0.5, 5 / 6], [2 / 3, 1]]
  for (const along of ['down', 'across'] as const) {
    const side = along === 'down' ? width : height, length = along === 'down' ? height : width
    const band = Math.max(4, Math.round(side / 8))
    for (let start = 0; start + band <= side; start += Math.max(2, Math.round(band / 2))) {
      for (const [from, to] of spans) {
        const a = Math.floor(from * length), b = Math.floor(to * length)
        if (b - a < 30) continue
        const profile = new Float64Array(b - a)
        for (let t = a; t < b; t++) {
          for (let u = start; u < start + band; u++) {
            profile[t - a] += along === 'down' ? magnitude[t * width + u] : magnitude[u * width + t]
          }
        }
        // A rhythm is made of clear marks, like light on water: a faint texture, like ripples in sand, is not one.
        const energy = profile.reduce((sum, v) => sum + v, 0) / (profile.length * band)
        if (energy < mean * 1.2) continue
        const beat = findRepeat(profile)
        const repeats = beat.lag ? Math.round((b - a) / beat.lag) : 0
        if (beat.strength <= 0.6 || repeats < 3) continue
        // A longer stretch with the same beat says more than a short one.
        const strength = beat.strength * (0.7 + 0.3 * (to - from))
        if (best && best.strength >= strength) continue
        best = along === 'down'
          ? { x: start / width, width: band / width, y: from, height: to - from, repeats, direction: along, strength }
          : { y: start / height, height: band / height, x: from, width: to - from, repeats, direction: along, strength }
      }
    }
  }
  if (!best) return null
  const { strength: _, ...local } = best
  return local
}

function lightnessHistogram(lab: Float32Array, count: number) {
  const bins = new Array<number>(32).fill(0)
  for (let i = 0; i < count; i++) bins[Math.min(31, Math.max(0, Math.floor(lab[i * 3] / 100 * 32)))]++
  return bins.map((n) => n / count)
}

function drawEdges(magnitude: Float32Array, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  const pixels = context.createImageData(width, height)
  for (let i = 0; i < magnitude.length; i++) {
    const v = Math.min(255, magnitude[i] * 9)
    pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = v
    pixels.data[i * 4 + 3] = 255
  }
  context.putImageData(pixels, 0, 0)
  return canvas.toDataURL('image/png')
}

function shrinkProfile(profile: Float64Array, steps = 80) {
  const values = Array.from({ length: steps }, (_, s) => {
    const from = Math.floor(s * profile.length / steps), to = Math.max(from + 1, Math.floor((s + 1) * profile.length / steps))
    let sum = 0
    for (let i = from; i < to; i++) sum += profile[i]
    return sum / (to - from)
  })
  const max = Math.max(...values) || 1
  return values.map((v) => v / max)
}

/** Where a colour sits on the colour wheel: its hue in degrees and how colourful it is. */
export function wheelPosition(hex: string) {
  const [, a, b] = toLab(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16))
  return { hue: hueOf(a, b), chroma: Math.hypot(a, b) }
}

/** 1 means the two halves are mirror images; 0 means they are as different as random pictures. */
function measureSymmetry(image: HTMLImageElement) {
  const { data, width, height } = drawSmall(image, SYMMETRY_SIZE)
  const gray = new Float32Array(width * height)
  for (let i = 0; i < gray.length; i++) gray[i] = toLab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])[0]
  const mean = gray.reduce((sum, v) => sum + v, 0) / gray.length
  const spread = gray.reduce((sum, v) => sum + Math.abs(v - mean), 0) / gray.length
  const score = (mirror: (x: number, y: number) => number) => {
    let diff = 0
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) diff += Math.abs(gray[y * width + x] - gray[mirror(x, y)])
    return spread ? Math.max(0, Math.min(1, 1 - diff / gray.length / (spread * 2))) : 1
  }
  return {
    leftRight: score((x, y) => y * width + (width - 1 - x)),
    topBottom: score((x, y) => (height - 1 - y) * width + x),
  }
}

/** The picture in shades of grey, or in a few flat tones like a value study. */
export function renderMono(image: HTMLImageElement, tones: number | null, maxSide = 1400) {
  const pixels = drawSmall(image, maxSide)
  const { data } = pixels
  const lights = new Float32Array(data.length / 4)
  for (let i = 0; i < lights.length; i++) lights[i] = toLab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])[0]
  let low = 0, high = 100
  if (tones) {
    // Spread the tones between the darkest and lightest parts, ignoring a few stray pixels.
    const sorted = Float32Array.from(lights).sort()
    low = sorted[Math.floor(sorted.length * 0.02)]
    high = sorted[Math.floor(sorted.length * 0.98)]
  }
  for (let i = 0; i < lights.length; i++) {
    let l = lights[i]
    if (tones) {
      const t = Math.min(tones - 1, Math.max(0, Math.floor((l - low) / ((high - low) || 1) * tones)))
      l = tones === 1 ? 50 : (t / (tones - 1)) * 100
    }
    // Back from lightness to an sRGB grey.
    const y = l > 8 ? ((l + 16) / 116) ** 3 : l / 903.3
    const v = Math.round(255 * (y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055))
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v
  }
  const canvas = document.createElement('canvas')
  canvas.width = pixels.width
  canvas.height = pixels.height
  canvas.getContext('2d')!.putImageData(pixels, 0, 0)
  return canvas
}

/**
 * A simple scheme of the picture in flat patches of the given colours, with smooth edges:
 * small specks are taken away and the borders between patches are rounded.
 * Accents stay, even when they are tiny.
 */
export function renderScheme(image: HTMLImageElement, colors: { hex: string; accent: boolean }[], detail = 180, outSide = 1000) {
  // A softened copy first, so texture does not break into specks.
  const scale = Math.min(1, detail / Math.max(image.naturalWidth, image.naturalHeight))
  const w = Math.max(1, Math.round(image.naturalWidth * scale)), h = Math.max(1, Math.round(image.naturalHeight * scale))
  const soft = document.createElement('canvas')
  soft.width = w
  soft.height = h
  const softContext = soft.getContext('2d', { willReadFrequently: true })!
  softContext.filter = 'blur(1px)'
  softContext.drawImage(image, 0, 0, w, h)
  const { data } = softContext.getImageData(0, 0, w, h)

  const targets = colors.map(({ hex }) => toLab(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)))
  const isAccent = colors.map((color) => color.accent)
  let labels = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const lab = toLab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])
    let best = 0, bestDistance = Infinity
    targets.forEach((t, c) => {
      const d = (lab[0] - t[0]) ** 2 + (lab[1] - t[1]) ** 2 + (lab[2] - t[2]) ** 2
      if (d < bestDistance) { bestDistance = d; best = c }
    })
    labels[i] = best
  }

  // Each patch takes the colour most of its neighbours have: specks go, edges calm down.
  const votes = new Float32Array(colors.length)
  for (let pass = 0; pass < 2; pass++) {
    const next = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const own = labels[y * w + x]
        if (isAccent[own]) { next[y * w + x] = own; continue }
        votes.fill(0)
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const yy = Math.min(h - 1, Math.max(0, y + dy)), xx = Math.min(w - 1, Math.max(0, x + dx))
            votes[labels[yy * w + xx]] += 1
          }
        }
        let best = own
        for (let c = 0; c < colors.length; c++) if (votes[c] > votes[best]) best = c
        next[y * w + x] = best
      }
    }
    labels = next
  }

  // Draw larger, choosing for each point the colour that is strongest around it: the borders come out round.
  const outScale = Math.min(outSide / Math.max(w, h), 8)
  const W = Math.round(w * outScale), H = Math.round(h * outScale)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const context = canvas.getContext('2d')!
  const out = context.createImageData(W, H)
  const rgb = colors.map(({ hex }) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)))
  const weight = new Float32Array(colors.length)
  for (let Y = 0; Y < H; Y++) {
    const fy = (Y + 0.5) / outScale - 0.5
    const y0 = Math.floor(fy)
    for (let X = 0; X < W; X++) {
      const fx = (X + 0.5) / outScale - 0.5
      const x0 = Math.floor(fx)
      weight.fill(0)
      for (let dy = -1; dy <= 2; dy++) {
        const yy = Math.min(h - 1, Math.max(0, y0 + dy))
        for (let dx = -1; dx <= 2; dx++) {
          const xx = Math.min(w - 1, Math.max(0, x0 + dx))
          const d2 = (x0 + dx - fx) ** 2 + (y0 + dy - fy) ** 2
          const label = labels[yy * w + xx]
          weight[label] += Math.exp(-d2 / 0.9) * (isAccent[label] ? 2.5 : 1)
        }
      }
      let best = 0
      for (let c = 1; c < colors.length; c++) if (weight[c] > weight[best]) best = c
      const o = (Y * W + X) * 4
      out.data[o] = rgb[best][0]; out.data[o + 1] = rgb[best][1]; out.data[o + 2] = rgb[best][2]; out.data[o + 3] = 255
    }
  }
  context.putImageData(out, 0, 0)
  return canvas
}

/** A scheme with, for each of its points, which colour of the list it is. */
export interface SchemeMap {
  url: string
  width: number
  height: number
  index: Uint8Array
}

/** Draws the scheme once and remembers which colour is where, so taps and highlights are instant. */
export function buildScheme(image: HTMLImageElement, colors: { hex: string; accent: boolean }[], outSide = 600): SchemeMap {
  const canvas = renderScheme(image, colors, 180, outSide)
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  const byColor = new Map(colors.map(({ hex }, n) => [parseInt(hex.slice(1), 16), n]))
  const index = new Uint8Array(canvas.width * canvas.height)
  for (let i = 0; i < index.length; i++) index[i] = byColor.get((data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2]) ?? 0
  return { url: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height, index }
}

export function schemeColorAt(scheme: SchemeMap, x: number, y: number) {
  const px = Math.min(scheme.width - 1, Math.max(0, Math.floor(x * scheme.width)))
  const py = Math.min(scheme.height - 1, Math.max(0, Math.floor(y * scheme.height)))
  return scheme.index[py * scheme.width + px]
}

/** A layer that darkens every part of the scheme that is not the chosen colour, and outlines the chosen parts. */
export function schemeHighlight(scheme: SchemeMap, chosen: number) {
  const { width, height, index } = scheme
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  const out = context.createImageData(width, height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const inside = index[i] === chosen
      if (!inside) { out.data[i * 4 + 3] = 175; continue }
      // A white edge around the chosen parts, so even small ones can be found.
      const edge = (x > 0 && index[i - 1] !== chosen) || (x < width - 1 && index[i + 1] !== chosen)
        || (y > 0 && index[i - width] !== chosen) || (y < height - 1 && index[i + width] !== chosen)
      if (edge) { out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = 255; out.data[i * 4 + 3] = 255 }
    }
  }
  context.putImageData(out, 0, 0)
  return canvas.toDataURL('image/png')
}
