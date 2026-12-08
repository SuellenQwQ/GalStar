import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { GalStarDatabase } from '../src/main/db/database'
import type { AppSettings } from '../src/shared/types'

const tempDirs: string[] = []

function makeTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galstar-db-test-'))
  tempDirs.push(dir)
  return path.join(dir, 'galstar.db')
}

const DEFAULT_SETTINGS: AppSettings = {
  downloadDir: 'C:\\Downloads',
  libraryDir: 'C:\\Games',
  sevenZipPath: '',
  leProcPath: '',
  aria2Enabled: false,
  aria2RpcUrl: 'http://127.0.0.1:6800/jsonrpc',
  aria2Secret: '',
  maxConcurrentDownloads: 3,
  deleteArchiveAfterExtract: false,
  commonPasswords: [],
  nsfwBlur: true,
  maxAutoBackups: 10
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('GalStarDatabase', () => {
  it('runs migrations, performs CRUD, and persists across close/reopen', async () => {
    const dbPath = makeTempDbPath()
    const db = await GalStarDatabase.open({ dbPath })

    const created = db.createGame({
      title: 'Clannad',
      originalTitle: 'CLANNAD',
      developer: 'Key',
      tags: ['泣系', '校园'],
      status: 'playing'
    })
    expect(created.id).toBeTruthy()
    expect(created.tags).toEqual(['泣系', '校园'])

    db.updateGame(created.id, { playtimeSec: 3600, rating: 9.5 })
    db.updateSettings({ maxConcurrentDownloads: 5, commonPasswords: ['gal123'] }, DEFAULT_SETTINGS)

    db.close()
    expect(fs.existsSync(dbPath)).toBe(true)

    const reopened = await GalStarDatabase.open({ dbPath })
    const fetched = reopened.getGame(created.id)
    expect(fetched).not.toBeNull()
    expect(fetched?.title).toBe('Clannad')
    expect(fetched?.playtimeSec).toBe(3600)
    expect(fetched?.rating).toBe(9.5)

    const settings = reopened.getSettings(DEFAULT_SETTINGS)
    expect(settings.maxConcurrentDownloads).toBe(5)
    expect(settings.commonPasswords).toEqual(['gal123'])
    reopened.close()
  })
})
