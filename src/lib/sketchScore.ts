import { toLab } from './visualAnalysis'
import type { PaletteColor, VisualPassport } from './visualAnalysis'
import type { VisualExtras } from './visualExtras'

/** What is measured of a picture to compare it with a reference. */
export interface Measured { passport: VisualPassport; extras: VisualExtras }

/** How close a sketch is to the reference, 0–100 for each side and in all, with what differs most. */
export interface SketchScore {
  overall: number
  silhouette: number
  colour: number
  light: number
  composition: number
  hints: string[]
}

const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)))
const labOf = (hex: string) => toLab(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16))

/** Each colour of one palette finds the nearest of the other, counted by how much of the picture it covers. */
function paletteDistance(a: PaletteColor[], b: PaletteColor[]) {
  const one = (from: PaletteColor[], to: PaletteColor[]) => {
    const targets = to.map((color) => labOf(color.hex))
    let sum = 0, weight = 0
    for (const color of from) {
      const lab = labOf(color.hex)
      sum += color.share * Math.min(...targets.map((t) => Math.hypot(lab[0] - t[0], lab[1] - t[1], lab[2] - t[2])))
      weight += color.share
    }
    return weight ? sum / weight : 0
  }
  if (!a.length || !b.length) return 50
  return (one(a, b) + one(b, a)) / 2
}

/** The share of tones the two pictures have in common, on 8 broad steps from dark to light. */
function toneOverlap(a: number[], b: number[]) {
  const broad = (histogram: number[]) => {
    const out = new Array(8).fill(0)
    histogram.forEach((share, n) => { out[Math.floor(n * 8 / histogram.length)] += share })
    const total = out.reduce((sum, v) => sum + v, 0) || 1
    return out.map((v) => v / total)
  }
  const [x, y] = [broad(a), broad(b)]
  return x.reduce((sum, v, n) => sum + Math.min(v, y[n]), 0)
}

/** Where the figure is and how large, from its grid. */
function figure(grid: number[]) {
  const side = Math.round(Math.sqrt(grid.length))
  let area = 0, x = 0, y = 0
  grid.forEach((v, n) => { area += v; x += v * ((n % side) + 0.5) / side; y += v * (Math.floor(n / side) + 0.5) / side })
  return { area: area / (grid.length || 1), x: area ? x / area : 0.5, y: area ? y / area : 0.5 }
}

function compareOne(sketch: Measured, reference: Measured): SketchScore {
  const a = sketch.passport, b = reference.passport
  const hints: { text: string; size: number }[] = []
  const hint = (size: number, more: string, less: string, limit: number) => { if (Math.abs(size) > limit) hints.push({ text: size > 0 ? more : less, size: Math.abs(size) / limit }) }

  // Silhouette: how much the two figures cover the same places.
  const ga = sketch.extras.silhouette.grid, gb = reference.extras.silhouette.grid
  let together = 0, either = 0
  if (ga?.length && ga.length === gb?.length) ga.forEach((v, n) => { together += Math.min(v, gb[n]); either += Math.max(v, gb[n]) })
  const silhouette = either ? clamp(100 * together / either) : 50
  if (ga?.length && gb?.length) {
    const fa = figure(ga), fb = figure(gb)
    if (fb.area > 0) hint(fa.area / fb.area - 1, 'Figure larger', 'Figure smaller', 0.25)
    hint(fa.x - fb.x, 'Figure further right', 'Figure further left', 0.08)
    hint(fa.y - fb.y, 'Figure lower', 'Figure higher', 0.08)
  }

  // Colour: the palettes and accents, then warmth and strength of colour.
  const colour = clamp(100 - paletteDistance([...a.palette, ...a.accents], [...b.palette, ...b.accents]) * 3)
  const warmth = (p: VisualPassport) => (p.temperature.warm + p.temperature.cool ? p.temperature.warm / (p.temperature.warm + p.temperature.cool) : 0.5)
  hint(warmth(a) - warmth(b), 'Colours warmer', 'Colours cooler', 0.15)
  hint(a.saturation.value - b.saturation.value, 'Colours stronger', 'Colours more muted', 6)

  // Light: the tones they share, and how far apart light and dark are.
  const light = clamp(toneOverlap(a.histogram, b.histogram) * 100 - Math.abs(a.contrast.value - b.contrast.value) * 1.5)
  hint(a.brightness.value - b.brightness.value, 'Lighter', 'Darker', 6)
  hint(a.contrast.value - b.contrast.value, 'More contrast', 'Less contrast', 5)

  // Composition: where the weight sits, and where the picture is empty.
  const weightShift = Math.hypot(a.weightCenter.x - b.weightCenter.x, a.weightCenter.y - b.weightCenter.y)
  const sameEmpty = a.emptyCells.length && a.emptyCells.length === b.emptyCells.length
    ? a.emptyCells.filter((empty, n) => empty === b.emptyCells[n]).length / a.emptyCells.length
    : 0.5
  const composition = clamp((1 - weightShift * 3) * 60 + sameEmpty * 40)
  hint(a.detail.value - b.detail.value, 'More detail', 'Less detail', Math.max(4, b.detail.value * 0.3))

  return {
    overall: clamp((silhouette + colour + light + composition) / 4),
    silhouette, colour, light, composition,
    hints: hints.sort((x, y) => y.size - x.size).slice(0, 3).map((entry) => entry.text),
  }
}

/** Compared with every reference; the numbers are their average, the hints those of the closest one. */
export function scoreSketch(sketch: Measured, references: Measured[]): SketchScore | null {
  if (!references.length) return null
  const scores = references.map((reference) => compareOne(sketch, reference))
  const mean = (key: 'overall' | 'silhouette' | 'colour' | 'light' | 'composition') => clamp(scores.reduce((sum, s) => sum + s[key], 0) / scores.length)
  const closest = scores.reduce((best, s) => (s.overall > best.overall ? s : best))
  return { overall: mean('overall'), silhouette: mean('silhouette'), colour: mean('colour'), light: mean('light'), composition: mean('composition'), hints: closest.hints }
}
