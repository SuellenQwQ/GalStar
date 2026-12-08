import fs from 'node:fs'
import path from 'node:path'
import type {
  EngineCategory,
  Game,
  ScanConfidence,
  ScannedGameCandidate
} from '../../shared/types'
import { detectExecutables } from './exeDetect'

const SKIP_DIRS = new Set([
  '.git',
  '.svn',
  '.vscode',
  'node_modules',
  '__macosx',
  '$recycle.bin',
  'system volume information',
  'windows',
  'programdata',
  'appdata',
  'perflogs',
  'recovery'
])

export const GENERIC_SUBDIRS = new Set([
  'game',
  'games',
  'bin',
  'binaries',
  'release',
  'win32',
  'win64',
  'x64',
  'x86',
  'chs',
  'cht',
  'cn',
  'jp',
  'en',
  'data',
  'app'
])

const VN_SUBDIR_HINTS = new Set([
  'voice',
  'voices',
  'koebu',
  'cg',
  'bgm',
  'se',
  'movie',
  'movies',
  'savedata',
  'save',
  'saves',
  'script',
  'scripts',
  'scenario',
  'plugin'
])

const VN_TITLE_HINT_RE =
  /(?:汉化|漢化|中文|简中|繁中|硬盘版|免安装|全cg|步兵|无修|無修|生肉|熟肉|机翻|galgame|视觉小说|視覺小說|【[^】]{2,}】)/i

interface DirInventory {
  topFiles: string[]
  topFilesLower: Set<string>
  topDirs: string[]
  topDirsLower: Set<string>
  /** Relative lowercase file paths up to 2 levels deep inside the game dir */
  shallowFilesLower: string[]
  /** Extensions seen across top & depth-1 files (e.g. '.xp3') */
  extensions: Set<string>
}

function collectInventory(dirPath: string): DirInventory {
  const topFiles: string[] = []
  const topFilesLower = new Set<string>()
  const topDirs: string[] = []
  const topDirsLower = new Set<string>()
  const shallowFilesLower: string[] = []
  const extensions = new Set<string>()

  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true })
  } catch {
    return { topFiles, topFilesLower, topDirs, topDirsLower, shallowFilesLower, extensions }
  }

  for (const e of entries) {
    const lower = e.name.toLowerCase()
    if (e.isFile()) {
      topFiles.push(e.name)
      topFilesLower.add(lower)
      shallowFilesLower.push(lower)
      const ext = path.extname(lower)
      if (ext) extensions.add(ext)
    } else if (e.isDirectory()) {
      topDirs.push(e.name)
      topDirsLower.add(lower)
      if (SKIP_DIRS.has(lower) || lower.startsWith('.')) continue

      let subEntries: fs.Dirent[]
      try {
        subEntries = fs.readdirSync(path.join(dirPath, e.name), { withFileTypes: true })
      } catch {
        continue
      }
      for (const se of subEntries) {
        const sLower = se.name.toLowerCase()
        if (se.isFile()) {
          shallowFilesLower.push(`${lower}/${sLower}`)
          const ext = path.extname(sLower)
          if (ext) extensions.add(ext)
        } else if (se.isDirectory()) {
          shallowFilesLower.push(`${lower}/${sLower}/`)
        }
      }
    }
  }

  return { topFiles, topFilesLower, topDirs, topDirsLower, shallowFilesLower, extensions }
}

export interface EngineFingerprint {
  engine: string | null
  category: EngineCategory
  confidence: ScanConfidence
  reasons: string[]
}

export function detectEngineFingerprint(dirPath: string, titleHint?: string): EngineFingerprint {
  const inv = collectInventory(dirPath)
  const reasons: string[] = []
  const hasExt = (ext: string) => inv.extensions.has(ext)
  const hasFile = (name: string) => inv.topFilesLower.has(name.toLowerCase())
  const hasShallow = (predicate: (p: string) => boolean) => inv.shallowFilesLower.some(predicate)

  // ==================== Dedicated Galgame / VN Engines ====================

  // 1. Kirikiri / KiriKiri2 / Z
  if (
    hasExt('.xp3') ||
    hasFile('krmovie.dll') ||
    hasShallow((p) => p.endsWith('.tpm') && p.startsWith('plugin/'))
  ) {
    if (hasExt('.xp3')) reasons.push('命中 Kirikiri 封包 (*.xp3)')
    if (hasFile('krmovie.dll')) reasons.push('命中 krmovie.dll')
    if (hasShallow((p) => p.endsWith('.tpm'))) reasons.push('命中 Kirikiri 插件 (*.tpm)')
    return {
      engine: 'Kirikiri (吉里吉里)',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }

  // 2. SiglusEngine / RealLive (Key etc.)
  if (
    hasFile('gameexe.dat') ||
    hasFile('scene.pck') ||
    hasFile('seen.txt') ||
    hasFile('siglusengine.exe') ||
    hasExt('.g00') ||
    hasExt('.omv')
  ) {
    if (hasFile('siglusengine.exe')) reasons.push('命中 SiglusEngine.exe')
    if (hasFile('gameexe.dat')) reasons.push('命中 Gameexe.dat')
    if (hasFile('scene.pck')) reasons.push('命中 Scene.pck')
    if (hasFile('seen.txt')) reasons.push('命中 RealLive Seen.txt')
    if (hasExt('.g00') || hasExt('.omv')) reasons.push('命中 Siglus/RealLive 媒体资源 (*.g00/*.omv)')
    return {
      engine: 'SiglusEngine / RealLive',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }

  // 3. Artemis Engine
  if (hasExt('.pfs') || hasShallow((p) => /\.pfs\.\d{3}$/.test(p))) {
    reasons.push('命中 Artemis Engine 封包 (*.pfs)')
    return {
      engine: 'Artemis Engine',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }

  // 4. BGI / Ethornell
  if (
    hasFile('bgi.exe') ||
    hasFile('bgi.gdb') ||
    (hasFile('data01000.arc') && hasFile('sysgrp.arc'))
  ) {
    reasons.push(hasFile('bgi.exe') ? '命中 BGI.exe' : '命中 BGI / Ethornell 归档结构')
    return {
      engine: 'BGI / Ethornell',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }

  // 5. AdvHD / WillPlus
  if (
    hasFile('advhd.exe') ||
    hasFile('rio.arc') ||
    (hasFile('chip.arc') && hasFile('chip2.arc'))
  ) {
    reasons.push(hasFile('advhd.exe') ? '命中 AdvHD.exe' : '命中 WillPlus / AdvHD 封包 (Rio.arc)')
    return {
      engine: 'AdvHD / WillPlus',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }

  // 6. Ren'Py
  if (
    (inv.topDirsLower.has('renpy') && inv.topDirsLower.has('game')) ||
    hasShallow((p) => p.startsWith('game/') && (p.endsWith('.rpa') || p.endsWith('.rpyc')))
  ) {
    reasons.push("命中 Ren'Py 引擎目录与 *.rpa/*.rpyc 脚本包")
    return {
      engine: "Ren'Py",
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }

  // 7. YU-RIS
  if (hasExt('.ypf')) {
    reasons.push('命中 YU-RIS 封包 (*.ypf)')
    return {
      engine: 'YU-RIS',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }

  // 8. QLIE
  if (
    hasShallow((p) => p.startsWith('gamedata/') && p.endsWith('.pack')) ||
    (hasExt('.pack') && (hasFile('bkey.dat') || inv.topDirsLower.has('gamedata')))
  ) {
    reasons.push('命中 QLIE 引擎封包 (GameData/*.pack)')
    return {
      engine: 'QLIE',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }

  // 9. CatSystem2
  if (
    hasFile('cs2.exe') ||
    (hasExt('.int') && (hasFile('scene.int') || hasFile('config.int') || hasFile('image.int')))
  ) {
    reasons.push('命中 CatSystem2 封包 (*.int)')
    return {
      engine: 'CatSystem2',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }

  // 10. NScripter / ONScripter
  if (
    hasFile('nscript.dat') ||
    hasFile('arc.nsa') ||
    hasFile('arc.sar') ||
    hasFile('ons.cfg')
  ) {
    reasons.push('命中 NScripter / ONScripter 脚本包 (nscript.dat / arc.nsa)')
    return {
      engine: 'NScripter / ONScripter',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }

  // 11. Softpal / Pal
  if (hasFile('pal.dll') || hasShallow((p) => p === 'dll/pal.dll') || (hasFile('script.src') && hasExt('.pac'))) {
    reasons.push('命中 Softpal 引擎特征 (pal.dll / SCRIPT.SRC)')
    return {
      engine: 'Softpal',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }

  // 12. Majiro
  if (
    hasShallow((p) => /majiro.*\.dll$/.test(p)) ||
    (hasFile('scenario.arc') && hasFile('stream.arc'))
  ) {
    reasons.push('命中 Majiro 引擎封包')
    return {
      engine: 'Majiro',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }

  // 13. LiveMaker / TyranoScript / ExHIBIT / NeXAS
  if (hasExt('.lsb') && hasExt('.gal')) {
    reasons.push('命中 LiveMaker 引擎脚本 (*.lsb / *.gal)')
    return {
      engine: 'LiveMaker',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }
  if (inv.topDirsLower.has('tyrano') || hasShallow((p) => p.endsWith('.ks') && p.includes('scenario'))) {
    reasons.push('命中 TyranoScript 视觉小说引擎')
    return {
      engine: 'TyranoScript',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }
  if (hasFile('resident.rld') || hasFile('def.rld')) {
    reasons.push('命中 ExHIBIT 引擎脚本 (*.rld)')
    return {
      engine: 'ExHIBIT',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }
  if (hasFile('config.pac') && hasFile('script.pac') && hasFile('grp.pac')) {
    reasons.push('命中 NeXAS 引擎封包 (Script.pac / Grp.pac)')
    return {
      engine: 'NeXAS',
      category: 'galgame',
      confidence: 'high',
      reasons
    }
  }

  // ==================== Generic Cross-Genre Engines ====================

  const titleText = `${titleHint ?? ''} ${path.basename(dirPath)}`
  const hasVnTitleCue = VN_TITLE_HINT_RE.test(titleText)

  // Unity
  const hasUnityData = hasFile('unitycrashhandler64.exe') ||
    hasFile('unityplayer.dll') ||
    inv.topDirs.some((d) => d.toLowerCase().endsWith('_data') &&
      hasShallow((p) => p.startsWith(`${d.toLowerCase()}/managed/`) || p === `${d.toLowerCase()}/globalgamemanagers`))

  if (hasUnityData) {
    reasons.push('检测到 Unity 引擎 (UnityPlayer.dll / *_Data)')
    if (hasVnTitleCue) {
      reasons.push('目录名含 Galgame/汉化特征，建议人工确认')
    }
    return {
      engine: 'Unity (通用引擎)',
      category: 'generic',
      confidence: hasVnTitleCue ? 'medium' : 'low',
      reasons
    }
  }

  // Unreal Engine
  if (
    hasShallow((p) => p === 'engine/binaries/') ||
    hasExt('.uproject') ||
    (inv.topDirsLower.has('engine') && hasShallow((p) => p.includes('/content/paks/')))
  ) {
    reasons.push('检测到 Unreal 虚幻引擎目录结构')
    return {
      engine: 'Unreal (通用引擎)',
      category: 'generic',
      confidence: 'low',
      reasons
    }
  }

  // RPG Maker
  if (
    hasShallow((p) => /^rgss\d+[a-z]*\.dll$/.test(p)) ||
    hasExt('.rgss3a') ||
    hasExt('.rgss2a') ||
    hasExt('.rgssad') ||
    hasShallow((p) => p.endsWith('rpg_core.js') || p.endsWith('rmmz_core.js'))
  ) {
    reasons.push('检测到 RPG Maker 引擎特征')
    return {
      engine: 'RPG Maker (通用引擎)',
      category: 'generic',
      confidence: 'low',
      reasons
    }
  }

  // Godot
  if (hasShallow((p) => p.includes('godotsharp') || p === 'godot.pck')) {
    reasons.push('检测到 Godot 引擎特征')
    return {
      engine: 'Godot (通用引擎)',
      category: 'generic',
      confidence: 'low',
      reasons
    }
  }

  // ==================== Heuristic Fallback ====================

  const matchedVnDirs = inv.topDirs.filter((d) => VN_SUBDIR_HINTS.has(d.toLowerCase()))
  if (hasVnTitleCue || matchedVnDirs.length >= 2) {
    if (hasVnTitleCue) reasons.push('目录名命中常见 Galgame / 汉化命名特征')
    if (matchedVnDirs.length >= 2) {
      reasons.push(`目录包含常见 AVG 资源结构 (${matchedVnDirs.slice(0, 4).join(', ')})`)
    }
    return {
      engine: '疑似 AVG / 未知引擎',
      category: 'galgame',
      confidence: 'medium',
      reasons
    }
  }

  reasons.push('未命中已知 Galgame 专用引擎指纹，请人工确认')
  return {
    engine: null,
    category: 'unknown',
    confidence: 'low',
    reasons
  }
}

function hasDirectGameExe(dirPath: string): boolean {
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true })
  } catch {
    return false
  }
  const topExes = entries.filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.exe'))
  if (topExes.length === 0) return false
  // Verify at least one top-level exe is not an excluded uninstaller/setup/redist
  const candidates = detectExecutables(dirPath)
  return candidates.some((c) => path.dirname(c.path) === path.resolve(dirPath))
}

function deriveGameTitle(gameDir: string, rootDir: string): string {
  const base = path.basename(gameDir)
  if (!GENERIC_SUBDIRS.has(base.toLowerCase())) {
    return base
  }
  const parent = path.dirname(gameDir)
  if (path.resolve(parent) !== path.resolve(rootDir)) {
    const parentBase = path.basename(parent)
    if (parentBase && !/^[a-z]:\\?$/i.test(parentBase)) {
      return parentBase
    }
  }
  return base
}

export function scanLocalRootDirectory(
  rootDir: string,
  existingGames: Game[] = [],
  maxDepth = 3
): ScannedGameCandidate[] {
  const resolvedRoot = path.resolve(rootDir)
  if (!fs.existsSync(resolvedRoot) || !fs.statSync(resolvedRoot).isDirectory()) {
    throw new Error(`扫描目录不存在或不是有效文件夹: ${rootDir}`)
  }

  const existingDirs = new Set(
    existingGames
      .map((g) => (g.installDir ? path.resolve(g.installDir).toLowerCase() : null))
      .filter((p): p is string => Boolean(p))
  )
  const existingExes = new Set(
    existingGames
      .map((g) => (g.exePath ? path.resolve(g.exePath).toLowerCase() : null))
      .filter((p): p is string => Boolean(p))
  )

  const candidates: ScannedGameCandidate[] = []
  const visitedDirs = new Set<string>()

  const inspectDir = (currentDir: string, depth: number): void => {
    const resolved = path.resolve(currentDir)
    const lowerKey = resolved.toLowerCase()
    if (visitedDirs.has(lowerKey)) return
    visitedDirs.add(lowerKey)

    if (depth > 0) {
      const title = deriveGameTitle(resolved, resolvedRoot)
      const directExe = hasDirectGameExe(resolved)

      // Only treat a directory as a game root when it directly contains a valid game .exe.
      // Category/developer wrapper folders (e.g. "柚子社/" or "Key/") have no top-level .exe
      // and will be recursed into so each game inside is discovered separately.
      if (directExe) {
        const fp = detectEngineFingerprint(resolved, title)
        const exes = detectExecutables(resolved, title)
        const bestExe = exes[0]?.path ?? null
        const alreadyImported =
          existingDirs.has(lowerKey) ||
          (bestExe !== null && existingExes.has(path.resolve(bestExe).toLowerCase()))

        const reasons = [...fp.reasons]
        if (bestExe) {
          reasons.push(`主程序: ${path.basename(bestExe)}`)
        }

        const recommended =
          !alreadyImported &&
          fp.category === 'galgame' &&
          (fp.confidence === 'high' || fp.confidence === 'medium')

        candidates.push({
          id: lowerKey,
          title,
          installDir: resolved,
          relativeDir: path.relative(resolvedRoot, resolved) || path.basename(resolved),
          exePath: bestExe,
          exeName: bestExe ? path.basename(bestExe) : null,
          engine: fp.engine,
          category: fp.category,
          confidence: fp.confidence,
          reasons,
          alreadyImported,
          recommended
        })
        // Do not recurse inside a detected game root
        return
      }
    }

    if (depth >= maxDepth) return

    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(resolved, { withFileTypes: true })
    } catch {
      return
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const lower = entry.name.toLowerCase()
      if (lower.startsWith('.') || SKIP_DIRS.has(lower)) continue
      inspectDir(path.join(resolved, entry.name), depth + 1)
    }
  }

  inspectDir(resolvedRoot, 0)

  // Sort: recommended (high -> medium) first, then unimported generic/unknown, then already imported
  const rank = (c: ScannedGameCandidate): number => {
    if (c.alreadyImported) return 100
    if (c.category === 'galgame' && c.confidence === 'high') return 1
    if (c.category === 'galgame' && c.confidence === 'medium') return 2
    if (c.category === 'generic' && c.confidence === 'medium') return 3
    if (c.category === 'unknown') return 4
    return 5
  }

  return candidates.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title, 'zh-CN'))
}
