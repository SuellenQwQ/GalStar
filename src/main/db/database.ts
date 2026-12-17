import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js'
import type {
  AppSettings,
  CreateGameInput,
  Game,
  GameStatus,
  PlaySession,
  SaveBackup,
  SaveBackupWithGame,
  UpdateGameInput
} from '../../shared/types'

const require = createRequire(import.meta.url)

export interface DatabaseOptions {
  dbPath: string
  wasmPath?: string
}

function nowIso(): string {
  return new Date().toISOString()
}

function parseJsonArray<T = string>(raw: unknown, fallback: T[] = []): T[] {
  if (typeof raw !== 'string' || !raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : fallback
  } catch {
    return fallback
  }
}

export class GalStarDatabase {
  private sqlJs!: SqlJsStatic
  private db!: Database
  private readonly dbPath: string
  private readonly wasmPath?: string
  private saveTimer: NodeJS.Timeout | null = null
  private dirty = false
  private closed = false

  private constructor(options: DatabaseOptions) {
    this.dbPath = options.dbPath
    this.wasmPath = options.wasmPath
  }

  static async open(options: DatabaseOptions): Promise<GalStarDatabase> {
    const instance = new GalStarDatabase(options)
    await instance.init()
    return instance
  }

  private async init(): Promise<void> {
    const resolvedWasm =
      this.wasmPath ??
      require.resolve('sql.js/dist/sql-wasm.wasm').replace('app.asar', 'app.asar.unpacked')

    this.sqlJs = await initSqlJs({
      locateFile: () => resolvedWasm
    })

    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true })

    if (fs.existsSync(this.dbPath)) {
      const buf = fs.readFileSync(this.dbPath)
      this.db = new this.sqlJs.Database(new Uint8Array(buf))
    } else {
      this.db = new this.sqlJs.Database()
    }

    this.db.run('PRAGMA foreign_keys = ON;')
    this.migrate()
  }

  private migrate(): void {
    const versionRes = this.db.exec('PRAGMA user_version;')
    const currentVersion = Number(versionRes[0]?.values?.[0]?.[0] ?? 0)

    if (currentVersion < 1) {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS games (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          original_title TEXT,
          vndb_id TEXT,
          bangumi_id TEXT,
          developer TEXT,
          release_date TEXT,
          description TEXT,
          tags_json TEXT NOT NULL DEFAULT '[]',
          cover_path TEXT,
          backdrop_path TEXT,
          nsfw INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'want',
          install_dir TEXT,
          exe_path TEXT,
          launch_args TEXT,
          use_locale_emulator INTEGER NOT NULL DEFAULT 0,
          le_profile TEXT,
          save_dir TEXT,
          auto_backup_save INTEGER NOT NULL DEFAULT 0,
          playtime_sec INTEGER NOT NULL DEFAULT 0,
          last_played_at TEXT,
          rating REAL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS play_sessions (
          id TEXT PRIMARY KEY,
          game_id TEXT NOT NULL,
          started_at TEXT NOT NULL,
          ended_at TEXT,
          duration_sec INTEGER NOT NULL DEFAULT 0,
          FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS sources (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          type TEXT NOT NULL,
          url_or_path TEXT NOT NULL,
          homepage TEXT,
          icon TEXT,
          description TEXT,
          enabled INTEGER NOT NULL DEFAULT 1,
          last_synced_at TEXT,
          item_count INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS source_items (
          id TEXT PRIMARY KEY,
          source_id TEXT NOT NULL,
          external_id TEXT NOT NULL,
          title TEXT NOT NULL,
          aliases_json TEXT NOT NULL DEFAULT '[]',
          vndb_id TEXT,
          bangumi_id TEXT,
          cover_url TEXT,
          size_text TEXT,
          tags_json TEXT NOT NULL DEFAULT '[]',
          description TEXT,
          downloads_json TEXT NOT NULL DEFAULT '[]',
          raw_json TEXT,
          FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_source_items_source_id ON source_items(source_id);
        CREATE INDEX IF NOT EXISTS idx_source_items_title ON source_items(title);

        CREATE TABLE IF NOT EXISTS download_tasks (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          source_id TEXT,
          source_item_id TEXT,
          vndb_id TEXT,
          bangumi_id TEXT,
          url TEXT NOT NULL,
          engine TEXT NOT NULL DEFAULT 'http',
          headers_json TEXT NOT NULL DEFAULT '{}',
          dest_dir TEXT NOT NULL,
          file_path TEXT,
          total_bytes INTEGER NOT NULL DEFAULT 0,
          downloaded_bytes INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'queued',
          extract_password TEXT,
          auto_extract INTEGER NOT NULL DEFAULT 1,
          extract_dir TEXT,
          game_id TEXT,
          error_message TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS save_backups (
          id TEXT PRIMARY KEY,
          game_id TEXT NOT NULL,
          label TEXT NOT NULL,
          is_auto INTEGER NOT NULL DEFAULT 0,
          archive_path TEXT NOT NULL,
          source_save_dir TEXT NOT NULL,
          size_bytes INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );

        PRAGMA user_version = 1;
      `)
      this.saveNow()
    }

    if (currentVersion < 2) {
      const cols = this.queryAll<{ name: string }>('PRAGMA table_info(save_backups)')
      if (!cols.some((c) => c.name === 'content_hash')) {
        this.db.exec('ALTER TABLE save_backups ADD COLUMN content_hash TEXT;')
      }
      this.db.exec('PRAGMA user_version = 2;')
      this.saveNow()
    }
  }

  private scheduleSave(): void {
    if (this.closed) return
    this.dirty = true
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
    }
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.saveNow()
    }, 300)
  }

  saveNow(): void {
    if (this.closed) return
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    const data = this.db.export()
    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true })
    const tmpPath = `${this.dbPath}.tmp`
    fs.writeFileSync(tmpPath, Buffer.from(data))
    fs.renameSync(tmpPath, this.dbPath)
    this.dirty = false
  }

  close(): void {
    if (this.closed) return
    if (this.dirty || this.saveTimer) {
      this.saveNow()
    }
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    this.db.close()
    this.closed = true
  }

  private queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
    const stmt = this.db.prepare(sql)
    try {
      stmt.bind(params as (string | number | Uint8Array | null)[])
      const rows: T[] = []
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T)
      }
      return rows
    } finally {
      stmt.free()
    }
  }

  private queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T | null {
    const rows = this.queryAll<T>(sql, params)
    return rows[0] ?? null
  }

  private run(sql: string, params: unknown[] = []): void {
    const stmt = this.db.prepare(sql)
    try {
      stmt.bind(params as (string | number | Uint8Array | null)[])
      stmt.step()
    } finally {
      stmt.free()
    }
    this.scheduleSave()
  }

  // ==================== Games ====================

  private mapGame(row: Record<string, unknown>): Game {
    return {
      id: String(row.id),
      title: String(row.title),
      originalTitle: row.original_title ? String(row.original_title) : null,
      vndbId: row.vndb_id ? String(row.vndb_id) : null,
      bangumiId: row.bangumi_id ? String(row.bangumi_id) : null,
      developer: row.developer ? String(row.developer) : null,
      releaseDate: row.release_date ? String(row.release_date) : null,
      description: row.description ? String(row.description) : null,
      tags: parseJsonArray<string>(row.tags_json, []),
      coverPath: row.cover_path ? String(row.cover_path) : null,
      backdropPath: row.backdrop_path ? String(row.backdrop_path) : null,
      nsfw: Boolean(row.nsfw),
      status: (row.status as GameStatus) || 'want',
      installDir: row.install_dir ? String(row.install_dir) : null,
      exePath: row.exe_path ? String(row.exe_path) : null,
      launchArgs: row.launch_args ? String(row.launch_args) : null,
      useLocaleEmulator: Boolean(row.use_locale_emulator),
      leProfile: row.le_profile ? String(row.le_profile) : null,
      saveDir: row.save_dir ? String(row.save_dir) : null,
      autoBackupSave: Boolean(row.auto_backup_save),
      playtimeSec: Number(row.playtime_sec ?? 0),
      lastPlayedAt: row.last_played_at ? String(row.last_played_at) : null,
      rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : null,
      createdAt: String(row.created_at)
    }
  }

  listGames(): Game[] {
    const rows = this.queryAll('SELECT * FROM games ORDER BY COALESCE(last_played_at, created_at) DESC')
    return rows.map((r) => this.mapGame(r))
  }

  getGame(id: string): Game | null {
    const row = this.queryOne('SELECT * FROM games WHERE id = ?', [id])
    return row ? this.mapGame(row) : null
  }

  findGameByVndbOrBangumi(vndbId?: string | null, bangumiId?: string | null): Game | null {
    if (vndbId) {
      const row = this.queryOne('SELECT * FROM games WHERE vndb_id = ? LIMIT 1', [vndbId])
      if (row) return this.mapGame(row)
    }
    if (bangumiId) {
      const row = this.queryOne('SELECT * FROM games WHERE bangumi_id = ? LIMIT 1', [bangumiId])
      if (row) return this.mapGame(row)
    }
    return null
  }

  createGame(input: CreateGameInput): Game {
    const id = crypto.randomUUID()
    const createdAt = nowIso()
    this.run(
      `INSERT INTO games (
        id, title, original_title, vndb_id, bangumi_id, developer, release_date, description,
        tags_json, cover_path, backdrop_path, nsfw, status, install_dir, exe_path, launch_args,
        use_locale_emulator, le_profile, save_dir, auto_backup_save, playtime_sec, last_played_at,
        rating, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
      [
        id,
        input.title,
        input.originalTitle ?? null,
        input.vndbId ?? null,
        input.bangumiId ?? null,
        input.developer ?? null,
        input.releaseDate ?? null,
        input.description ?? null,
        JSON.stringify(input.tags ?? []),
        input.coverPath ?? null,
        input.backdropPath ?? null,
        input.nsfw ? 1 : 0,
        input.status ?? 'want',
        input.installDir ?? null,
        input.exePath ?? null,
        input.launchArgs ?? null,
        input.useLocaleEmulator ? 1 : 0,
        input.leProfile ?? null,
        input.saveDir ?? null,
        input.autoBackupSave ? 1 : 0,
        input.rating ?? null,
        createdAt
      ]
    )
    return this.getGame(id)!
  }

  updateGame(id: string, input: UpdateGameInput): Game {
    const existing = this.getGame(id)
    if (!existing) {
      throw new Error(`Game not found: ${id}`)
    }
    const merged: Game = {
      ...existing,
      ...input,
      tags: input.tags ?? existing.tags
    }
    this.run(
      `UPDATE games SET
        title = ?, original_title = ?, vndb_id = ?, bangumi_id = ?, developer = ?,
        release_date = ?, description = ?, tags_json = ?, cover_path = ?, backdrop_path = ?,
        nsfw = ?, status = ?, install_dir = ?, exe_path = ?, launch_args = ?,
        use_locale_emulator = ?, le_profile = ?, save_dir = ?, auto_backup_save = ?,
        playtime_sec = ?, last_played_at = ?, rating = ?
       WHERE id = ?`,
      [
        merged.title,
        merged.originalTitle,
        merged.vndbId,
        merged.bangumiId,
        merged.developer,
        merged.releaseDate,
        merged.description,
        JSON.stringify(merged.tags),
        merged.coverPath,
        merged.backdropPath,
        merged.nsfw ? 1 : 0,
        merged.status,
        merged.installDir,
        merged.exePath,
        merged.launchArgs,
        merged.useLocaleEmulator ? 1 : 0,
        merged.leProfile,
        merged.saveDir,
        merged.autoBackupSave ? 1 : 0,
        merged.playtimeSec,
        merged.lastPlayedAt,
        merged.rating,
        id
      ]
    )
    return this.getGame(id)!
  }

  deleteGame(id: string): void {
    this.run('DELETE FROM games WHERE id = ?', [id])
  }

  // ==================== Play Sessions ====================

  createPlaySession(gameId: string, startedAt: string, endedAt: string, durationSec: number): PlaySession {
    const id = crypto.randomUUID()
    this.run(
      'INSERT INTO play_sessions (id, game_id, started_at, ended_at, duration_sec) VALUES (?, ?, ?, ?, ?)',
      [id, gameId, startedAt, endedAt, durationSec]
    )
    return { id, gameId, startedAt, endedAt, durationSec }
  }

  listPlaySessions(gameId: string): PlaySession[] {
    const rows = this.queryAll(
      'SELECT * FROM play_sessions WHERE game_id = ? ORDER BY started_at DESC',
      [gameId]
    )
    return rows.map((r) => ({
      id: String(r.id),
      gameId: String(r.game_id),
      startedAt: String(r.started_at),
      endedAt: r.ended_at ? String(r.ended_at) : null,
      durationSec: Number(r.duration_sec ?? 0)
    }))
  }

  // ==================== Save Backups ====================

  private mapSaveBackup(row: Record<string, unknown>): SaveBackup {
    return {
      id: String(row.id),
      gameId: String(row.game_id),
      label: String(row.label),
      isAuto: Boolean(row.is_auto),
      archivePath: String(row.archive_path),
      sourceSaveDir: String(row.source_save_dir),
      sizeBytes: Number(row.size_bytes ?? 0),
      contentHash: row.content_hash ? String(row.content_hash) : null,
      createdAt: String(row.created_at)
    }
  }

  listSaveBackups(gameId: string): SaveBackup[] {
    return this.queryAll(
      'SELECT * FROM save_backups WHERE game_id = ? ORDER BY created_at DESC, rowid DESC',
      [gameId]
    ).map((r) => this.mapSaveBackup(r))
  }

  listAllSaveBackups(): SaveBackupWithGame[] {
    return this.queryAll(
      `SELECT sb.*, g.title AS game_title, g.cover_path AS game_cover_path
       FROM save_backups sb
       JOIN games g ON sb.game_id = g.id
       ORDER BY sb.created_at DESC, sb.rowid DESC`
    ).map((r) => ({
      ...this.mapSaveBackup(r),
      gameTitle: String(r.game_title),
      gameCoverPath: r.game_cover_path ? String(r.game_cover_path) : null
    }))
  }

  getLatestSaveBackup(gameId: string): SaveBackup | null {
    const row = this.queryOne(
      'SELECT * FROM save_backups WHERE game_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1',
      [gameId]
    )
    return row ? this.mapSaveBackup(row) : null
  }

  getSaveBackup(id: string): SaveBackup | null {
    const row = this.queryOne('SELECT * FROM save_backups WHERE id = ?', [id])
    return row ? this.mapSaveBackup(row) : null
  }

  createSaveBackupRecord(
    input: Omit<SaveBackup, 'id' | 'createdAt' | 'contentHash'> & { contentHash?: string | null }
  ): SaveBackup {
    const id = crypto.randomUUID()
    const createdAt = nowIso()
    this.run(
      `INSERT INTO save_backups (id, game_id, label, is_auto, archive_path, source_save_dir, size_bytes, content_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.gameId,
        input.label,
        input.isAuto ? 1 : 0,
        input.archivePath,
        input.sourceSaveDir,
        input.sizeBytes,
        input.contentHash ?? null,
        createdAt
      ]
    )
    return this.getSaveBackup(id)!
  }

  deleteSaveBackupRecord(id: string): void {
    this.run('DELETE FROM save_backups WHERE id = ?', [id])
  }

  // ==================== Settings ====================

  getSettings(defaults: AppSettings): AppSettings {
    const rows = this.queryAll<{ key: string; value: string }>('SELECT key, value FROM settings')
    const map = new Map(rows.map((r) => [r.key, r.value]))
    const result: AppSettings = { ...defaults }

    for (const key of Object.keys(defaults) as (keyof AppSettings)[]) {
      const raw = map.get(key)
      if (raw === undefined) continue
      try {
        ;(result as unknown as Record<string, unknown>)[key] = JSON.parse(raw)
      } catch {
        ;(result as unknown as Record<string, unknown>)[key] = raw
      }
    }
    return result
  }

  updateSettings(patch: Partial<AppSettings>, defaults: AppSettings): AppSettings {
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue
      this.run(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [key, JSON.stringify(value)]
      )
    }
    return this.getSettings(defaults)
  }
}
