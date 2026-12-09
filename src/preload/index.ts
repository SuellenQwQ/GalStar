import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppSettings,
  AutoMatchDoneEvent,
  BatchImportItem,
  BrowserBounds,
  BrowserDownloadInterceptedEvent,
  BrowserState,
  CreateDownloadTaskInput,
  CreateGameInput,
  DownloadProgressEvent,
  GalStarApi,
  GameStoppedEvent,
  MetadataCandidate,
  RunningGameState,
  ThemeMode,
  UpdateGameInput
} from '../shared/types'

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const api: GalStarApi = {
  // Games
  listGames: () => ipcRenderer.invoke('games:list'),
  getGame: (id: string) => ipcRenderer.invoke('games:get', id),
  createGame: (input: CreateGameInput) => ipcRenderer.invoke('games:create', input),
  updateGame: (id: string, input: UpdateGameInput) => ipcRenderer.invoke('games:update', id, input),
  deleteGame: (id: string) => ipcRenderer.invoke('games:delete', id),
  importLocalGameDir: (dirPath?: string) => ipcRenderer.invoke('games:importDir', dirPath),
  scanLocalRootDir: (rootDir?: string) => ipcRenderer.invoke('games:scanRootDir', rootDir),
  batchImportGames: (items: BatchImportItem[], autoMatchMetadata = true) =>
    ipcRenderer.invoke('games:batchImport', items, autoMatchMetadata),
  detectExes: (dirPath: string, titleHint?: string) =>
    ipcRenderer.invoke('games:detectExes', dirPath, titleHint),

  // Launcher & Sessions
  launchGame: (gameId: string) => ipcRenderer.invoke('launcher:launch', gameId),
  getRunningGames: () => ipcRenderer.invoke('launcher:running'),
  listPlaySessions: (gameId: string) => ipcRenderer.invoke('launcher:sessions', gameId),
  openGameFolder: (gameId: string) => ipcRenderer.invoke('launcher:openFolder', gameId),

  // Metadata
  searchMetadata: (query: string, provider = 'all') =>
    ipcRenderer.invoke('metadata:search', query, provider),
  applyMetadata: (gameId: string, candidate: MetadataCandidate) =>
    ipcRenderer.invoke('metadata:apply', gameId, candidate),
  fetchMetadataByIds: (vndbId?: string | null, bangumiId?: string | null) =>
    ipcRenderer.invoke('metadata:fetchByIds', vndbId, bangumiId),
  autoMatchGame: (gameId: string) => ipcRenderer.invoke('metadata:autoMatch', gameId),
  autoMatchMissing: () => ipcRenderer.invoke('metadata:autoMatchMissing'),

  // Sources
  listSources: () => ipcRenderer.invoke('sources:list'),
  importSourceFromUrl: (url: string) => ipcRenderer.invoke('sources:importUrl', url),
  importSourceFromFile: (filePath?: string) => ipcRenderer.invoke('sources:importFile', filePath),
  refreshSource: (sourceId: string) => ipcRenderer.invoke('sources:refresh', sourceId),
  toggleSource: (sourceId: string, enabled: boolean) =>
    ipcRenderer.invoke('sources:toggle', sourceId, enabled),
  deleteSource: (sourceId: string) => ipcRenderer.invoke('sources:delete', sourceId),
  searchSourceItems: (query: string, sourceId?: string) =>
    ipcRenderer.invoke('sources:searchItems', query, sourceId),

  // Downloads & Extraction
  listDownloads: () => ipcRenderer.invoke('downloads:list'),
  createDownload: (input: CreateDownloadTaskInput) => ipcRenderer.invoke('downloads:create', input),
  importLocalArchive: (filePath?: string, title?: string, password?: string) =>
    ipcRenderer.invoke('downloads:importArchive', filePath, title, password),
  pauseDownload: (taskId: string) => ipcRenderer.invoke('downloads:pause', taskId),
  resumeDownload: (taskId: string) => ipcRenderer.invoke('downloads:resume', taskId),
  retryDownload: (taskId: string) => ipcRenderer.invoke('downloads:retry', taskId),
  cancelDownload: (taskId: string) => ipcRenderer.invoke('downloads:cancel', taskId),
  deleteDownload: (taskId: string) => ipcRenderer.invoke('downloads:delete', taskId),
  submitExtractPassword: (taskId: string, password: string) =>
    ipcRenderer.invoke('downloads:submitPassword', taskId, password),

  // Saves
  scanSaveCandidates: (gameId: string) => ipcRenderer.invoke('saves:scan', gameId),
  listSaveBackups: (gameId: string) => ipcRenderer.invoke('saves:list', gameId),
  createSaveBackup: (gameId: string, label?: string) =>
    ipcRenderer.invoke('saves:backup', gameId, label),
  restoreSaveBackup: (backupId: string) => ipcRenderer.invoke('saves:restore', backupId),
  deleteSaveBackup: (backupId: string) => ipcRenderer.invoke('saves:delete', backupId),

  // Settings & System
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:update', patch),
  setWindowTheme: (theme: ThemeMode) => ipcRenderer.invoke('system:setWindowTheme', theme),
  pickDirectory: (title?: string) => ipcRenderer.invoke('system:pickDirectory', title),
  pickFile: (title?: string, filters?: Array<{ name: string; extensions: string[] }>) =>
    ipcRenderer.invoke('system:pickFile', title, filters),
  openExternal: (url: string) => ipcRenderer.invoke('system:openExternal', url),
  openPath: (targetPath: string) => ipcRenderer.invoke('system:openPath', targetPath),

  // Relay Browser
  browserNavigate: (url: string) => ipcRenderer.invoke('browser:navigate', url),
  browserBack: () => ipcRenderer.invoke('browser:back'),
  browserForward: () => ipcRenderer.invoke('browser:forward'),
  browserReload: () => ipcRenderer.invoke('browser:reload'),
  browserStop: () => ipcRenderer.invoke('browser:stop'),
  browserSetBounds: (bounds: BrowserBounds) => ipcRenderer.invoke('browser:setBounds', bounds),
  browserSetVisible: (visible: boolean) => ipcRenderer.invoke('browser:setVisible', visible),
  browserSetPresetPassword: (password: string) =>
    ipcRenderer.invoke('browser:setPresetPassword', password),
  browserGetState: () => ipcRenderer.invoke('browser:getState'),

  // Events
  onDownloadProgress: (cb: (event: DownloadProgressEvent) => void) =>
    subscribe<DownloadProgressEvent>('download:progress', cb),
  onGameStarted: (cb: (state: RunningGameState) => void) =>
    subscribe<RunningGameState>('game:started', cb),
  onGameStopped: (cb: (event: GameStoppedEvent) => void) =>
    subscribe<GameStoppedEvent>('game:stopped', cb),
  onGamesUpdated: (cb: () => void) => subscribe<void>('games:updated', () => cb()),
  onAutoMatchDone: (cb: (event: AutoMatchDoneEvent) => void) =>
    subscribe<AutoMatchDoneEvent>('metadata:autoMatchDone', cb),
  onBrowserState: (cb: (state: BrowserState) => void) =>
    subscribe<BrowserState>('browser:state', cb),
  onBrowserDownloadIntercepted: (cb: (event: BrowserDownloadInterceptedEvent) => void) =>
    subscribe<BrowserDownloadInterceptedEvent>('browser:downloadIntercepted', cb)
}

contextBridge.exposeInMainWorld('galstar', api)
