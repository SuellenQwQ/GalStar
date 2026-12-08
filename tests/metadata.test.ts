import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GalStarDatabase } from '../src/main/db/database'
import { MetadataService } from '../src/main/services/metadataService'
import { cleanTitleForSearch } from '../src/main/utils/titleClean'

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
})
