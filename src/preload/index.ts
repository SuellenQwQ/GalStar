import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppSettings,
  AutoMatchDoneEvent,
  BatchImportItem,
  CreateGameInput,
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
  importLocalArchive: (filePath?: string, title?: string, password?: string) =>
    ipcRenderer.invoke('games:importArchive', filePath, title, password),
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

  // Saves
  scanSaveCandidates: (gameId: string) => ipcRenderer.invoke('saves:scan', gameId),
  autoDetectSaveDir: (gameId: string) => ipcRenderer.invoke('saves:autoDetect', gameId),
  autoScanAllSaveDirs: () => ipcRenderer.invoke('saves:autoScanAll'),
  listSaveBackups: (gameId: string) => ipcRenderer.invoke('saves:list', gameId),
  listAllSaveBackups: () => ipcRenderer.invoke('saves:listAll'),
  createSaveBackup: (gameId: string, label?: string) =>
    ipcRenderer.invoke('saves:backup', gameId, label),
  backupAllProtectedGames: () => ipcRenderer.invoke('saves:backupAll'),
  restoreSaveBackup: (backupId: string) => ipcRenderer.invoke('saves:restore', backupId),
  deleteSaveBackup: (backupId: string) => ipcRenderer.invoke('saves:delete', backupId),
  exportSaveBackup: (backupId: string) => ipcRenderer.invoke('saves:export', backupId),
  openBackupsFolder: (gameId?: string) => ipcRenderer.invoke('saves:openBackupsFolder', gameId),

  // Settings & System
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:update', patch),
  setWindowTheme: (theme: ThemeMode) => ipcRenderer.invoke('system:setWindowTheme', theme),
  pickDirectory: (title?: string) => ipcRenderer.invoke('system:pickDirectory', title),
  pickFile: (title?: string, filters?: Array<{ name: string; extensions: string[] }>) =>
    ipcRenderer.invoke('system:pickFile', title, filters),
  openExternal: (url: string) => ipcRenderer.invoke('system:openExternal', url),
  openPath: (targetPath: string) => ipcRenderer.invoke('system:openPath', targetPath),

  // Events
  onGameStarted: (cb: (state: RunningGameState) => void) =>
    subscribe<RunningGameState>('game:started', cb),
  onGameStopped: (cb: (event: GameStoppedEvent) => void) =>
    subscribe<GameStoppedEvent>('game:stopped', cb),
  onGamesUpdated: (cb: () => void) => subscribe<void>('games:updated', () => cb()),
  onAutoMatchDone: (cb: (event: AutoMatchDoneEvent) => void) =>
    subscribe<AutoMatchDoneEvent>('metadata:autoMatchDone', cb)
}

contextBridge.exposeInMainWorld('galstar', api)
