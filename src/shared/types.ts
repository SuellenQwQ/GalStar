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

export type SourceDownloadType = 'direct' | 'magnet' | 'web'

export interface SourceDownloadOption {
  type: SourceDownloadType
  label?: string
  url: string
  headers?: Record<string, string>
  password?: string
  extractCode?: string
  size?: string
}

export interface Source {
  id: string
  name: string
  type: 'url' | 'file' | 'builtin'
  urlOrPath: string
  homepage: string | null
  icon: string | null
  description: string | null
  enabled: boolean
  lastSyncedAt: string | null
  itemCount: number
}

export interface SourceItem {
  id: string
  sourceId: string
  sourceName?: string
  externalId: string
  title: string
  aliases: string[]
  vndbId: string | null
  bangumiId: string | null
  coverUrl: string | null
  sizeText: string | null
  tags: string[]
  description: string | null
  downloads: SourceDownloadOption[]
}

export interface GspSourceItem {
  id: string
  title: string
  aliases?: string[]
  vndbId?: string
  bangumiId?: string
  cover?: string
  size?: string
  tags?: string[]
  description?: string
  downloads: SourceDownloadOption[]
}

export interface GspSourceFeed {
  gsp: 1
  name: string
  homepage?: string
  icon?: string
  description?: string
  items: GspSourceItem[]
}

export type DownloadStatus =
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'extracting'
  | 'need_password'
  | 'extracted'
  | 'failed'
  | 'cancelled'

export type DownloadEngine = 'http' | 'aria2' | 'local' | 'browser'

export interface DownloadTask {
  id: string
  title: string
  sourceId: string | null
  sourceItemId: string | null
  vndbId: string | null
  bangumiId: string | null
  url: string
  engine: DownloadEngine
  headers: Record<string, string>
  destDir: string
  filePath: string | null
  totalBytes: number
  downloadedBytes: number
  speedBytesPerSec: number
  etaSeconds: number | null
  status: DownloadStatus
  extractPassword: string | null
  autoExtract: boolean
  extractDir: string | null
  gameId: string | null
  errorMessage: string | null
  createdAt: string
}

export interface CreateDownloadTaskInput {
  title: string
  url: string
  sourceId?: string | null
  sourceItemId?: string | null
  vndbId?: string | null
  bangumiId?: string | null
  headers?: Record<string, string>
  destDir?: string
  extractPassword?: string | null
  autoExtract?: boolean
  engine?: DownloadEngine
}

export interface DownloadProgressEvent {
  taskId: string
  status: DownloadStatus
  downloadedBytes: number
  totalBytes: number
  speedBytesPerSec: number
  etaSeconds: number | null
  errorMessage?: string | null
  gameId?: string | null
  filePath?: string | null
  extractDir?: string | null
}

export interface SaveBackup {
  id: string
  gameId: string
  label: string
  isAuto: boolean
  archivePath: string
  sourceSaveDir: string
  sizeBytes: number
  createdAt: string
}

export interface SaveDirCandidate {
  path: string
  reason: string
  fileCount: number
}

export type ThemeMode = 'dark' | 'light' | 'system'

export interface BrowserBookmark {
  id: string
  title: string
  url: string
}

export interface BrowserBounds {
  x: number
  y: number
  width: number
  height: number
}

export interface BrowserState {
  url: string
  title: string
  canGoBack: boolean
  canGoForward: boolean
  isLoading: boolean
  visible: boolean
}

export interface BrowserDownloadInterceptedEvent {
  taskId: string
  title: string
  filename: string
  url: string
}

export interface AppSettings {
  theme?: ThemeMode
  downloadDir: string
  libraryDir: string
  sevenZipPath: string
  leProcPath: string
  aria2Enabled: boolean
  aria2RpcUrl: string
  aria2Secret: string
  maxConcurrentDownloads: number
  deleteArchiveAfterExtract: boolean
  commonPasswords: string[]
  nsfwBlur: boolean
  maxAutoBackups: number
  browserBookmarks?: BrowserBookmark[]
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
  /** All known alternative titles (zh / ja / en / aliases), used for matching */
  altTitles?: string[]
  /** A safe (non-sexual, non-violent) screenshot used as backdrop */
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

export interface RunningGameState {
  gameId: string
  startedAt: string
  elapsedSec: number
}

export interface GameStoppedEvent {
  gameId: string
  durationSec: number
  totalPlaytimeSec: number
  autoBackedUp: boolean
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

  // Sources
  listSources: () => Promise<Source[]>
  importSourceFromUrl: (url: string) => Promise<Source>
  importSourceFromFile: (filePath?: string) => Promise<Source | null>
  refreshSource: (sourceId: string) => Promise<Source>
  toggleSource: (sourceId: string, enabled: boolean) => Promise<void>
  deleteSource: (sourceId: string) => Promise<void>
  searchSourceItems: (query: string, sourceId?: string) => Promise<SourceItem[]>

  // Downloads & Extraction
  listDownloads: () => Promise<DownloadTask[]>
  createDownload: (input: CreateDownloadTaskInput) => Promise<DownloadTask>
  importLocalArchive: (filePath?: string, title?: string, password?: string) => Promise<DownloadTask | null>
  pauseDownload: (taskId: string) => Promise<void>
  resumeDownload: (taskId: string) => Promise<void>
  retryDownload: (taskId: string) => Promise<void>
  cancelDownload: (taskId: string) => Promise<void>
  deleteDownload: (taskId: string) => Promise<void>
  submitExtractPassword: (taskId: string, password: string) => Promise<void>

  // Saves
  scanSaveCandidates: (gameId: string) => Promise<SaveDirCandidate[]>
  listSaveBackups: (gameId: string) => Promise<SaveBackup[]>
  createSaveBackup: (gameId: string, label?: string) => Promise<SaveBackup>
  restoreSaveBackup: (backupId: string) => Promise<void>
  deleteSaveBackup: (backupId: string) => Promise<void>

  // Settings & System
  getSettings: () => Promise<AppSettings>
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>
  setWindowTheme: (theme: ThemeMode) => Promise<void>
  pickDirectory: (title?: string) => Promise<string | null>
  pickFile: (title?: string, filters?: Array<{ name: string; extensions: string[] }>) => Promise<string | null>
  openExternal: (url: string) => Promise<void>
  openPath: (targetPath: string) => Promise<void>

  // Relay Browser
  browserNavigate: (url: string) => Promise<void>
  browserBack: () => Promise<void>
  browserForward: () => Promise<void>
  browserReload: () => Promise<void>
  browserStop: () => Promise<void>
  browserSetBounds: (bounds: BrowserBounds) => Promise<void>
  browserSetVisible: (visible: boolean) => Promise<void>
  browserSetPresetPassword: (password: string) => Promise<void>
  browserGetState: () => Promise<BrowserState>

  // Events
  onDownloadProgress: (cb: (event: DownloadProgressEvent) => void) => () => void
  onGameStarted: (cb: (state: RunningGameState) => void) => () => void
  onGameStopped: (cb: (event: GameStoppedEvent) => void) => () => void
  onGamesUpdated: (cb: () => void) => () => void
  onAutoMatchDone: (cb: (event: AutoMatchDoneEvent) => void) => () => void
  onBrowserState: (cb: (state: BrowserState) => void) => () => void
  onBrowserDownloadIntercepted: (cb: (event: BrowserDownloadInterceptedEvent) => void) => () => void
}
