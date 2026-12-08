import { cleanTitleForSearch } from './titleClean'

/** Lowercase, strip whitespace/punctuation/symbols so titles can be compared loosely. */
export function normalizeForMatch(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\-_.,:;!?'"`~·・、。，：；！？「」『』【】（）()\[\]{}<>《》〈〉～〜ー—–…*+=/\\|&^%$#@]/g, '')
}

function bigrams(s: string): Map<string, number> {
  const map = new Map<string, number>()
  if (s.length < 2) {
    if (s.length === 1) map.set(s, 1)
    return map
  }
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2)
    map.set(g, (map.get(g) ?? 0) + 1)
  }
  return map
}

function dice(a: string, b: string): number {
  const ba = bigrams(a)
  const bb = bigrams(b)
  let overlap = 0
  let total = 0
  for (const v of ba.values()) total += v
  for (const v of bb.values()) total += v
  for (const [g, c] of ba) {
    const o = bb.get(g)
    if (o) overlap += Math.min(c, o)
  }
  return total === 0 ? 0 : (2 * overlap) / total
}

/** Similarity of two raw titles in [0, 1]. */
export function titleSimilarity(rawA: string, rawB: string): number {
  const a = normalizeForMatch(rawA)
  const b = normalizeForMatch(rawB)
  if (!a || !b) return 0
  if (a === b) return 1

  const shorter = a.length <= b.length ? a : b
  const longer = a.length <= b.length ? b : a
  let score = dice(a, b)

  // Containment: one title is a prefix/substring of the other (e.g. subtitle omitted)
  if (shorter.length >= 4 && longer.includes(shorter)) {
    score = Math.max(score, 0.6 + 0.4 * (shorter.length / longer.length))
  }
  return Math.min(1, score)
}

/** Best similarity between any query variant and any candidate title. */
export function bestTitleScore(queries: string[], candidateTitles: Array<string | null | undefined>): number {
  let best = 0
  for (const q of queries) {
    for (const t of candidateTitles) {
      if (!t) continue
      const s = titleSimilarity(q, t)
      if (s > best) best = s
    }
  }
  return best
}

/**
 * Build a short ordered list of search queries from a (folder) title:
 * the cleaned title first, then its longest fragments split by common separators.
 */
export function buildSearchQueries(rawTitle: string, maxQueries = 3): string[] {
  const queries: string[] = []
  const push = (q: string) => {
    const t = q.trim()
    if (t.length >= 2 && !queries.includes(t)) queries.push(t)
  }

  const cleaned = cleanTitleForSearch(rawTitle)
  push(cleaned)

  const fragments = cleaned
    .split(/[\s～〜~\-–—:：\u30fb・\/|]+/)
    .map((f) => f.trim())
    .filter((f) => normalizeForMatch(f).length >= 3)
    .sort((a, b) => b.length - a.length)

  for (const f of fragments) push(f)
  return queries.slice(0, maxQueries)
}

/** Titles to compare candidates against: cleaned title + raw title. */
export function buildReferenceTitles(rawTitle: string): string[] {
  const out: string[] = []
  const cleaned = cleanTitleForSearch(rawTitle)
  if (cleaned) out.push(cleaned)
  if (rawTitle.trim() && !out.includes(rawTitle.trim())) out.push(rawTitle.trim())
  return out
}
