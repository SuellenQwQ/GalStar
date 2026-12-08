import fs from 'node:fs'
import path from 'node:path'
import type { GalStarDatabase } from '../db/database'
import type { AutoMatchBatchResult, AutoMatchResult, Game, MetadataCandidate } from '../../shared/types'
import { cleanTitleForSearch } from '../utils/titleClean'
import { bestTitleScore, buildReferenceTitles, buildSearchQueries } from '../utils/titleMatch'

const USER_AGENT = 'galstar/0.1 (https://github.com/galstar)'

/** A candidate is accepted as "the same game" at or above this similarity. */
export const AUTO_MATCH_THRESHOLD = 0.6
/** Stop trying further queries once a candidate reaches this similarity. */
const STRONG_MATCH = 0.9

function stripVndbBbCode(text: string | null | undefined): string | null {
  if (!text) return null
  return text
    .replace(/\[url=[^\]]*\](.*?)\[\/url\]/gi, '$1')
    .replace(/\[spoiler\][\s\S]*?\[\/spoiler\]/gi, '')
    .replace(/\[\/?(?:b|i|u|s|code|quote|raw)\]/gi, '')
    .trim()
}

function guessImageExt(url: string, contentType?: string | null): string {
  if (contentType) {
    if (contentType.includes('png')) return '.png'
    if (contentType.includes('webp')) return '.webp'
    if (contentType.includes('gif')) return '.gif'
    if (contentType.includes('jpeg') || contentType.includes('jpg')) return '.jpg'
  }
  const cleanUrl = url.split('?')[0].toLowerCase()
  for (const ext of ['.png', '.webp', '.gif', '.jpeg', '.jpg']) {
    if (cleanUrl.endsWith(ext)) return ext === '.jpeg' ? '.jpg' : ext
  }
  return '.jpg'
}

function uniqueStrings(list: Array<string | null | undefined>): string[] {
  const out: string[] = []
  for (const s of list) {
    const t = s?.trim()
    if (t && !out.includes(t)) out.push(t)
  }
  return out
}

interface ScoredCandidate {
  candidate: MetadataCandidate
  score: number
}

export class MetadataService {
  constructor(
    private readonly db: GalStarDatabase,
    private readonly mediaDir: string
  ) {
    fs.mkdirSync(this.mediaDir, { recursive: true })
  }

  // ==================== Bangumi ====================

  async searchBangumi(rawQuery: string): Promise<MetadataCandidate[]> {
    const keyword = cleanTitleForSearch(rawQuery)
    if (!keyword) return []

    const res = await fetch('https://api.bgm.tv/v0/search/subjects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT
      },
      body: JSON.stringify({
        keyword,
        filter: { type: [4] }
      })
    })

    if (!res.ok) {
      throw new Error(`Bangumi 搜索失败: HTTP ${res.status}`)
    }

    const json = (await res.json()) as { data?: Array<Record<string, unknown>> }
    const list = Array.isArray(json.data) ? json.data : []

    return list.map((item) => this.mapBangumiSubject(item))
  }

  async getBangumiSubject(id: string): Promise<MetadataCandidate | null> {
    const cleanId = id.replace(/^bgm/i, '').trim()
    if (!cleanId) return null

    const res = await fetch(`https://api.bgm.tv/v0/subjects/${encodeURIComponent(cleanId)}`, {
      headers: { 'User-Agent': USER_AGENT }
    })
    if (res.status === 404) return null
    if (!res.ok) {
      throw new Error(`Bangumi 详情获取失败: HTTP ${res.status}`)
    }
    const item = (await res.json()) as Record<string, unknown>
    return this.mapBangumiSubject(item)
  }

  private mapBangumiSubject(item: Record<string, unknown>): MetadataCandidate {
    const images = (item.images as Record<string, string> | undefined) ?? {}
    const tagsArr = Array.isArray(item.tags) ? (item.tags as Array<{ name?: string }>) : []
    const ratingObj = item.rating as { score?: number } | undefined
    const infobox = Array.isArray(item.infobox)
      ? (item.infobox as Array<{ key?: string; value?: unknown }>)
      : []

    let developer: string | null = null
    const aliases: string[] = []
    for (const entry of infobox) {
      if (!entry.key) continue
      if (!developer && ['开发', '发行', '游戏开发商', '制作'].includes(entry.key)) {
        if (typeof entry.value === 'string') developer = entry.value
      }
      if (entry.key === '别名') {
        if (typeof entry.value === 'string') {
          aliases.push(entry.value)
        } else if (Array.isArray(entry.value)) {
          for (const v of entry.value as Array<{ v?: string }>) {
            if (v && typeof v.v === 'string') aliases.push(v.v)
          }
        }
      }
    }

    const nameCn = item.name_cn ? String(item.name_cn) : ''
    const name = item.name ? String(item.name) : ''

    return {
      provider: 'bangumi',
      externalId: String(item.id ?? ''),
      title: nameCn || name,
      originalTitle: name || null,
      developer,
      releaseDate: item.date ? String(item.date) : null,
      description: item.summary ? String(item.summary) : null,
      coverUrl: images.large || images.common || images.medium || null,
      nsfw: Boolean(item.nsfw),
      tags: tagsArr
        .map((t) => t.name)
        .filter((n): n is string => Boolean(n))
        .slice(0, 12),
      rating: typeof ratingObj?.score === 'number' ? ratingObj.score : null,
      altTitles: uniqueStrings([nameCn, name, ...aliases]),
      backdropUrl: null
    }
  }

  // ==================== VNDB ====================

  async searchVndb(rawQuery: string): Promise<MetadataCandidate[]> {
    const q = cleanTitleForSearch(rawQuery)
    if (!q) return []

    return this.queryVndb(['search', '=', q], 10)
  }

  async getVndbById(vndbId: string): Promise<MetadataCandidate | null> {
    const trimmed = vndbId.trim()
    if (!trimmed) return null
    const normalized = /^v\d+$/i.test(trimmed) ? trimmed.toLowerCase() : `v${trimmed}`
    const results = await this.queryVndb(['id', '=', normalized], 1)
    return results[0] ?? null
  }

  private async queryVndb(filters: unknown[], resultsLimit: number): Promise<MetadataCandidate[]> {
    const res = await fetch('https://api.vndb.org/kana/vn', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT
      },
      body: JSON.stringify({
        filters,
        fields:
          'id,title,alttitle,aliases,titles.lang,titles.title,released,developers.name,description,' +
          'image.url,image.sexual,screenshots.url,screenshots.sexual,screenshots.violence,' +
          'tags.name,tags.rating,rating',
        results: resultsLimit
      })
    })

    if (!res.ok) {
      throw new Error(`VNDB 查询失败: HTTP ${res.status}`)
    }

    const json = (await res.json()) as { results?: Array<Record<string, unknown>> }
    const items = Array.isArray(json.results) ? json.results : []

    return items.map((vn) => {
      const developers = Array.isArray(vn.developers)
        ? (vn.developers as Array<{ name?: string }>)
        : []
      const image = vn.image as { url?: string; sexual?: number } | undefined
      const tags = Array.isArray(vn.tags)
        ? (vn.tags as Array<{ name?: string; rating?: number }>)
        : []
      const titles = Array.isArray(vn.titles)
        ? (vn.titles as Array<{ lang?: string; title?: string }>)
        : []
      const screenshots = Array.isArray(vn.screenshots)
        ? (vn.screenshots as Array<{ url?: string; sexual?: number; violence?: number }>)
        : []
      const aliases = Array.isArray(vn.aliases) ? (vn.aliases as string[]) : []

      const topTags = tags
        .filter((t) => t.name && (t.rating ?? 0) >= 1.5)
        .sort((a, b) => b.rating! - a.rating!)
        .slice(0, 12)
        .map((t) => t.name!)

      const zhTitle =
        titles.find((t) => t.lang === 'zh-Hans')?.title || titles.find((t) => t.lang === 'zh-Hant')?.title
      const romaji = vn.title ? String(vn.title) : ''
      const original = vn.alttitle ? String(vn.alttitle) : ''
      const safeShot = screenshots.find((s) => s.url && (s.sexual ?? 0) === 0 && (s.violence ?? 0) === 0)

      return {
        provider: 'vndb' as const,
        externalId: String(vn.id ?? ''),
        // Prefer Chinese title, then original (Japanese) title, then romaji
        title: zhTitle || original || romaji,
        originalTitle: original || romaji || null,
        developer: developers[0]?.name ?? null,
        releaseDate: vn.released ? String(vn.released) : null,
        description: stripVndbBbCode(vn.description as string | undefined),
        coverUrl: image?.url ?? null,
        nsfw: (image?.sexual ?? 0) >= 1,
        tags: topTags,
        rating: typeof vn.rating === 'number' ? Number((vn.rating / 10).toFixed(1)) : null,
        altTitles: uniqueStrings([zhTitle, original, romaji, ...titles.map((t) => t.title), ...aliases]),
        backdropUrl: safeShot?.url ?? null
      }
    })
  }

  // ==================== Manual search helpers ====================

  async searchAll(
    query: string,
    provider: 'all' | 'bangumi' | 'vndb' = 'all'
  ): Promise<MetadataCandidate[]> {
    const tasks: Array<Promise<MetadataCandidate[]>> = []
    if (provider === 'all' || provider === 'bangumi') {
      tasks.push(this.searchBangumi(query).catch(() => []))
    }
    if (provider === 'all' || provider === 'vndb') {
      tasks.push(this.searchVndb(query).catch(() => []))
    }
    const results = await Promise.all(tasks)
    return results.flat()
  }

  async fetchByIds(
    vndbId?: string | null,
    bangumiId?: string | null
  ): Promise<MetadataCandidate | null> {
    if (bangumiId) {
      const bgm = await this.getBangumiSubject(bangumiId).catch(() => null)
      if (bgm) return bgm
    }
    if (vndbId) {
      const vn = await this.getVndbById(vndbId).catch(() => null)
      if (vn) return vn
    }
    return null
  }

  // ==================== Images ====================

  async cacheImage(gameId: string, imageUrl: string, baseName: 'cover' | 'backdrop'): Promise<string | null> {
    try {
      const res = await fetch(imageUrl, {
        headers: { 'User-Agent': USER_AGENT }
      })
      if (!res.ok) return null
      const contentType = res.headers.get('content-type')
      const ext = guessImageExt(imageUrl, contentType)
      const relPath = `${gameId}/${baseName}${ext}`
      const absPath = path.join(this.mediaDir, relPath)
      fs.mkdirSync(path.dirname(absPath), { recursive: true })
      const buf = Buffer.from(await res.arrayBuffer())
      if (buf.length === 0) return null
      fs.writeFileSync(absPath, buf)
      return relPath
    } catch {
      return null
    }
  }

  async cacheCoverImage(gameId: string, coverUrl: string): Promise<string | null> {
    return this.cacheImage(gameId, coverUrl, 'cover')
  }

  async applyCandidateToGame(gameId: string, candidate: MetadataCandidate): Promise<Game> {
    const existing = this.db.getGame(gameId)
    if (!existing) throw new Error(`游戏不存在: ${gameId}`)

    let coverPath = existing.coverPath
    if (candidate.coverUrl) {
      const cached = await this.cacheImage(gameId, candidate.coverUrl, 'cover')
      if (cached) {
        coverPath = cached
      }
    }

    let backdropPath = existing.backdropPath
    if (candidate.backdropUrl) {
      const cached = await this.cacheImage(gameId, candidate.backdropUrl, 'backdrop')
      if (cached) {
        backdropPath = cached
      }
    }

    const mergedTags = Array.from(new Set([...(candidate.tags ?? []), ...existing.tags])).slice(0, 20)

    return this.db.updateGame(gameId, {
      title: candidate.title || existing.title,
      originalTitle: candidate.originalTitle ?? existing.originalTitle,
      vndbId: candidate.provider === 'vndb' ? candidate.externalId : existing.vndbId,
      bangumiId: candidate.provider === 'bangumi' ? candidate.externalId : existing.bangumiId,
      developer: candidate.developer ?? existing.developer,
      releaseDate: candidate.releaseDate ?? existing.releaseDate,
      description: candidate.description ?? existing.description,
      tags: mergedTags,
      coverPath,
      backdropPath,
      nsfw: candidate.nsfw || existing.nsfw,
      rating: candidate.rating ?? existing.rating
    })
  }

  // ==================== Auto match ====================

  /** Search both providers with several query variants and rank candidates by title similarity. */
  async findBestMatches(rawTitle: string): Promise<{ best: ScoredCandidate | null; others: ScoredCandidate[] }> {
    const references = buildReferenceTitles(rawTitle)
    const queries = buildSearchQueries(rawTitle)
    const seen = new Map<string, ScoredCandidate>()
    let anySuccess = false

    for (const query of queries) {
      const [bgm, vndb] = await Promise.all([
        this.searchBangumi(query).then(
          (r) => {
            anySuccess = true
            return r
          },
          () => [] as MetadataCandidate[]
        ),
        this.searchVndb(query).then(
          (r) => {
            anySuccess = true
            return r
          },
          () => [] as MetadataCandidate[]
        )
      ])

      for (const candidate of [...vndb, ...bgm]) {
        const key = `${candidate.provider}:${candidate.externalId}`
        if (seen.has(key)) continue
        const score = bestTitleScore(references, [
          candidate.title,
          candidate.originalTitle,
          ...(candidate.altTitles ?? [])
        ])
        seen.set(key, { candidate, score })
      }

      const top = Math.max(0, ...Array.from(seen.values()).map((s) => s.score))
      if (top >= STRONG_MATCH) break
    }

    if (!anySuccess) {
      throw new Error('无法连接 Bangumi / VNDB，请检查网络后重试')
    }

    const ranked = Array.from(seen.values())
      .filter((s) => s.score >= AUTO_MATCH_THRESHOLD)
      // Higher score first; on ties prefer VNDB (richer data: aliases, screenshots)
      .sort((a, b) => b.score - a.score || (a.candidate.provider === 'vndb' ? -1 : 1))

    return { best: ranked[0] ?? null, others: ranked.slice(1) }
  }

  /** Identify a game from its title (or parent install folder fallback), then sync metadata and images. */
  async autoMatchGame(gameId: string): Promise<AutoMatchResult> {
    const game = this.db.getGame(gameId)
    if (!game) throw new Error(`游戏不存在: ${gameId}`)

    let { best, others } = await this.findBestMatches(game.title)

    // Fallback: if folder was named generically (e.g. "Game" / "CHS"), try parent folder or exe name
    if (!best && game.installDir) {
      const parentName = path.basename(path.dirname(game.installDir))
      const genericRoots = new Set(['galgame', 'galgames', 'galstars', 'galstargames', 'games', 'downloads', 'desktop'])
      if (parentName && parentName !== game.title && !genericRoots.has(parentName.toLowerCase()) && !/^[a-z]:\\?$/i.test(parentName)) {
        const fallback = await this.findBestMatches(parentName)
        if (fallback.best) {
          best = fallback.best
          others = fallback.others
        }
      }
    }

    if (!best) {
      return {
        gameId,
        matched: false,
        score: 0,
        candidate: null,
        game,
        message: `未能自动识别“${game.title}”，可在详情页点“刮削元数据”手动搜索`
      }
    }

    let chosen = best.candidate
    // Enrich Bangumi hits with the full subject (infobox, full summary)
    if (chosen.provider === 'bangumi') {
      const detail = await this.getBangumiSubject(chosen.externalId).catch(() => null)
      if (detail) {
        chosen = {
          ...detail,
          coverUrl: detail.coverUrl ?? chosen.coverUrl,
          altTitles: uniqueStrings([...(chosen.altTitles ?? []), ...(detail.altTitles ?? [])])
        }
      }
    }

    let updated = await this.applyCandidateToGame(gameId, chosen)

    // Cross-link the other provider's id, and borrow images it has if we lack them
    const other = others.find((o) => o.candidate.provider !== chosen.provider)
    if (other) {
      const patch: { vndbId?: string; bangumiId?: string } = {}
      if (other.candidate.provider === 'vndb' && !updated.vndbId) patch.vndbId = other.candidate.externalId
      if (other.candidate.provider === 'bangumi' && !updated.bangumiId) patch.bangumiId = other.candidate.externalId
      if (Object.keys(patch).length > 0) {
        updated = this.db.updateGame(gameId, patch)
      }
      if (!updated.coverPath && other.candidate.coverUrl) {
        const cover = await this.cacheImage(gameId, other.candidate.coverUrl, 'cover')
        if (cover) updated = this.db.updateGame(gameId, { coverPath: cover })
      }
      if (!updated.backdropPath && other.candidate.backdropUrl) {
        const backdrop = await this.cacheImage(gameId, other.candidate.backdropUrl, 'backdrop')
        if (backdrop) updated = this.db.updateGame(gameId, { backdropPath: backdrop })
      }
    }

    const source = chosen.provider === 'vndb' ? 'VNDB' : 'Bangumi'
    return {
      gameId,
      matched: true,
      score: Number(best.score.toFixed(2)),
      candidate: chosen,
      game: updated,
      message: `已识别为“${updated.title}”（${source}，匹配度 ${Math.round(best.score * 100)}%）${
        updated.coverPath ? '，封面已同步' : '，但该条目没有封面'
      }`
    }
  }

  /** Auto-match games that still have no cover. Sequential to be polite to the APIs. */
  async autoMatchMissing(
    onEach?: (result: AutoMatchResult) => void,
    onlyUnmatched = false
  ): Promise<AutoMatchBatchResult> {
    const targets = this.db
      .listGames()
      .filter((g) => !g.coverPath && (!onlyUnmatched || (!g.vndbId && !g.bangumiId)))
    let matched = 0
    for (const game of targets) {
      try {
        const result = await this.autoMatchGame(game.id)
        if (result.matched) matched += 1
        onEach?.(result)
      } catch {
        // network failure for one game should not abort the batch
      }
      await new Promise((resolve) => setTimeout(resolve, 400))
    }
    return { total: targets.length, matched }
  }
}
