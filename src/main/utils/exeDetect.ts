import fs from 'node:fs'
import path from 'node:path'
import type { ExeCandidate } from '../../shared/types'

const EXCLUDE_PATTERNS: RegExp[] = [
  /^unins/i,
  /^uninstall/i,
  /^setup/i,
  /^dxsetup/i,
  /^dxwebsetup/i,
  /^vcredist/i,
  /^vc_redist/i,
  /^dotnet/i,
  /^ndp\d/i,
  /crashreport/i,
  /crashpad/i,
  /bugreport/i,
  /^config/i,
  /^ue4prereq/i,
  /^updater/i,
  /^redist/i
]

function isExcludedExe(filename: string): boolean {
  const base = path.basename(filename, '.exe')
  return EXCLUDE_PATTERNS.some((re) => re.test(base))
}

function normalizeToken(str: string): string {
  return str
    .toLowerCase()
    .replace(/[\s\-_.\[\]()【】（）!！?？:：'"]/g, '')
}

export function detectExecutables(dirPath: string, titleHint?: string): ExeCandidate[] {
  if (!dirPath || !fs.existsSync(dirPath)) return []
  const stat = fs.statSync(dirPath)
  if (!stat.isDirectory()) return []

  const dirToken = normalizeToken(path.basename(dirPath))
  const hintToken = titleHint ? normalizeToken(titleHint) : ''
  const results: ExeCandidate[] = []

  const walk = (currentDir: string, depth: number): void => {
    if (depth > 4) return
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true })
    } catch {
      return
    }

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name.startsWith('.') || entry.name.toLowerCase() === '__macosx') continue
        walk(fullPath, depth + 1)
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.exe')) {
        if (isExcludedExe(entry.name)) continue
        let sizeBytes = 0
        try {
          sizeBytes = fs.statSync(fullPath).size
        } catch {
          continue
        }

        let score = (4 - depth) * 30
        const exeToken = normalizeToken(path.basename(entry.name, '.exe'))

        if (hintToken && exeToken) {
          if (exeToken === hintToken) score += 70
          else if (exeToken.includes(hintToken) || hintToken.includes(exeToken)) score += 40
        }

        if (dirToken && exeToken) {
          if (exeToken === dirToken) score += 60
          else if (exeToken.includes(dirToken) || dirToken.includes(exeToken)) score += 35
        }

        if (['game', 'start', 'main', 'play'].includes(exeToken)) {
          score += 25
        }

        score += Math.min(30, Math.floor(sizeBytes / (1024 * 1024)))

        results.push({
          path: fullPath,
          relativePath: path.relative(dirPath, fullPath),
          sizeBytes,
          score
        })
      }
    }
  }

  walk(dirPath, 0)

  return results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return b.sizeBytes - a.sizeBytes
  })
}
