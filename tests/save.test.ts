import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { GalStarDatabase } from '../src/main/db/database'
import { SaveService } from '../src/main/services/saveService'
import type { AppSettings } from '../src/shared/types'

const tempDirs: string[] = []

function makeSettings(dir: string): AppSettings {
  return {
    downloadDir: path.join(dir, 'downloads'),
    libraryDir: path.join(dir, 'games'),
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
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('SaveService', () => {
  it('creates backup, restores modified saves, and creates a pre-restore safety snapshot', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galstar-save-test-'))
    tempDirs.push(dir)

    const saveDir = path.join(dir, 'game', 'savedata')
    fs.mkdirSync(saveDir, { recursive: true })
    fs.writeFileSync(path.join(saveDir, 'slot01.sav'), 'chapter-1-progress')

    const db = await GalStarDatabase.open({ dbPath: path.join(dir, 'test.db') })
    const game = db.createGame({
      title: 'TestVN',
      installDir: path.join(dir, 'game'),
      saveDir
    })

    const saveService = new SaveService(db, path.join(dir, 'backups'), () => makeSettings(dir))
    const backup = saveService.createBackup(game.id, '第一章存档')
    expect(fs.existsSync(backup.archivePath)).toBe(true)

    // Mutate save file & add extra file
    fs.writeFileSync(path.join(saveDir, 'slot01.sav'), 'corrupted-progress')
    fs.writeFileSync(path.join(saveDir, 'slot02.sav'), 'extra')

    saveService.restoreBackup(backup.id)

    expect(fs.readFileSync(path.join(saveDir, 'slot01.sav'), 'utf8')).toBe('chapter-1-progress')
    expect(fs.existsSync(path.join(saveDir, 'slot02.sav'))).toBe(false)

    const backups = saveService.listBackups(game.id)
    expect(backups.some((b) => b.label === '还原前自动备份')).toBe(true)

    db.close()
  })
})
