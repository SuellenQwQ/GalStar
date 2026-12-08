import fs from 'node:fs'
import crypto from 'node:crypto'
import type { GalStarDatabase } from '../db/database'
import type {
  Source,
  SourceDownloadOption,
  SourceDownloadType,
  SourceItem
} from '../../shared/types'

export interface ParsedSourceFeed {
  name: string
  homepage: string | null
  icon: string | null
  description: string | null
  items: Array<Omit<SourceItem, 'id' | 'sourceId' | 'sourceName'> & { rawJson?: string }>
}

function isObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v)
}

function isValidDownloadType(t: unknown): t is SourceDownloadType {
  return t === 'direct' || t === 'magnet' || t === 'web'
}

export class SourceService {
  constructor(private readonly db: GalStarDatabase) {}

  parseFeed(rawText: string): ParsedSourceFeed {
    let data: unknown
    try {
      data = JSON.parse(rawText)
    } catch (err) {
      throw new Error(`订阅源 JSON 解析失败: ${(err as Error).message}`)
    }

    if (!isObject(data)) {
      throw new Error('订阅源格式无效：根节点必须是 JSON 对象')
    }

    // GSP v1 format
    if (data.gsp === 1) {
      if (typeof data.name !== 'string' || !data.name.trim()) {
        throw new Error('GSP v1 订阅源缺少有效的 name 字段')
      }
      if (!Array.isArray(data.items)) {
        throw new Error('GSP v1 订阅源缺少 items 数组')
      }

      const items = data.items.map((rawItem, idx) => {
        if (!isObject(rawItem)) {
          throw new Error(`GSP v1 第 ${idx + 1} 个条目格式无效`)
        }
        if (typeof rawItem.title !== 'string' || !rawItem.title.trim()) {
          throw new Error(`GSP v1 第 ${idx + 1} 个条目缺少 title`)
        }
        if (!Array.isArray(rawItem.downloads)) {
          throw new Error(`GSP v1 条目 "${rawItem.title}" 缺少 downloads 数组`)
        }

        const downloads: SourceDownloadOption[] = rawItem.downloads.map((dl, dlIdx) => {
          if (!isObject(dl) || typeof dl.url !== 'string' || !dl.url.trim()) {
            throw new Error(`条目 "${rawItem.title}" 第 ${dlIdx + 1} 个下载项缺少 url`)
          }
          const dlType: SourceDownloadType = isValidDownloadType(dl.type)
            ? dl.type
            : dl.url.trim().startsWith('magnet:')
              ? 'magnet'
              : 'direct'

          return {
            type: dlType,
            label: typeof dl.label === 'string' ? dl.label : undefined,
            url: dl.url.trim(),
            headers: isObject(dl.headers)
              ? Object.fromEntries(
                  Object.entries(dl.headers).map(([k, v]) => [k, String(v)])
                )
              : undefined,
            password: typeof dl.password === 'string' ? dl.password : undefined,
            extractCode: typeof dl.extractCode === 'string' ? dl.extractCode : undefined,
            size: typeof dl.size === 'string' ? dl.size : undefined
          }
        })

        const externalId =
          typeof rawItem.id === 'string' && rawItem.id.trim()
            ? rawItem.id.trim()
            : crypto.createHash('sha1').update(`${rawItem.title}:${idx}`).digest('hex').slice(0, 12)

        return {
          externalId,
          title: rawItem.title.trim(),
          aliases: Array.isArray(rawItem.aliases)
            ? rawItem.aliases.map((a) => String(a)).filter(Boolean)
            : [],
          vndbId: typeof rawItem.vndbId === 'string' && rawItem.vndbId.trim() ? rawItem.vndbId.trim() : null,
          bangumiId:
            typeof rawItem.bangumiId === 'string' && rawItem.bangumiId.trim()
              ? rawItem.bangumiId.trim()
              : null,
          coverUrl: typeof rawItem.cover === 'string' && rawItem.cover.trim() ? rawItem.cover.trim() : null,
          sizeText: typeof rawItem.size === 'string' && rawItem.size.trim() ? rawItem.size.trim() : null,
          tags: Array.isArray(rawItem.tags)
            ? rawItem.tags.map((t) => String(t)).filter(Boolean)
            : [],
          description:
            typeof rawItem.description === 'string' ? rawItem.description : null,
          downloads,
          rawJson: JSON.stringify(rawItem)
        }
      })

      return {
        name: data.name.trim(),
        homepage: typeof data.homepage === 'string' ? data.homepage : null,
        icon: typeof data.icon === 'string' ? data.icon : null,
        description: typeof data.description === 'string' ? data.description : null,
        items
      }
    }

    // Hydra Launcher compatible format: { name, downloads: [{ title, uris[], fileSize?, uploadDate? }] }
    if (typeof data.name === 'string' && data.name.trim() && Array.isArray(data.downloads)) {
      const items = data.downloads.map((rawDl, idx) => {
        if (!isObject(rawDl) || typeof rawDl.title !== 'string' || !rawDl.title.trim()) {
          throw new Error(`Hydra 源第 ${idx + 1} 个条目缺少有效的 title`)
        }
        const uris = Array.isArray(rawDl.uris)
          ? rawDl.uris.map((u) => String(u).trim()).filter(Boolean)
          : []
        if (uris.length === 0) {
          throw new Error(`Hydra 源条目 "${rawDl.title}" 缺少 uris`)
        }

        const sizeText =
          typeof rawDl.fileSize === 'string' && rawDl.fileSize.trim()
            ? rawDl.fileSize.trim()
            : typeof rawDl.fileSize === 'number'
              ? `${(rawDl.fileSize / (1024 * 1024)).toFixed(1)} MB`
              : null

        const downloads: SourceDownloadOption[] = uris.map((uri, uIdx) => ({
          type: uri.startsWith('magnet:') ? 'magnet' : 'direct',
          label: uri.startsWith('magnet:')
            ? `磁力链接 ${uris.length > 1 ? uIdx + 1 : ''}`.trim()
            : `直链 ${uris.length > 1 ? uIdx + 1 : ''}`.trim(),
          url: uri,
          size: sizeText ?? undefined
        }))

        return {
          externalId: crypto
            .createHash('sha1')
            .update(`${rawDl.title}:${uris[0]}`)
            .digest('hex')
            .slice(0, 12),
          title: rawDl.title.trim(),
          aliases: [],
          vndbId: null,
          bangumiId: null,
          coverUrl: null,
          sizeText,
          tags: [],
          description:
            typeof rawDl.uploadDate === 'string' ? `发布时间: ${rawDl.uploadDate}` : null,
          downloads,
          rawJson: JSON.stringify(rawDl)
        }
      })

      return {
        name: data.name.trim(),
        homepage: null,
        icon: null,
        description: '兼容 Hydra 格式导入的订阅源',
        items
      }
    }

    throw new Error(
      '订阅源格式无效：必须是 GSP v1（含 gsp: 1 与 items 数组）或 Hydra（含 name 与 downloads 数组）格式'
    )
  }

  ensureBuiltinSource(builtinFilePath: string): Source | null {
    if (!fs.existsSync(builtinFilePath)) return null
    const existing =
      this.db.findSourceByUrlOrPath(builtinFilePath) ??
      this.db.listSources().find((s) => s.type === 'builtin') ??
      null
    if (existing) return existing
    return this.importFromFile(builtinFilePath, 'builtin')
  }

  async importFromUrl(url: string): Promise<Source> {
    const trimmed = url.trim()
    if (!/^https?:\/\//i.test(trimmed)) {
      throw new Error('订阅源 URL 必须以 http:// 或 https:// 开头')
    }
    const res = await fetch(trimmed, {
      headers: { 'User-Agent': 'galstar/0.1 (https://github.com/galstar)' }
    })
    if (!res.ok) {
      throw new Error(`拉取订阅源失败: HTTP ${res.status} ${res.statusText}`)
    }
    const text = await res.text()
    const parsed = this.parseFeed(text)
    const existing = this.db.findSourceByUrlOrPath(trimmed)

    const source = this.db.upsertSource({
      id: existing?.id,
      name: parsed.name,
      type: 'url',
      urlOrPath: trimmed,
      homepage: parsed.homepage,
      icon: parsed.icon,
      description: parsed.description,
      enabled: existing ? existing.enabled : true,
      lastSyncedAt: new Date().toISOString(),
      itemCount: parsed.items.length
    })

    this.db.replaceSourceItems(source.id, parsed.items)
    return this.db.getSource(source.id)!
  }

  importFromFile(filePath: string, type: 'file' | 'builtin' = 'file'): Source {
    const resolved = filePath.trim()
    if (!fs.existsSync(resolved)) {
      throw new Error(`订阅源文件不存在: ${resolved}`)
    }
    const text = fs.readFileSync(resolved, 'utf8')
    const parsed = this.parseFeed(text)
    const existing = this.db.findSourceByUrlOrPath(resolved)

    const source = this.db.upsertSource({
      id: existing?.id,
      name: parsed.name,
      type,
      urlOrPath: resolved,
      homepage: parsed.homepage,
      icon: parsed.icon,
      description: parsed.description,
      enabled: existing ? existing.enabled : true,
      lastSyncedAt: new Date().toISOString(),
      itemCount: parsed.items.length
    })

    this.db.replaceSourceItems(source.id, parsed.items)
    return this.db.getSource(source.id)!
  }

  async refreshSource(sourceId: string): Promise<Source> {
    const source = this.db.getSource(sourceId)
    if (!source) throw new Error(`订阅源不存在: ${sourceId}`)
    if (source.type === 'url') {
      return this.importFromUrl(source.urlOrPath)
    }
    return this.importFromFile(source.urlOrPath, source.type)
  }

  listSources(): Source[] {
    return this.db.listSources()
  }

  toggleSource(sourceId: string, enabled: boolean): void {
    this.db.toggleSource(sourceId, enabled)
  }

  deleteSource(sourceId: string): void {
    this.db.deleteSource(sourceId)
  }

  searchItems(query: string, sourceId?: string): SourceItem[] {
    return this.db.searchSourceItems(query, sourceId)
  }
}
