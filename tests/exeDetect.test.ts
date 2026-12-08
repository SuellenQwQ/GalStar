import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { detectExecutables } from '../src/main/utils/exeDetect'

const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('detectExecutables', () => {
  it('excludes unins000.exe/setup/vcredist/config and picks main game exe', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galstar-exe-test-'))
    tempDirs.push(dir)

    const gameDir = path.join(dir, 'SabbatOfTheWitch')
    fs.mkdirSync(path.join(gameDir, 'tools'), { recursive: true })

    fs.writeFileSync(path.join(gameDir, 'unins000.exe'), Buffer.alloc(1024 * 500))
    fs.writeFileSync(path.join(gameDir, 'config.exe'), Buffer.alloc(1024 * 200))
    fs.writeFileSync(path.join(gameDir, 'tools', 'dxsetup.exe'), Buffer.alloc(1024 * 300))
    fs.writeFileSync(path.join(gameDir, 'tools', 'vcredist_x64.exe'), Buffer.alloc(1024 * 1024))
    fs.writeFileSync(path.join(gameDir, 'SabbatOfTheWitch.exe'), Buffer.alloc(1024 * 2048))
    fs.writeFileSync(path.join(gameDir, 'tools', 'helper.exe'), Buffer.alloc(1024 * 100))

    const candidates = detectExecutables(gameDir, 'SabbatOfTheWitch')
    const names = candidates.map((c) => path.basename(c.path))

    expect(names).not.toContain('unins000.exe')
    expect(names).not.toContain('config.exe')
    expect(names).not.toContain('dxsetup.exe')
    expect(names).not.toContain('vcredist_x64.exe')
    expect(names[0]).toBe('SabbatOfTheWitch.exe')
  })
})
