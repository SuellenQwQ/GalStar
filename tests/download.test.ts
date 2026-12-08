import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { GalStarDatabase } from '../src/main/db/database'
import { ExtractService } from '../src/main/services/extractService'
import { DownloadService } from '../src/main/services/downloadService'
import type { AppSettings } from '../src/shared/types'

const tempDirs: string[] = []
const servers: http.Server[] = []

function makeSettings(dir: string): AppSettings {
  return {
    downloadDir: path.join(dir, 'downloads'),
    libraryDir: path.join(dir, 'games'),
    sevenZipPath: '',
    leProcPath: '',
    aria2Enabled: false,
    aria2RpcUrl: 'http://127.0.0.1:6800/jsonrpc',
    aria2Secret: '',
    maxConcurrentDownloads: 2,
    deleteArchiveAfterExtract: false,
    commonPasswords: [],
    nsfwBlur: true,
    maxAutoBackups: 10
  }
}

afterEach(async () => {
  for (const s of servers.splice(0)) {
    await new Promise<void>((resolve) => s.close(() => resolve()))
  }
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('DownloadService', () => {
  it('follows 302 redirects and supports pause + Range resume byte-for-byte', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galstar-dl-test-'))
    tempDirs.push(dir)

    // 512 KB deterministic payload
    const payload = crypto.randomBytes(512 * 1024)
    let throttleFirstRequest = true

    const server = http.createServer((req, res) => {
      if (req.url === '/redirect') {
        res.writeHead(302, { Location: '/file.bin' })
        res.end()
        return
      }

      if (req.url === '/file.bin') {
        const range = req.headers.range
        if (range && range.startsWith('bytes=')) {
          const start = Number(range.replace('bytes=', '').split('-')[0] || 0)
          const chunk = payload.subarray(start)
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${payload.length - 1}/${payload.length}`,
            'Content-Length': String(chunk.length),
            'Accept-Ranges': 'bytes'
          })
          res.end(chunk)
          return
        }

        res.writeHead(200, {
          'Content-Length': String(payload.length),
          'Accept-Ranges': 'bytes',
          'Content-Disposition': 'attachment; filename="payload.bin"'
        })

        if (throttleFirstRequest) {
          throttleFirstRequest = false
          // Send first 128 KB then stream slowly so pause can interrupt cleanly
          res.write(payload.subarray(0, 128 * 1024))
          let offset = 128 * 1024
          const timer = setInterval(() => {
            if (res.destroyed) {
              clearInterval(timer)
              return
            }
            if (offset >= payload.length) {
              clearInterval(timer)
              res.end()
              return
            }
            const next = payload.subarray(offset, offset + 16 * 1024)
            offset += next.length
            res.write(next)
          }, 80)
          res.on('close', () => clearInterval(timer))
          return
        }

        res.end(payload)
        return
      }

      res.writeHead(404)
      res.end()
    })
    servers.push(server)

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const addr = server.address() as { port: number }
    const baseUrl = `http://127.0.0.1:${addr.port}`

    const settings = makeSettings(dir)
    const db = await GalStarDatabase.open({ dbPath: path.join(dir, 'test.db') })
    const extractService = new ExtractService(db, () => settings)
    const dlService = new DownloadService(db, extractService, () => settings)

    const waitForStatus = (taskId: string, targetStatuses: string[]) =>
      new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Timeout waiting for ${targetStatuses}`)), 10000)
        const check = (ev: { taskId: string; status: string; errorMessage?: string | null }) => {
          if (ev.taskId !== taskId) return
          if (targetStatuses.includes(ev.status)) {
            clearTimeout(timeout)
            dlService.off('progress', check)
            resolve()
          } else if (ev.status === 'failed') {
            clearTimeout(timeout)
            dlService.off('progress', check)
            reject(new Error(`Task failed: ${ev.errorMessage}`))
          }
        }
        dlService.on('progress', check)
      })

    const task = await dlService.createTask({
      title: 'TestRedirectAndResume',
      url: `${baseUrl}/redirect`,
      autoExtract: false
    })

    // Wait briefly until partial bytes written, then pause
    await new Promise((r) => setTimeout(r, 250))
    await dlService.pauseTask(task.id)
    const paused = db.getDownloadTask(task.id)!
    expect(paused.status).toBe('paused')
    expect(fs.existsSync(`${paused.filePath}.part`)).toBe(true)

    const donePromise = waitForStatus(task.id, ['completed'])
    await dlService.resumeTask(task.id)
    await donePromise

    const completed = db.getDownloadTask(task.id)!
    expect(completed.status).toBe('completed')
    expect(completed.filePath).toBeTruthy()
    const downloadedBuf = fs.readFileSync(completed.filePath!)
    expect(Buffer.compare(downloadedBuf, payload)).toBe(0)

    dlService.dispose()
    db.close()
  })
})
