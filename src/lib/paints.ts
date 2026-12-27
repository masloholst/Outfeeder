import { backend, currentUserId, isAccount } from './backend'
import { toHex, toLab } from './visualAnalysis'

/** A paint the artist has: its name as they wrote it and the colour it gives out of the tube. */
export interface Paint {
  name: string
  hex: string | null
  /** True when the colour was found from the name, false when the artist chose it. */
  guessed: boolean
}

/**
 * Common artist paints and the colour each gives, in English and Russian.
 * The colours are typical, not exact: brands differ a little.
 */
const LIBRARY: { names: string[]; hex: string }[] = [
  { names: ['titanium white', 'white', 'белила титановые', 'титановые белила', 'белила'], hex: '#f6f6f2' },
  { names: ['zinc white', 'белила цинковые', 'цинковые белила'], hex: '#f1f2ee' },
  { names: ['ivory black', 'bone black', 'кость жженая', 'черная кость'], hex: '#2a2826' },
  { names: ['lamp black', 'carbon black', 'black', 'сажа газовая', 'сажа', 'черная'], hex: '#1f1f1f' },
  { names: ['mars black', 'марс черный'], hex: '#262422' },
  { names: ['paynes grey', 'payne grey', 'серый пейна', 'пейна'], hex: '#3d4650' },
  { names: ['neutral grey', 'grey', 'gray', 'серая', 'серый'], hex: '#8a8a88' },
  { names: ['lemon yellow', 'cadmium yellow lemon', 'желтая лимонная', 'лимонная', 'кадмий лимонный'], hex: '#f2e600' },
  { names: ['cadmium yellow light', 'кадмий желтый светлый'], hex: '#fbd400' },
  { names: ['cadmium yellow deep', 'кадмий желтый темный'], hex: '#f39800' },
  { names: ['cadmium yellow medium', 'cadmium yellow', 'кадмий желтый средний', 'кадмий желтый'], hex: '#f7b500' },
  { names: ['hansa yellow', 'primary yellow', 'yellow', 'желтая основная', 'желтая'], hex: '#f7d812' },
  { names: ['naples yellow', 'неаполитанская желтая', 'неаполитанская'], hex: '#f0d28a' },
  { names: ['gold ochre', 'golden ochre', 'охра золотистая'], hex: '#c98a1c' },
  { names: ['yellow ochre', 'ochre', 'охра светлая', 'охра желтая', 'охра'], hex: '#c8952e' },
  { names: ['raw sienna', 'сиена натуральная'], hex: '#b8762b' },
  { names: ['burnt sienna', 'сиена жженая'], hex: '#8a3b1f' },
  { names: ['raw umber', 'умбра натуральная'], hex: '#6b5230' },
  { names: ['burnt umber', 'умбра жженая'], hex: '#4f3423' },
  { names: ['van dyck brown', 'van dyke brown', 'ван дик', 'вандик'], hex: '#3b2a20' },
  { names: ['mars brown', 'марс коричневый'], hex: '#5b3a2a' },
  { names: ['caput mortuum', 'капут мортуум'], hex: '#5a2a2a' },
  { names: ['indian red', 'light red', 'english red', 'красная английская', 'индийская красная'], hex: '#9b3a2a' },
  { names: ['cadmium orange', 'orange', 'кадмий оранжевый', 'оранжевая'], hex: '#f07a10' },
  { names: ['cadmium red light', 'кадмий красный светлый'], hex: '#e33b1d' },
  { names: ['cadmium red deep', 'cadmium red dark', 'кадмий красный темный', 'кадмий пурпурный'], hex: '#a81d22' },
  { names: ['cadmium red medium', 'cadmium red', 'кадмий красный средний', 'кадмий красный'], hex: '#cf2a20' },
  { names: ['vermilion', 'vermillion', 'киноварь'], hex: '#e2402a' },
  { names: ['scarlet', 'алая'], hex: '#e0302a' },
  { names: ['primary red', 'red', 'красная основная', 'красная'], hex: '#d02a2a' },
  { names: ['alizarin crimson', 'crimson', 'madder lake', 'краплак красный', 'краплак'], hex: '#9c1a2c' },
  { names: ['carmine', 'кармин'], hex: '#a3142f' },
  { names: ['permanent rose', 'quinacridone rose', 'rose', 'хинакридон розовый', 'розовая'], hex: '#c8285e' },
  { names: ['magenta', 'quinacridone magenta', 'primary magenta', 'маджента', 'пурпурная'], hex: '#b0216a' },
  { names: ['dioxazine violet', 'dioxazine purple', 'violet', 'purple', 'диоксазин фиолетовый', 'фиолетовая'], hex: '#3d2266' },
  { names: ['cobalt violet', 'кобальт фиолетовый'], hex: '#8a4f9e' },
  { names: ['ultramarine blue', 'french ultramarine', 'ultramarine', 'ультрамарин'], hex: '#2a2f9a' },
  { names: ['cobalt blue', 'кобальт синий'], hex: '#1f4fa8' },
  { names: ['cerulean blue', 'cerulean', 'церулеум'], hex: '#2b7cbf' },
  { names: ['prussian blue', 'берлинская лазурь', 'лазурь'], hex: '#13324d' },
  { names: ['phthalo blue', 'phthalocyanine blue', 'фтало синий', 'голубая фц', 'синяя фц', 'фталоцианиновая синяя'], hex: '#0e2f78' },
  { names: ['primary blue', 'cyan', 'blue', 'синяя основная', 'голубая', 'синяя'], hex: '#1f5fae' },
  { names: ['indigo', 'индиго'], hex: '#2b3149' },
  { names: ['turquoise', 'бирюзовая'], hex: '#1a9a9a' },
  { names: ['viridian', 'изумрудная зеленая', 'изумрудная'], hex: '#1f7a5c' },
  { names: ['phthalo green', 'phthalocyanine green', 'фтало зеленый', 'зеленая фц', 'фталоцианиновая зеленая'], hex: '#0c5a45' },
  { names: ['chromium oxide green', 'oxide of chromium', 'окись хрома'], hex: '#5d7a44' },
  { names: ['sap green', 'зеленый сок'], hex: '#4f6b2a' },
  { names: ['hookers green', 'hooker green', 'хукер'], hex: '#2f5a2f' },
  { names: ['olive green', 'оливковая'], hex: '#6b6b2a' },
  { names: ['terre verte', 'green earth', 'зеленая земля'], hex: '#7a8a68' },
  { names: ['mars red', 'марс красный'], hex: '#a33a26' },
  { names: ['mars yellow', 'марс желтый'], hex: '#c88a2a' },
  { names: ['mars orange', 'марс оранжевый'], hex: '#b8561f' },
  { names: ['mars violet', 'марс фиолетовый'], hex: '#5e3036' },
  { names: ['red ochre', 'охра красная'], hex: '#a14a2a' },
  { names: ['dark ochre', 'охра темная'], hex: '#8a5a22' },
  { names: ['sepia', 'сепия'], hex: '#4a3a2a' },
  { names: ['quinacridone violet', 'хинакридон фиолетовый'], hex: '#6a1f4f' },
  { names: ['quinacridone red', 'хинакридон красный'], hex: '#b8203a' },
  { names: ['cobalt green', 'кобальт зеленый'], hex: '#3a8a6a' },
  { names: ['cobalt turquoise', 'кобальт бирюзовый'], hex: '#1f8f95' },
  { names: ['cadmium green', 'кадмий зеленый'], hex: '#3e8f3e' },
  { names: ['volkonskoite', 'волконскоит'], hex: '#5a7a5a' },
  { names: ['strontium yellow', 'стронциановая желтая', 'стронциановая'], hex: '#f2e21a' },
  { names: ['permanent green light', 'green', 'зеленая светлая', 'зеленая травяная', 'зеленая'], hex: '#4caa3a' },
]

const normalize = (text: string) => text.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim()

/** The stem of a word: "сиенна жжёная" and "сиена жженая", "изумрудный" and "изумрудная" become the same. */
const stem = (word: string) => {
  const single = word.replace(/(.)\1+/g, '$1')
  if (single.length <= 4) return single
  return single.replace(/(ого|его|ая|яя|ый|ий|ой|ое|ее|ые|ие|ую|юю|ых|их|ым|им|ов|es|s|а|я|ы|и|й|е)$/, '')
}
const stems = (text: string) => normalize(text).split(' ').filter(Boolean).map(stem)
const sameWord = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)))

const ALIASES = LIBRARY.flatMap((entry) => entry.names.map((name) => ({ hex: entry.hex, words: stems(name), length: name.length })))

/** The colour of a paint from its name, or null when the name is not known. */
export function guessPaintColor(name: string) {
  const words = stems(name)
  let best: { hex: string; count: number; length: number } | null = null
  for (const alias of ALIASES) {
    // Every word of the known name has to be in the artist's name, in any order,
    // and the name with the most matching words wins: "Cadmium Red Light" beats "Cadmium Red".
    if (!alias.words.every((word) => words.some((own) => sameWord(own, word)))) continue
    if (!best || alias.words.length > best.count || (alias.words.length === best.count && alias.length > best.length)) {
      best = { hex: alias.hex, count: alias.words.length, length: alias.length }
    }
  }
  return best?.hex ?? null
}

export const STARTER_PAINTS = ['Titanium White', 'Lamp Black', 'Lemon Yellow', 'Cadmium Red Light', 'Alizarin Crimson', 'Ultramarine Blue', 'Yellow Ochre', 'Burnt Umber']

// One list for the artist, whatever project is open: the paints on the table are the same.
const paintsKey = () => `outfeeder:paints:${currentUserId}`

/** Colours guessed from names are guessed again, so a better guess reaches lists made before it. */
const refresh = (paints: Paint[]) => paints.map((paint) => {
  if (paint.hex && !paint.guessed) return paint
  const hex = guessPaintColor(paint.name)
  return { ...paint, hex, guessed: hex !== null }
})

function parse(text: string | null): Paint[] {
  try {
    const list = JSON.parse(text ?? '[]')
    return Array.isArray(list) ? list.filter((paint) => typeof paint?.name === 'string') : []
  } catch {
    return []
  }
}

function merge(first: Paint[], second: Paint[]) {
  const names = new Set(first.map((paint) => normalize(paint.name)))
  return [...first, ...second.filter((paint) => !names.has(normalize(paint.name)))]
}

/** The paints kept on this device. Lists kept per project before are joined in. */
export function readPaints(): Paint[] {
  let paints = parse(localStorage.getItem(paintsKey()))
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(`${paintsKey()}:`)) paints = merge(paints, parse(localStorage.getItem(key)))
  }
  return refresh(paints)
}

/** Saves on this device and, with an account, in the account, so every device has the same paints. */
export function writePaints(paints: Paint[]) {
  localStorage.setItem(paintsKey(), JSON.stringify(paints))
  for (const key of Object.keys(localStorage)) if (key.startsWith(`${paintsKey()}:`)) localStorage.removeItem(key)
  if (isAccount()) {
    void backend.auth.updateUser({ data: { paints } }).then(({ error }) => {
      if (error) console.error('Could not save the paints in the account', error)
    })
  }
}

/** The paints of the account joined with those of this device; saved back when the device had more. */
export async function loadPaints(): Promise<Paint[]> {
  const here = readPaints()
  if (!isAccount()) return here
  const { data, error } = await backend.auth.getUser()
  if (error || !data.user) return here
  const saved = parse(JSON.stringify(data.user.user_metadata?.paints ?? []))
  const paints = refresh(merge(saved, here))
  if (paints.length !== saved.length || localStorage.getItem(paintsKey()) === null) writePaints(paints)
  else localStorage.setItem(paintsKey(), JSON.stringify(paints))
  return paints
}

/** Paints from text: one per line, or separated by commas or semicolons. Names already there are skipped. */
export function paintsFromText(text: string, existing: Paint[]): Paint[] {
  const known = new Set(existing.map((paint) => normalize(paint.name)))
  const added: Paint[] = []
  for (const raw of text.split(/[\n,;]+/)) {
    const name = raw.replace(/^[\s\-•*\d.)]+/, '').trim()
    if (!name || known.has(normalize(name))) continue
    known.add(normalize(name))
    const hex = guessPaintColor(name)
    added.push({ name, hex, guessed: hex !== null })
  }
  return [...existing, ...added]
}

// --- mixing ---------------------------------------------------------------------

/*
 * Paint mixes by absorbing light, not like light on a screen: blue and yellow make green, not grey.
 * This uses the Kubelka–Munk model on each colour channel: each paint absorbs some of the light,
 * a mix absorbs the share-weighted sum. It is an estimate: real paints also differ in strength.
 */
const linear = (channel: number) => {
  const c = channel / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
const gamma = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)

function absorption(hex: string) {
  return [1, 3, 5].map((at) => {
    const r = Math.min(0.995, Math.max(0.003, linear(parseInt(hex.slice(at, at + 2), 16))))
    return (1 - r) ** 2 / (2 * r)
  })
}

function mixed(ks: number[][], parts: number[]) {
  const total = parts.reduce((a, b) => a + b, 0)
  const rgb = [0, 1, 2].map((c) => {
    let k = 0
    for (let i = 0; i < ks.length; i++) k += ks[i][c] * parts[i] / total
    return gamma(1 + k - Math.sqrt(k * k + 2 * k))
  })
  return rgb as [number, number, number]
}

export interface Recipe {
  target: string
  result: string
  /** Paints with how many parts of each, the most first. */
  parts: { name: string; hex: string; parts: number; touch: boolean }[]
  /** How far the mix is from the colour, in ΔE: under 5 is hard to tell apart. */
  difference: number
}


/** The simplest mix of up to three of the paints that comes close to the colour. */
export function findRecipe(targetHex: string, paints: Paint[]): Recipe | null {
  // The same colour from the same paints gives the same recipe: it is worked out once.
  const key = targetHex + JSON.stringify(paints.map((paint) => [paint.name, paint.hex]))
  if (!recipes.has(key)) recipes.set(key, workOutRecipe(targetHex, paints))
  return recipes.get(key)!
}

const recipes = new Map<string, Recipe | null>()

function workOutRecipe(targetHex: string, paints: Paint[]): Recipe | null {
  const usable = paints.filter((paint): paint is Paint & { hex: string } => paint.hex !== null)
  if (!usable.length) return null
  const target = toLab(parseInt(targetHex.slice(1, 3), 16), parseInt(targetHex.slice(3, 5), 16), parseInt(targetHex.slice(5, 7), 16))
  const ks = usable.map((paint) => absorption(paint.hex))
  // White covers strongly: a part of it lightens a mix more than its own colour alone says.
  const strength = usable.map((paint) => tintingStrength(paint.name, paint.hex))
  const differenceOf = (picks: number[], weights: number[]) => {
    const lab = toLab(...mixed(picks.map((i) => ks[i]), weights.map((w, n) => w * strength[picks[n]])))
    return paintDifference(lab, target)
  }
  // Shares from a drop to a lot: 1 : 1 up to 1 : 60, the way light tints need much white and a touch of colour.
  const ratios = Array.from({ length: 49 }, (_, i) => 60 ** ((i - 24) / 24))

  type Found = { score: number; picks: number[]; weights: number[] }
  let best: Found | null = null
  const consider = (picks: number[], weights: number[]) => {
    const score = differenceOf(picks, weights) + 4 * (picks.length - 1)
    if (!best || score < best.score) best = { score, picks, weights }
  }

  const pairs: { score: number; picks: number[] }[] = []
  for (let a = 0; a < usable.length; a++) {
    consider([a], [1])
    for (let b = a + 1; b < usable.length; b++) {
      let pairBest = Infinity
      for (const r of ratios) {
        const d = differenceOf([a, b], [r, 1])
        if (d < pairBest) pairBest = d
        consider([a, b], [r, 1])
      }
      pairs.push({ score: pairBest, picks: [a, b] })
    }
  }

  // Three paints: those of the best pairs, and those nearest the colour themselves.
  const promising = [...new Set([
    ...pairs.sort((p, q) => p.score - q.score).slice(0, 6).flatMap((pair) => pair.picks),
    ...rankForTarget(ks, target).slice(0, 5),
  ])].slice(0, 10)
  const coarse = ratios.filter((_, i) => i % 3 === 0)
  for (let x = 0; x < promising.length; x++) {
    for (let y = x + 1; y < promising.length; y++) {
      for (let z = y + 1; z < promising.length; z++) {
        const picks = [promising[x], promising[y], promising[z]]
        let local: { d: number; weights: number[] } = { d: Infinity, weights: [1, 1, 1] }
        for (const r1 of coarse) {
          for (const r2 of coarse) {
            const d = differenceOf(picks, [r1, r2, 1])
            if (d < local.d) local = { d, weights: [r1, r2, 1] }
          }
        }
        // A finer look around the best coarse shares.
        for (let step = 0; step < 2; step++) {
          for (const f1 of [0.6, 0.8, 1, 1.25, 1.6]) {
            for (const f2 of [0.6, 0.8, 1, 1.25, 1.6]) {
              const weights = [local.weights[0] * f1, local.weights[1] * f2, 1]
              const d = differenceOf(picks, weights)
              if (d < local.d) local = { d, weights }
            }
          }
        }
        consider(picks, local.weights)
      }
    }
  }

  const found = best as Found | null
  if (!found) return null
  const { parts, touch, weights } = readableParts(found.weights)
  const rgb = mixed(found.picks.map((i) => ks[i]), weights.map((p, n) => p * strength[found.picks[n]]))
  return {
    target: targetHex,
    result: toHex(...rgb.map((v) => Math.max(0, Math.min(255, v))) as [number, number, number]),
    difference: differenceOf(found.picks, weights),
    parts: found.picks
      .map((i, n) => ({ name: usable[i].name, hex: usable[i].hex, parts: parts[n], touch: touch[n] }))
      .sort((p, q) => Number(p.touch) - Number(q.touch) || q.parts - p.parts),
  }
}

/**
 * Shares as whole parts that are easy to measure. A paint under 4% of the mix is "a touch", so it
 * does not turn the others into big numbers; the rest are counted from the smallest of them.
 * Returns the weights the parts stand for, so the shown mix is the one described.
 */
function readableParts(weights: number[]) {
  const total = weights.reduce((sum, w) => sum + w, 0)
  const touch = weights.map((w) => weights.length > 1 && w / total < 0.04)
  if (touch.every(Boolean)) touch.fill(false)
  const counted = weights.filter((_, n) => !touch[n])
  const smallest = Math.min(...counted)
  let parts = weights.map((w, n) => {
    if (touch[n]) return 0
    const v = w / smallest
    return v < 10 ? Math.round(v) : v < 50 ? Math.round(v / 5) * 5 : Math.round(v / 10) * 10
  })
  const divisor = parts.filter((p) => p > 0).reduce(gcd)
  parts = parts.map((p) => p / divisor)
  const unit = smallest * divisor
  return { parts, touch, weights: weights.map((w, n) => (touch[n] ? w / unit : parts[n])) }
}

const WHITE_STRENGTH = 6

/**
 * How different two colours look to a painter. In dark colours the eye still tells brown from black,
 * but plain ΔE calls them close, so hue and colourfulness count more the darker the colour is.
 */
function paintDifference(lab: [number, number, number], target: [number, number, number]) {
  const weight = Math.max(1, 2.5 - target[0] / 40)
  return Math.hypot(lab[0] - target[0], (lab[1] - target[1]) * weight, (lab[2] - target[2]) * weight)
}

/*
 * How strongly a paint colours a mix, compared with an ordinary one. Earth colours are weak, so a
 * pale tint takes less white than their dark colour suggests; phthalo and quinacridone are strong.
 * Typical of artist paints: brands differ.
 */
const STRENGTHS: [RegExp, number][] = [
  [/phthalo|фц|фтало/, 4],
  [/quinacridone|хинакридон|dioxazine|диоксазин|prussian|берлинск|лазурь|indigo|индиго/, 2.5],
  [/black|черн|сажа|кость/, 1.5],
  [/cadmium|кадмий|hansa|vermilion|киноварь/, 1.2],
  [/ochre|охр|sienna|сиен|umber|умбр|mars|марс|oxide|окись|terre|earth|земл|caput|капут|indian|english|английск|van dyck|van dyke|ван дик|сепия|sepia|naples|неаполитанск|volkonsk|волконскоит/, 0.5],
]

function tintingStrength(name: string, hex: string) {
  if (isWhite(hex)) return WHITE_STRENGTH
  const words = normalize(name)
  return STRENGTHS.find(([pattern]) => pattern.test(words))?.[1] ?? 1
}

function isWhite(hex: string) {
  const [l, a, b] = toLab(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16))
  return l > 90 && Math.hypot(a, b) < 8
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/** Paints ordered by how near their own colour, or their colour with white or black, is to the target. */
function rankForTarget(ks: number[][], target: [number, number, number]) {
  return ks
    .map((k, i) => {
      const lab = toLab(...mixed([k], [1]))
      const hueGap = Math.hypot(lab[1] - target[1], lab[2] - target[2])
      return { i, gap: hueGap + Math.abs(lab[0] - target[0]) * 0.3 }
    })
    .sort((a, b) => a.gap - b.gap)
    .map(({ i }) => i)
}
