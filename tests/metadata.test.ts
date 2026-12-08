import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GalStarDatabase } from '../src/main/db/database'
import { MetadataService } from '../src/main/services/metadataService'
import { cleanTitleForSearch } from '../src/main/utils/titleClean'
import { titleSimilarity } from '../src/main/utils/titleMatch'

const tempDirs: string[] = []
const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('MetadataService', () => {
  it('cleans noisy titles and queries Bangumi/VNDB with mocked fetch + caches cover', async () => {
    expect(cleanTitleForSearch('【汉化硬盘版】CLANNAD [v1.0] (中文)')).toBe('CLANNAD')

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galstar-meta-test-'))
    tempDirs.push(dir)
    const db = await GalStarDatabase.open({ dbPath: path.join(dir, 'test.db') })
    const mediaDir = path.join(dir, 'media')
    const service = new MetadataService(db, mediaDir)

    globalThis.fetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('api.bgm.tv')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 13,
                name: 'CLANNAD',
                name_cn: 'CLANNAD',
                summary: '光坂小镇的物语',
                date: '2004-04-28',
                nsfw: false,
                images: { large: 'https://img.example.com/clannad.png' },
                tags: [{ name: 'Key' }, { name: '催泪' }],
                rating: { score: 9.3 }
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      if (url.includes('api.vndb.org')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 'v4',
                title: 'CLANNAD',
                alttitle: 'クラナド',
                released: '2004-04-28',
                developers: [{ name: 'Key' }],
                description: '[b]Classic[/b] VN',
                image: { url: 'https://img.example.com/v4.png', sexual: 0 },
                tags: [{ name: 'Nakige', rating: 2.9 }],
                rating: 89
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      if (url.includes('img.example.com')) {
        return new Response(Buffer.from('PNG_BYTES'), {
          status: 200,
          headers: { 'Content-Type': 'image/png' }
        })
      }
      return new Response('not found', { status: 404 })
    }) as typeof fetch

    const results = await service.searchAll('【汉化】CLANNAD')
    expect(results).toHaveLength(2)
    expect(results.map((r) => r.provider)).toEqual(['bangumi', 'vndb'])

    const game = db.createGame({ title: 'CLANNAD' })
    const updated = await service.applyCandidateToGame(game.id, results[1])
    expect(updated.vndbId).toBe('v4')
    expect(updated.developer).toBe('Key')
    expect(updated.description).toBe('Classic VN')
    expect(updated.coverPath).toBe(`${game.id}/cover.png`)
    expect(fs.existsSync(path.join(mediaDir, updated.coverPath!))).toBe(true)

    db.close()
  })

  it('auto-matches Chinese title via VNDB multilingual titles, rejects unrelated Bangumi hits, and syncs cover + backdrop', async () => {
    expect(titleSimilarity('保健室的老师与沉迷吹泡泡的助手', '保健室のトクベツ授業！')).toBeLessThan(0.5)
    expect(titleSimilarity('保健室的老师与沉迷吹泡泡的助手', '保健室的老师与沉迷吹泡泡的助手')).toBe(1)

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galstar-automatch-test-'))
    tempDirs.push(dir)
    const db = await GalStarDatabase.open({ dbPath: path.join(dir, 'test.db') })
    const mediaDir = path.join(dir, 'media')
    const service = new MetadataService(db, mediaDir)

    globalThis.fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('api.bgm.tv')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 267975,
                name: '保健室のトクベツ授業！',
                name_cn: '',
                images: { large: 'https://img.example.com/wrong.jpg' }
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      if (url.includes('api.vndb.org')) {
        const body = JSON.parse(String(init?.body ?? '{}'))
        const q = String(body?.filters?.[2] ?? '')
        if (!q.includes('保健室')) {
          return new Response(JSON.stringify({ results: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          })
        }
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 'v28666',
                title: 'Hokenshitsu no Sensei to Shabondama Chuudoku no Joshu',
                alttitle: '保健室のセンセーとシャボン玉中毒の助手',
                aliases: ['ホケジョ', 'Hokejo'],
                titles: [
                  { lang: 'ja', title: '保健室のセンセーとシャボン玉中毒の助手' },
                  { lang: 'zh-Hans', title: '保健室的老师与沉迷吹泡泡的助手' }
                ],
                released: '2020-11-27',
                developers: [{ name: 'Citrus' }],
                description: 'Citrus visual novel',
                image: { url: 'https://img.example.com/cv94254.jpg', sexual: 0 },
                screenshots: [{ url: 'https://img.example.com/sf144095.jpg', sexual: 0, violence: 0 }],
                tags: [{ name: 'Comedy', rating: 2.5 }],
                rating: 74.2
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      if (url.includes('img.example.com')) {
        return new Response(Buffer.from('JPG_BYTES'), {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' }
        })
      }
      return new Response('not found', { status: 404 })
    }) as typeof fetch

    const game = db.createGame({
      title: '保健室的老师与沉迷吹泡泡的助手',
      installDir: 'C:\\galgame\\保健室的老师与沉迷吹泡泡的助手'
    })

    const res = await service.autoMatchGame(game.id)
    expect(res.matched).toBe(true)
    expect(res.score).toBe(1)
    expect(res.game?.vndbId).toBe('v28666')
    expect(res.game?.bangumiId).toBeNull()
    expect(res.game?.title).toBe('保健室的老师与沉迷吹泡泡的助手')
    expect(res.game?.originalTitle).toBe('保健室のセンセーとシャボン玉中毒の助手')
    expect(res.game?.developer).toBe('Citrus')
    expect(res.game?.coverPath).toBe(`${game.id}/cover.jpg`)
    expect(res.game?.backdropPath).toBe(`${game.id}/backdrop.jpg`)
    expect(fs.existsSync(path.join(mediaDir, res.game!.coverPath!))).toBe(true)
    expect(fs.existsSync(path.join(mediaDir, res.game!.backdropPath!))).toBe(true)

    // Also test parent-folder fallback when subfolder was named "Game"
    const nestedGame = db.createGame({
      title: 'Game',
      installDir: 'C:\\galgame\\保健室的老师与沉迷吹泡泡的助手\\Game'
    })
    const batch = await service.autoMatchMissing(undefined, true)
    expect(batch.total).toBe(1)
    expect(batch.matched).toBe(1)
    expect(db.getGame(nestedGame.id)?.vndbId).toBe('v28666')

    db.close()
  })
})
