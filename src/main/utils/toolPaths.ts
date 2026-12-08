import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sevenBin from '7zip-bin'

export function getBundled7zaPath(): string {
  return sevenBin.path7za.replace('app.asar', 'app.asar.unpacked')
}

export function resolveSevenZipBinary(configured?: string): { binPath: string; supportsRar: boolean } {
  if (configured && configured.trim() && fs.existsSync(configured.trim())) {
    const p = configured.trim()
    const base = path.basename(p).toLowerCase()
    return {
      binPath: p,
      supportsRar: base === '7z.exe' || base === '7z'
    }
  }

  const systemCandidates = [
    'C:\\Program Files\\7-Zip\\7z.exe',
    'C:\\Program Files (x86)\\7-Zip\\7z.exe'
  ]

  for (const candidate of systemCandidates) {
    if (fs.existsSync(candidate)) {
      return { binPath: candidate, supportsRar: true }
    }
  }

  return { binPath: getBundled7zaPath(), supportsRar: false }
}

export function detectLeProcPath(configured?: string): string {
  if (configured && configured.trim() && fs.existsSync(configured.trim())) {
    return configured.trim()
  }

  const home = os.homedir()
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
  const candidates = [
    'C:\\Program Files\\Locale Emulator\\LEProc.exe',
    'C:\\Program Files (x86)\\Locale Emulator\\LEProc.exe',
    'C:\\Tools\\Locale Emulator\\LEProc.exe',
    'C:\\Locale Emulator\\LEProc.exe',
    'D:\\Locale Emulator\\LEProc.exe',
    'D:\\Tools\\Locale Emulator\\LEProc.exe',
    path.join(localAppData, 'Locale Emulator', 'LEProc.exe'),
    path.join(home, 'Desktop', 'Locale Emulator', 'LEProc.exe')
  ]

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }

  return ''
}
