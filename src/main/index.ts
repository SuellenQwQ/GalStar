import path from 'node:path'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, net, protocol } from 'electron'
import { GalStarDatabase } from './db/database'
import { SourceService } from './services/sourceService'
import { MetadataService } from './services/metadataService'
import { ExtractService } from './services/extractService'
import { DownloadService } from './services/downloadService'
import { SaveService } from './services/saveService'
import { LauncherService } from './services/launcherService'
import { registerIpcHandlers } from './ipc/registerHandlers'
import type { AppSettings } from '../shared/types'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'galstar-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true
    }
  }
])

let db: GalStarDatabase | null = null
let downloadService: DownloadService | null = null
let launcherService: LauncherService | null = null

function getDefaultSettings(): AppSettings {
  return {
    downloadDir: path.join(app.getPath('downloads'), 'GalStar'),
    libraryDir: path.join(app.getPath('documents'), 'GalStarGames'),
    sevenZipPath: '',
    leProcPath: '',
    aria2Enabled: false,
    aria2RpcUrl: 'http://127.0.0.1:6800/jsonrpc',
    aria2Secret: '',
    maxConcurrentDownloads: 3,
    deleteArchiveAfterExtract: false,
    commonPasswords: [],
    nsfwBlur: true,
    maxAutoBackups: 10
  }
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0b0e17',
    title: 'GalStar - Galgame 资源中转下载与启动器',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  return win
}

async function bootstrap(): Promise<void> {
  const userData = app.getPath('userData')
  const dbPath = path.join(userData, 'galstar.db')
  const mediaDir = path.join(userData, 'media')
  const backupsDir = path.join(userData, 'backups')

  fs.mkdirSync(mediaDir, { recursive: true })
  fs.mkdirSync(backupsDir, { recursive: true })

  const resolvedMediaRoot = path.resolve(mediaDir)
  protocol.handle('galstar-media', (request) => {
    try {
      const url = new URL(request.url)
      const relPath = decodeURIComponent(url.pathname).replace(/^\/+/, '')
      const targetPath = path.resolve(resolvedMediaRoot, relPath)
      if (!targetPath.startsWith(resolvedMediaRoot + path.sep)) {
        return new Response('Forbidden', { status: 403 })
      }
      if (!fs.existsSync(targetPath)) {
        return new Response('Not Found', { status: 404 })
      }
      return net.fetch(pathToFileURL(targetPath).href)
    } catch {
      return new Response('Bad Request', { status: 400 })
    }
  })

  db = await GalStarDatabase.open({ dbPath })
  db.normalizeInterruptedDownloads()

  const sourceService = new SourceService(db)
  const metadataService = new MetadataService(db, mediaDir)
  const extractService = new ExtractService(db, getDefaultSettings, metadataService)
  downloadService = new DownloadService(db, extractService, getDefaultSettings)
  const saveService = new SaveService(db, backupsDir, getDefaultSettings)
  launcherService = new LauncherService(db, getDefaultSettings, saveService)

  const sampleSourcePath = app.isPackaged
    ? path.join(process.resourcesPath, 'sources', 'sample-source.json')
    : path.join(app.getAppPath(), 'resources', 'sources', 'sample-source.json')

  try {
    sourceService.ensureBuiltinSource(sampleSourcePath)
  } catch (err) {
    console.error('[galstar] failed to import builtin sample source:', err)
  }

  registerIpcHandlers({
    db,
    sourceService,
    downloadService,
    metadataService,
    launcherService,
    saveService,
    getDefaultSettings
  })

  createWindow()

  const sourceCount = sourceService.listSources().length
  console.log(`[galstar] ready, sources=${sourceCount}`)
}

app.whenReady().then(() => {
  void bootstrap().catch((err) => {
    console.error('[galstar] bootstrap error:', err)
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('before-quit', () => {
  launcherService?.dispose()
  downloadService?.dispose()
  db?.close()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
