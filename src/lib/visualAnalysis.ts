// Measures a picture: colours, tones, composition, symmetry, lines, rhythm and detail.
// Everything is computed on a small copy in the browser, so the picture never leaves the device.

export interface PaletteColor {
  hex: string
  share: number
  lightness: number
}

export interface VisualPassport {
  palette: PaletteColor[]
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
  symmetry: { leftRight: number; topBottom: number }
  lines: { horizontal: number; vertical: number; diagonal: number; label: string }
  rhythm: { label: string; strength: number; repeats: number | null; direction: 'across' | 'down' | null }
  detail: { value: number; label: string }
}

const SIZE = 240
const SYMMETRY_SIZE = 64

// --- colour math -------------------------------------------------------------

function toLinear(channel: number) {
  const c = channel / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function toLab(r: number, g: number, b: number): [number, number, number] {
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
const toHex = (r: number, g: number, b: number) =>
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
  return groups
    .filter((group) => group.n / count >= 0.01)
    .map((group) => ({
      hex: toHex(group.r / group.n, group.g / group.n, group.b / group.n),
      share: group.n / count,
      lightness: group.l / group.n,
    }))
    .sort((a, b) => b.share - a.share)
    .slice(0, 8)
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
      if (angle > 67.5 && angle < 112.5) horizontal += m
      else if (angle < 22.5 || angle > 157.5) vertical += m
      else diagonal += m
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
  for (let gy = 0; gy < cells; gy++) {
    for (let gx = 0; gx < cells; gx++) {
      let edges = 0, n = 0
      for (let y = Math.floor(gy * height / cells); y < Math.floor((gy + 1) * height / cells); y++) {
        for (let x = Math.floor(gx * width / cells); x < Math.floor((gx + 1) * width / cells); x++) { edges += magnitude[y * width + x]; n++ }
      }
      if (n && edges / n < 2.5) empty++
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
  const warmShare = warm + cool ? warm / (warm + cool) : 0
  return {
    palette,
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
    rhythm: {
      strength: Math.max(0, Math.min(1, beat.strength)),
      repeats,
      direction: hasRhythm ? beat.direction : null,
      label: !hasRhythm ? 'No clear repeats' : `About ${repeats} repeats ${beat.direction === 'across' ? 'across' : 'top to bottom'}`,
    },
    detail: { value: meanEdge, label: level(meanEdge, 4, 10, ['Calm', 'Moderate', 'Busy']) },
  }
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
