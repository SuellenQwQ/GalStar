import fs from 'node:fs'
import path from 'node:path'
import type { GalStarDatabase } from '../db/database'
import type { Game, MetadataCandidate } from '../../shared/types'
import { cleanTitleForSearch } from '../utils/titleClean'

const USER_AGENT = 'galstar/0.1 (https://github.com/galstar)'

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

export class MetadataService {
  constructor(
    private readonly db: GalStarDatabase,
    private readonly mediaDir: string
  ) {
    fs.mkdirSync(this.mediaDir, { recursive: true })
  }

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
    for (const entry of infobox) {
      if (entry.key && ['开发', '发行', '游戏开发商', '制作'].includes(entry.key)) {
        if (typeof entry.value === 'string') {
          developer = entry.value
          break
        }
      }
    }

    return {
      provider: 'bangumi',
      externalId: String(item.id ?? ''),
      title: String(item.name_cn || item.name || ''),
      originalTitle: item.name ? String(item.name) : null,
      developer,
      releaseDate: item.date ? String(item.date) : null,
      description: item.summary ? String(item.summary) : null,
      coverUrl: images.large || images.common || images.medium || null,
      nsfw: Boolean(item.nsfw),
      tags: tagsArr
        .map((t) => t.name)
        .filter((n): n is string => Boolean(n))
        .slice(0, 12),
      rating: typeof ratingObj?.score === 'number' ? ratingObj.score : null
    }
  }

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
          'id,title,alttitle,released,developers.name,description,image.url,image.sexual,tags.name,tags.rating,rating',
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

      const topTags = tags
        .filter((t) => t.name && (t.rating ?? 0) >= 1.5)
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
        .slice(0, 12)
        .map((t) => t.name!)

      return {
        provider: 'vndb',
        externalId: String(vn.id ?? ''),
        title: String(vn.title ?? ''),
        originalTitle: vn.alttitle ? String(vn.alttitle) : null,
        developer: developers[0]?.name ?? null,
        releaseDate: vn.released ? String(vn.released) : null,
        description: stripVndbBbCode(vn.description as string | undefined),
        coverUrl: image?.url ?? null,
        nsfw: (image?.sexual ?? 0) >= 1,
        tags: topTags,
        rating: typeof vn.rating === 'number' ? Number((vn.rating / 10).toFixed(1)) : null
      }
    })
  }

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

  async cacheCoverImage(gameId: string, coverUrl: string): Promise<string | null> {
    try {
      const res = await fetch(coverUrl, {
        headers: { 'User-Agent': USER_AGENT }
      })
      if (!res.ok) return null
      const contentType = res.headers.get('content-type')
      const ext = guessImageExt(coverUrl, contentType)
      const relPath = `${gameId}/cover${ext}`
      const absPath = path.join(this.mediaDir, relPath)
      fs.mkdirSync(path.dirname(absPath), { recursive: true })
      const buf = Buffer.from(await res.arrayBuffer())
      fs.writeFileSync(absPath, buf)
      return relPath
    } catch {
      return null
    }
  }

  async applyCandidateToGame(gameId: string, candidate: MetadataCandidate): Promise<Game> {
    const existing = this.db.getGame(gameId)
    if (!existing) throw new Error(`游戏不存在: ${gameId}`)

    let coverPath = existing.coverPath
    if (candidate.coverUrl) {
      const cached = await this.cacheCoverImage(gameId, candidate.coverUrl)
      if (cached) {
        coverPath = cached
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
      nsfw: candidate.nsfw || existing.nsfw,
      rating: candidate.rating ?? existing.rating
    })
  }
}
