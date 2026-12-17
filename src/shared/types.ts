export type GameStatus = 'want' | 'playing' | 'completed' | 'on_hold'

export interface Game {
  id: string
  title: string
  originalTitle: string | null
  vndbId: string | null
  bangumiId: string | null
  developer: string | null
  releaseDate: string | null
  description: string | null
  tags: string[]
  coverPath: string | null
  backdropPath: string | null
  nsfw: boolean
  status: GameStatus
  installDir: string | null
  exePath: string | null
  launchArgs: string | null
  useLocaleEmulator: boolean
  leProfile: string | null
  saveDir: string | null
  autoBackupSave: boolean
  playtimeSec: number
  lastPlayedAt: string | null
  rating: number | null
  createdAt: string
}

export interface CreateGameInput {
  title: string
  originalTitle?: string | null
  vndbId?: string | null
  bangumiId?: string | null
  developer?: string | null
  releaseDate?: string | null
  description?: string | null
  tags?: string[]
  coverPath?: string | null
  backdropPath?: string | null
  nsfw?: boolean
  status?: GameStatus
  installDir?: string | null
  exePath?: string | null
  launchArgs?: string | null
  useLocaleEmulator?: boolean
  leProfile?: string | null
  saveDir?: string | null
  autoBackupSave?: boolean
  rating?: number | null
}

export type UpdateGameInput = Partial<CreateGameInput> & {
  playtimeSec?: number
  lastPlayedAt?: string | null
}

export interface PlaySession {
  id: string
  gameId: string
  startedAt: string
  endedAt: string | null
  durationSec: number
}

export interface SaveBackup {
  id: string
  gameId: string
  label: string
  isAuto: boolean
  archivePath: string
  sourceSaveDir: string
  sizeBytes: number
  contentHash?: string | null
  createdAt: string
}

export interface SaveBackupWithGame extends SaveBackup {
  gameTitle: string
  gameCoverPath: string | null
}

export interface SaveDirCandidate {
  path: string
  reason: string
  fileCount: number
  score?: number
  modifiedRecently?: boolean
}

export interface AutoDetectSaveResult {
  gameId: string
  detected: boolean
  saveDir: string | null
  reason: string | null
  candidates: SaveDirCandidate[]
}

export interface BatchSaveScanResult {
  scanned: number
  matched: number
  enabledAutoBackup: number
}

export interface BatchBackupResult {
  total: number
  backedUp: number
  skippedUnchanged: number
  failed: number
}

export type ThemeMode = 'dark' | 'light' | 'system'

export interface AppSettings {
  theme?: ThemeMode
  libraryDir: string
  saveBackupsDir?: string
  sevenZipPath: string
  leProcPath: string
  deleteArchiveAfterExtract: boolean
  commonPasswords: string[]
  nsfwBlur: boolean
  defaultAutoBackupSave?: boolean
  autoScanSaveOnImport?: boolean
  backupBeforeLaunch?: boolean
  skipUnchangedSaveBackup?: boolean
  maxAutoBackups: number
}

export interface MetadataCandidate {
  provider: 'bangumi' | 'vndb'
  externalId: string
  title: string
  originalTitle: string | null
  developer: string | null
  releaseDate: string | null
  description: string | null
  coverUrl: string | null
  nsfw: boolean
  tags: string[]
  rating: number | null
  altTitles?: string[]
  backdropUrl?: string | null
}

export interface AutoMatchResult {
  gameId: string
  matched: boolean
  score: number
  candidate: MetadataCandidate | null
  game: Game | null
  message: string
}

export interface AutoMatchBatchResult {
  total: number
  matched: number
}

export interface AutoMatchDoneEvent {
  gameId: string
  matched: boolean
  title: string
  message: string
}

export interface ExeCandidate {
  path: string
  relativePath: string
  sizeBytes: number
  score: number
}

export type EngineCategory = 'galgame' | 'generic' | 'unknown'
export type ScanConfidence = 'high' | 'medium' | 'low'

export interface ScannedGameCandidate {
  id: string
  title: string
  installDir: string
  relativeDir: string
  exePath: string | null
  exeName: string | null
  engine: string | null
  category: EngineCategory
  confidence: ScanConfidence
  reasons: string[]
  alreadyImported: boolean
  recommended: boolean
}

export interface ScanRootResult {
  rootDir: string
  candidates: ScannedGameCandidate[]
}

export interface BatchImportItem {
  title: string
  installDir: string
  exePath: string | null
}

export interface BatchImportResult {
  imported: Game[]
  skipped: number
}

export type ImportArchiveResult =
  | {
      status: 'imported'
      game: Game
    }
  | {
      status: 'need_password'
      filePath: string
      title: string
      message: string
    }
  | {
      status: 'cancelled'
    }

export interface RunningGameState {
  gameId: string
  startedAt: string
  elapsedSec: number
  preLaunchBackedUp?: boolean
}

export interface GameStoppedEvent {
  gameId: string
  durationSec: number
  totalPlaytimeSec: number
  autoBackedUp: boolean
  backupSkippedUnchanged?: boolean
  saveAutoDetected?: string | null
}

export interface GalStarApi {
  // Games
  listGames: () => Promise<Game[]>
  getGame: (id: string) => Promise<Game | null>
  createGame: (input: CreateGameInput) => Promise<Game>
  updateGame: (id: string, input: UpdateGameInput) => Promise<Game>
  deleteGame: (id: string) => Promise<void>
  importLocalGameDir: (dirPath?: string) => Promise<Game | null>
  scanLocalRootDir: (rootDir?: string) => Promise<ScanRootResult | null>
  batchImportGames: (items: BatchImportItem[], autoMatchMetadata?: boolean) => Promise<BatchImportResult>
  importLocalArchive: (
    filePath?: string,
    title?: string,
    password?: string
  ) => Promise<ImportArchiveResult>
  detectExes: (dirPath: string, titleHint?: string) => Promise<ExeCandidate[]>

  // Launcher & Sessions
  launchGame: (gameId: string) => Promise<RunningGameState>
  getRunningGames: () => Promise<RunningGameState[]>
  listPlaySessions: (gameId: string) => Promise<PlaySession[]>
  openGameFolder: (gameId: string) => Promise<void>

  // Metadata
  searchMetadata: (query: string, provider?: 'all' | 'bangumi' | 'vndb') => Promise<MetadataCandidate[]>
  applyMetadata: (gameId: string, candidate: MetadataCandidate) => Promise<Game>
  fetchMetadataByIds: (vndbId?: string | null, bangumiId?: string | null) => Promise<MetadataCandidate | null>
  autoMatchGame: (gameId: string) => Promise<AutoMatchResult>
  autoMatchMissing: () => Promise<AutoMatchBatchResult>

  // Saves
  scanSaveCandidates: (gameId: string) => Promise<SaveDirCandidate[]>
  autoDetectSaveDir: (gameId: string) => Promise<AutoDetectSaveResult>
  autoScanAllSaveDirs: () => Promise<BatchSaveScanResult>
  listSaveBackups: (gameId: string) => Promise<SaveBackup[]>
  listAllSaveBackups: () => Promise<SaveBackupWithGame[]>
  createSaveBackup: (gameId: string, label?: string) => Promise<SaveBackup>
  backupAllProtectedGames: () => Promise<BatchBackupResult>
  restoreSaveBackup: (backupId: string) => Promise<void>
  deleteSaveBackup: (backupId: string) => Promise<void>
  exportSaveBackup: (backupId: string) => Promise<string | null>
  openBackupsFolder: (gameId?: string) => Promise<void>

  // Settings & System
  getSettings: () => Promise<AppSettings>
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>
  setWindowTheme: (theme: ThemeMode) => Promise<void>
  pickDirectory: (title?: string) => Promise<string | null>
  pickFile: (title?: string, filters?: Array<{ name: string; extensions: string[] }>) => Promise<string | null>
  openExternal: (url: string) => Promise<void>
  openPath: (targetPath: string) => Promise<void>

  // Events
  onGameStarted: (cb: (state: RunningGameState) => void) => () => void
  onGameStopped: (cb: (event: GameStoppedEvent) => void) => () => void
  onGamesUpdated: (cb: () => void) => () => void
  onAutoMatchDone: (cb: (event: AutoMatchDoneEvent) => void) => () => void
}
