import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { GalStarDatabase } from '../src/main/db/database'
import { SourceService } from '../src/main/services/sourceService'

const tempDirs: string[] = []

async function createTestContext() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galstar-source-test-'))
  tempDirs.push(dir)
  const db = await GalStarDatabase.open({ dbPath: path.join(dir, 'test.db') })
  const service = new SourceService(db)
  return { dir, db, service }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('SourceService', () => {
  it('parses GSP v1 and Hydra formats and searches by aliases', async () => {
    const { dir, db, service } = await createTestContext()

    const gspFile = path.join(dir, 'gsp.json')
    fs.writeFileSync(
      gspFile,
      JSON.stringify({
        gsp: 1,
        name: '测试 GSP 源',
        items: [
          {
            id: 'item-1',
            title: '白色相簿2',
            aliases: ['White Album 2', 'WA2'],
            vndbId: 'v7771',
            downloads: [
              { type: 'direct', url: 'https://example.com/wa2.7z', password: 'pw1' },
              { type: 'web', url: 'https://example.com/page', extractCode: 'abcd' }
            ]
          }
        ]
      })
    )

    const hydraFile = path.join(dir, 'hydra.json')
    fs.writeFileSync(
      hydraFile,
      JSON.stringify({
        name: 'Hydra 兼容源',
        downloads: [
          {
            title: 'Summer Pockets',
            uris: [
              'magnet:?xt=urn:btih:123456',
              'https://cdn.example.com/sp.zip'
            ],
            fileSize: '4.2 GB'
          }
        ]
      })
    )

    const s1 = service.importFromFile(gspFile)
    const s2 = service.importFromFile(hydraFile)
    expect(s1.itemCount).toBe(1)
    expect(s2.itemCount).toBe(1)

    const aliasHits = service.searchItems('WA2')
    expect(aliasHits).toHaveLength(1)
    expect(aliasHits[0].title).toBe('白色相簿2')

    const hydraHits = service.searchItems('Summer', s2.id)
    expect(hydraHits).toHaveLength(1)
    expect(hydraHits[0].downloads[0].type).toBe('magnet')
    expect(hydraHits[0].downloads[1].type).toBe('direct')

    db.close()
  })

  it('throws readable error for invalid JSON or invalid schema', async () => {
    const { db, service } = await createTestContext()
    expect(() => service.parseFeed('{broken')).toThrow(/JSON 解析失败/)
    expect(() => service.parseFeed(JSON.stringify({ foo: 'bar' }))).toThrow(/订阅源格式无效/)
    db.close()
  })
})
