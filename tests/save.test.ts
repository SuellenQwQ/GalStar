import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import AdmZip from 'adm-zip'
import { afterEach, describe, expect, it } from 'vitest'
import { GalStarDatabase } from '../src/main/db/database'
import { SaveService } from '../src/main/services/saveService'
import type { AppSettings } from '../src/shared/types'

const tempDirs: string[] = []

function makeSettings(dir: string, patch: Partial<AppSettings> = {}): AppSettings {
  return {
    libraryDir: path.join(dir, 'games'),
    saveBackupsDir: '',
    sevenZipPath: '',
    leProcPath: '',
    deleteArchiveAfterExtract: false,
    commonPasswords: [],
    nsfwBlur: true,
    defaultAutoBackupSave: true,
    autoScanSaveOnImport: true,
    backupBeforeLaunch: false,
    skipUnchangedSaveBackup: true,
    maxAutoBackups: 10,
    ...patch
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
    expect(backup.contentHash).toBeTruthy()

    // Mutate save file & add extra file
    fs.writeFileSync(path.join(saveDir, 'slot01.sav'), 'corrupted-progress')
    fs.writeFileSync(path.join(saveDir, 'slot02.sav'), 'extra')

    saveService.restoreBackup(backup.id)

    expect(fs.readFileSync(path.join(saveDir, 'slot01.sav'), 'utf8')).toBe('chapter-1-progress')
    expect(fs.existsSync(path.join(saveDir, 'slot02.sav'))).toBe(false)

    const backups = saveService.listBackups(game.id)
    expect(backups.some((b) => b.label === '还原前自动备份')).toBe(true)

    // Export backup zip to a custom target path
    const exported = saveService.exportBackupFile(backup.id, path.join(dir, 'exported.zip'))
    expect(fs.existsSync(exported)).toBe(true)

    db.close()
  })

  it('skips unchanged saves when deduplicating auto-backups and backs up after changes', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galstar-save-dedup-'))
    tempDirs.push(dir)

    const saveDir = path.join(dir, 'saves')
    const customBackupsRoot = path.join(dir, 'onedrive-backups')
    fs.mkdirSync(saveDir, { recursive: true })
    fs.writeFileSync(path.join(saveDir, 'slot01.dat'), 'state-v1')

    const db = await GalStarDatabase.open({ dbPath: path.join(dir, 'test.db') })
    const game = db.createGame({
      title: 'DedupVN',
      saveDir,
      autoBackupSave: true
    })

    const saveService = new SaveService(db, path.join(dir, 'default-backups'), () =>
      makeSettings(dir, { saveBackupsDir: customBackupsRoot })
    )

    const first = saveService.createAutoBackupIfChanged(game.id, '首次自动备份')
    expect(first.created).toBe(true)
    expect(first.backup?.archivePath.startsWith(path.resolve(customBackupsRoot))).toBe(true)

    const unchanged = saveService.createAutoBackupIfChanged(game.id, '无变化触发')
    expect(unchanged.created).toBe(false)
    expect(unchanged.reason).toBe('unchanged')

    // Modify save file -> next auto backup runs
    fs.writeFileSync(path.join(saveDir, 'slot01.dat'), 'state-v2')
    const second = saveService.createAutoBackupIfChanged(game.id, '推进剧情后')
    expect(second.created).toBe(true)
    expect(second.backup?.contentHash).not.toBe(first.backup?.contentHash)

    const all = saveService.listAllBackups()
    expect(all).toHaveLength(2)
    expect(all[0].gameTitle).toBe('DedupVN')

    db.close()
  })

  it('auto-detects save folder inside installDir or user save roots and discovers runtime-modified folders', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galstar-save-detect-'))
    tempDirs.push(dir)

    const installDir = path.join(dir, 'games', 'CloverDays')
    const internalSave = path.join(installDir, 'savedata')
    fs.mkdirSync(internalSave, { recursive: true })
    fs.writeFileSync(path.join(internalSave, 'save01.sav'), 'abc')

    const roamingDir = path.join(dir, 'roaming')
    const oddSaveDir = path.join(roamingDir, 'MysteriousVendor', 'StrangeSlot')
    fs.mkdirSync(oddSaveDir, { recursive: true })

    const db = await GalStarDatabase.open({ dbPath: path.join(dir, 'test.db') })
    const g1 = db.createGame({
      title: 'Clover Days',
      installDir
    })
    const g2 = db.createGame({
      title: 'Unfamiliar Title',
      autoBackupSave: true
    })

    const saveService = new SaveService(
      db,
      path.join(dir, 'backups'),
      () => makeSettings(dir),
      [{ dir: roamingDir, label: 'AppData\\Roaming' }]
    )

    const det1 = saveService.autoDetectSaveDir(g1.id)
    expect(det1.detected).toBe(true)
    expect(det1.saveDir).toBe(path.resolve(internalSave))

    // Simulate runtime write into an unfamiliar folder during gameplay
    const sessionStart = Date.now()
    fs.writeFileSync(path.join(oddSaveDir, 'save00.dat'), 'runtime-save')

    const det2 = saveService.autoDetectSaveDir(g2.id, { sinceMs: sessionStart })
    expect(det2.detected).toBe(true)
    expect(det2.saveDir).toBe(path.resolve(oddSaveDir))

    db.close()
  })

  it('creates unique zip paths for rapid backups and preserves live saves if restore fails or rejects zip-slip', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galstar-save-safety-'))
    tempDirs.push(dir)

    const saveDir = path.join(dir, 'saves')
    fs.mkdirSync(saveDir, { recursive: true })
    fs.writeFileSync(path.join(saveDir, 'slot01.sav'), 'live-progress')

    const db = await GalStarDatabase.open({ dbPath: path.join(dir, 'test.db') })
    const game = db.createGame({
      title: 'SafetyVN',
      saveDir,
      autoBackupSave: true
    })

    const saveService = new SaveService(db, path.join(dir, 'backups'), () => makeSettings(dir))

    // Two rapid backups in quick succession should never overwrite each other's zip file
    const b1 = saveService.createBackup(game.id, '快速备份-1')
    fs.writeFileSync(path.join(saveDir, 'slot01.sav'), 'live-progress-v2')
    const b2 = saveService.createBackup(game.id, '快速备份-2')

    expect(b1.archivePath).not.toBe(b2.archivePath)
    expect(fs.existsSync(b1.archivePath)).toBe(true)
    expect(fs.existsSync(b2.archivePath)).toBe(true)
    expect(saveService.listBackups(game.id)[0].id).toBe(b2.id)

    // Corrupt backup zip should leave live save directory intact and not create a pre-restore snapshot
    const corruptedZipPath = path.join(dir, 'corrupted.zip')
    fs.writeFileSync(corruptedZipPath, 'not-a-valid-zip')
    const corruptRecord = db.createSaveBackupRecord({
      gameId: game.id,
      label: '损坏备份',
      isAuto: false,
      archivePath: corruptedZipPath,
      sourceSaveDir: saveDir,
      sizeBytes: 15,
      contentHash: null
    })
    expect(() => saveService.restoreBackup(corruptRecord.id)).toThrow()
    expect(fs.readFileSync(path.join(saveDir, 'slot01.sav'), 'utf8')).toBe('live-progress-v2')
    expect(saveService.listBackups(game.id).some((b) => b.label === '还原前自动备份')).toBe(false)

    // Zip-slip path traversal entry should be rejected before touching live save files
    const evilZip = new AdmZip()
    evilZip.addFile('escape.txt', Buffer.from('evil'))
    evilZip.getEntries()[0].entryName = '../../escape.txt'
    const evilZipPath = path.join(dir, 'evil.zip')
    evilZip.writeZip(evilZipPath)
    const evilRecord = db.createSaveBackupRecord({
      gameId: game.id,
      label: '越权路径备份',
      isAuto: false,
      archivePath: evilZipPath,
      sourceSaveDir: saveDir,
      sizeBytes: fs.statSync(evilZipPath).size,
      contentHash: null
    })
    expect(() => saveService.restoreBackup(evilRecord.id)).toThrow(/非法路径/)
    expect(fs.readFileSync(path.join(saveDir, 'slot01.sav'), 'utf8')).toBe('live-progress-v2')
    expect(fs.existsSync(path.join(dir, 'escape.txt'))).toBe(false)

    db.close()
  })
})
