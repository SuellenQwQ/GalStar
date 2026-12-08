import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { detectEngineFingerprint, scanLocalRootDirectory } from '../src/main/utils/galScanner'
import type { Game } from '../src/shared/types'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galstar-scan-test-'))
  tempDirs.push(dir)
  return dir
}

function touch(filePath: string, size = 1024): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, Buffer.alloc(size))
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('galScanner offline engine fingerprinting', () => {
  it('identifies dedicated Galgame engines with high confidence', () => {
    const root = makeTempDir()

    const krkr = path.join(root, '千恋万花')
    touch(path.join(krkr, '千恋万花.exe'), 4096)
    touch(path.join(krkr, 'data.xp3'), 8192)
    expect(detectEngineFingerprint(krkr)).toMatchObject({
      engine: 'Kirikiri (吉里吉里)',
      category: 'galgame',
      confidence: 'high'
    })

    const siglus = path.join(root, 'SummerPockets')
    touch(path.join(siglus, 'SiglusEngine.exe'), 4096)
    touch(path.join(siglus, 'Gameexe.dat'), 2048)
    expect(detectEngineFingerprint(siglus)).toMatchObject({
      engine: 'SiglusEngine / RealLive',
      category: 'galgame',
      confidence: 'high'
    })

    const artemis = path.join(root, 'ArtemisGame')
    touch(path.join(artemis, 'start.exe'), 4096)
    touch(path.join(artemis, 'root.pfs'), 4096)
    expect(detectEngineFingerprint(artemis)).toMatchObject({
      engine: 'Artemis Engine',
      category: 'galgame',
      confidence: 'high'
    })

    const renpy = path.join(root, 'DDLC')
    touch(path.join(renpy, 'DDLC.exe'), 4096)
    touch(path.join(renpy, 'renpy', 'init.py'), 100)
    touch(path.join(renpy, 'game', 'scripts.rpa'), 4096)
    expect(detectEngineFingerprint(renpy)).toMatchObject({
      engine: "Ren'Py",
      category: 'galgame',
      confidence: 'high'
    })
  })

  it('scans nested root directory, separates generic engines from Galgames, skips subdirs of games, and marks imported', () => {
    const root = makeTempDir()

    // 1. Nested Kirikiri & Siglus games inside category folders (with extra tools subdir that must NOT be scanned separately)
    const krkrDir = path.join(root, '柚子社', '魔女的夜宴')
    touch(path.join(krkrDir, 'SabbatOfTheWitch.exe'), 8192)
    touch(path.join(krkrDir, 'data.xp3'), 8192)
    touch(path.join(krkrDir, 'tools', 'extra.exe'), 1024)

    const krkrDir2 = path.join(root, '柚子社', '千恋万花')
    touch(path.join(krkrDir2, '千恋万花.exe'), 8192)
    touch(path.join(krkrDir2, 'data.xp3'), 8192)

    // 2. Generic subfolder wrapper (Game/) whose parent name should become title
    const bgiWrapper = path.join(root, '素晴日', 'Game')
    touch(path.join(bgiWrapper, 'BGI.exe'), 4096)
    touch(path.join(bgiWrapper, 'sysgrp.arc'), 4096)

    // 3. Regular Unity action game (should NOT be recommended)
    const unityDir = path.join(root, 'HollowAction3D')
    touch(path.join(unityDir, 'HollowAction3D.exe'), 8192)
    touch(path.join(unityDir, 'UnityPlayer.dll'), 8192)
    touch(path.join(unityDir, 'HollowAction3D_Data', 'globalgamemanagers'), 1024)

    // 4. RPG Maker game (should NOT be recommended)
    const rpgDir = path.join(root, 'DungeonQuest')
    touch(path.join(rpgDir, 'Game.exe'), 4096)
    touch(path.join(rpgDir, 'RGSS301.dll'), 4096)
    touch(path.join(rpgDir, 'Game.rgss3a'), 4096)

    // 5. Already imported game
    const importedDir = path.join(root, '已入库作品')
    touch(path.join(importedDir, 'AdvHD.exe'), 4096)
    touch(path.join(importedDir, 'Rio.arc'), 4096)

    const existingGames: Game[] = [
      {
        id: 'g1',
        title: '已入库作品',
        originalTitle: null,
        vndbId: null,
        bangumiId: null,
        developer: null,
        releaseDate: null,
        description: null,
        tags: [],
        coverPath: null,
        backdropPath: null,
        nsfw: false,
        status: 'playing',
        installDir: importedDir,
        exePath: path.join(importedDir, 'AdvHD.exe'),
        launchArgs: null,
        useLocaleEmulator: false,
        leProfile: null,
        saveDir: null,
        autoBackupSave: false,
        playtimeSec: 0,
        lastPlayedAt: null,
        rating: null,
        createdAt: new Date().toISOString()
      }
    ]

    const results = scanLocalRootDirectory(root, existingGames)
    expect(results).toHaveLength(6)

    const byTitle = new Map(results.map((r) => [r.title, r]))

    expect(byTitle.get('魔女的夜宴')).toMatchObject({
      category: 'galgame',
      confidence: 'high',
      recommended: true,
      alreadyImported: false
    })
    expect(byTitle.get('千恋万花')).toMatchObject({
      category: 'galgame',
      confidence: 'high',
      recommended: true,
      alreadyImported: false
    })

    // Generic inner "Game" folder falls back to parent title "素晴日"
    expect(byTitle.get('素晴日')).toMatchObject({
      engine: 'BGI / Ethornell',
      category: 'galgame',
      confidence: 'high',
      recommended: true
    })

    expect(byTitle.get('HollowAction3D')).toMatchObject({
      engine: 'Unity (通用引擎)',
      category: 'generic',
      confidence: 'low',
      recommended: false
    })

    expect(byTitle.get('DungeonQuest')).toMatchObject({
      engine: 'RPG Maker (通用引擎)',
      category: 'generic',
      confidence: 'low',
      recommended: false
    })

    expect(byTitle.get('已入库作品')).toMatchObject({
      engine: 'AdvHD / WillPlus',
      alreadyImported: true,
      recommended: false
    })
  })
})
