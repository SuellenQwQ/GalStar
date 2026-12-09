import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { GalStarDatabase } from '../src/main/db/database'
import { ExtractService, NeedPasswordError } from '../src/main/services/extractService'
import { getBundled7zaPath } from '../src/main/utils/toolPaths'
import type { AppSettings } from '../src/shared/types'

const tempDirs: string[] = []

function makeSettings(dir: string, commonPasswords: string[] = []): AppSettings {
  return {
    libraryDir: path.join(dir, 'games'),
    sevenZipPath: '',
    leProcPath: '',
    deleteArchiveAfterExtract: false,
    commonPasswords,
    nsfwBlur: true,
    maxAutoBackups: 10
  }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('ExtractService', () => {
  it('extracts encrypted 7z with right password, throws NeedPasswordError on wrong, and matches dictionary', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galstar-extract-test-'))
    tempDirs.push(dir)

    const srcDir = path.join(dir, 'src')
    fs.mkdirSync(srcDir, { recursive: true })
    fs.writeFileSync(path.join(srcDir, 'hello.txt'), 'galstar secret data')

    const archivePath = path.join(dir, 'encrypted.7z')
    const bin7za = getBundled7zaPath()
    const pack = spawnSync(bin7za, ['a', '-pSECRET', '-mhe=on', archivePath, path.join(srcDir, 'hello.txt')], {
      stdio: 'pipe'
    })
    expect(pack.status).toBe(0)

    const db = await GalStarDatabase.open({ dbPath: path.join(dir, 'test.db') })
    const service = new ExtractService(db, () => makeSettings(dir))

    // Wrong password -> NeedPasswordError
    await expect(
      service.extractArchive({
        archivePath,
        destDir: path.join(dir, 'out-wrong'),
        password: 'BAD_PASSWORD'
      })
    ).rejects.toBeInstanceOf(NeedPasswordError)

    // Correct password -> succeeds
    const okOut = path.join(dir, 'out-ok')
    const okRes = await service.extractArchive({
      archivePath,
      destDir: okOut,
      password: 'SECRET'
    })
    expect(okRes.usedPassword).toBe('SECRET')
    expect(fs.readFileSync(path.join(okOut, 'hello.txt'), 'utf8')).toBe('galstar secret data')

    // Common password dictionary -> auto matches
    const dictOut = path.join(dir, 'out-dict')
    const dictRes = await service.extractArchive({
      archivePath,
      destDir: dictOut,
      commonPasswords: ['foo', 'SECRET', 'bar']
    })
    expect(dictRes.usedPassword).toBe('SECRET')
    expect(fs.readFileSync(path.join(dictOut, 'hello.txt'), 'utf8')).toBe('galstar secret data')

    // extractAndImportArchive creates game and detects exe
    const exeSrc = path.join(dir, 'MyVisualNovel.exe')
    fs.writeFileSync(exeSrc, Buffer.alloc(1024 * 64))
    const gameArchive = path.join(dir, 'MyVisualNovel.7z')
    const packGame = spawnSync(bin7za, ['a', '-pPASS', gameArchive, exeSrc], { stdio: 'pipe' })
    expect(packGame.status).toBe(0)

    const imported = await service.extractAndImportArchive({
      archivePath: gameArchive,
      password: 'PASS'
    })
    expect(imported.title).toBe('MyVisualNovel')
    expect(imported.exePath).toContain('MyVisualNovel.exe')

    db.close()
  })
})
