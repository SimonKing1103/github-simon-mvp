import { Client, type ConnectConfig, type SFTPWrapper } from 'ssh2'
import { spawn } from 'child_process'
import {
  createReadStream,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync
} from 'fs'
import { tmpdir } from 'os'
import { basename, join, posix } from 'path'
import type { BrowserWindow } from 'electron'
import { randomUUID } from 'crypto'
import type {
  JobLogEvent,
  PathValidationResult,
  RemoteEntry,
  ServerConfig,
  ServerSecret
} from '../../shared/types'

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

function emit(win: BrowserWindow | null, event: JobLogEvent): void {
  win?.webContents.send('job:log', event)
}

function buildConnectConfig(server: ServerConfig, secret: ServerSecret): ConnectConfig {
  const config: ConnectConfig = {
    host: server.host,
    port: server.port || 22,
    username: server.username,
    readyTimeout: 15000
  }

  if (server.authType === 'password') {
    config.password = secret.password ?? ''
  } else {
    if (!server.privateKeyPath || !existsSync(server.privateKeyPath)) {
      throw new Error('私钥文件不存在')
    }
    config.privateKey = readFileSync(server.privateKeyPath)
    if (secret.passphrase) config.passphrase = secret.passphrase
  }
  return config
}

function withClient<T>(
  server: ServerConfig,
  secret: ServerSecret,
  run: (client: Client) => Promise<T>
): Promise<T> {
  return new Promise((resolve, reject) => {
    const client = new Client()
    client
      .on('ready', () => {
        run(client)
          .then((result) => {
            client.end()
            resolve(result)
          })
          .catch((err) => {
            client.end()
            reject(err)
          })
      })
      .on('error', (err) => reject(err))
      .connect(buildConnectConfig(server, secret))
  })
}

function withSftp<T>(
  server: ServerConfig,
  secret: ServerSecret,
  run: (sftp: SFTPWrapper, client: Client) => Promise<T>
): Promise<T> {
  return withClient(server, secret, (client) => {
    return new Promise((resolve, reject) => {
      client.sftp((err, sftp) => {
        if (err) {
          reject(err)
          return
        }
        run(sftp, client).then(resolve).catch(reject)
      })
    })
  })
}

function friendlySshError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err)
  const lower = raw.toLowerCase()
  if (lower.includes('authentication') || lower.includes('all configured authentication')) {
    return new Error('认证失败，请检查用户名、密码或私钥')
  }
  if (lower.includes('econnrefused') || lower.includes('connection refused')) {
    return new Error('连接被拒绝，请确认主机地址、端口和 SSH 服务是否可用')
  }
  if (lower.includes('etimedout') || lower.includes('timed out') || lower.includes('timeout')) {
    return new Error('连接超时，请检查网络或主机是否可达')
  }
  if (lower.includes('enotfound') || lower.includes('getaddrinfo')) {
    return new Error('主机地址无法解析，请检查 IP 或域名')
  }
  if (lower.includes('ehostunreach') || lower.includes('network')) {
    return new Error('网络不可达，请检查本机与目标主机的网络连通性')
  }
  return new Error(raw || '服务器连接失败')
}

export async function testConnection(server: ServerConfig, secret: ServerSecret): Promise<string> {
  try {
    await withClient(server, secret, async () => undefined)
    return '连接成功'
  } catch (err) {
    throw friendlySshError(err)
  }
}

export async function listRemoteDir(
  server: ServerConfig,
  secret: ServerSecret,
  remotePath: string
): Promise<RemoteEntry[]> {
  return withSftp(server, secret, (sftp) => {
    return new Promise((resolve, reject) => {
      const target = remotePath || '.'
      sftp.readdir(target, (err, list) => {
        if (err) {
          reject(err)
          return
        }
        const entries = list
          .map((item) => {
            const isDirectory = (item.attrs.mode & 0o40000) === 0o40000
            return {
              name: item.filename,
              path: posix.join(target === '.' ? '' : target, item.filename).replace(/^\//, '/') ||
                `/${item.filename}`,
              isDirectory
            } as RemoteEntry
          })
          .filter((e) => e.name !== '.' && e.name !== '..')
          .sort((a, b) => {
            if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
            return a.name.localeCompare(b.name)
          })

        // normalize absolute-ish paths
        const normalized = entries.map((e) => ({
          ...e,
          path: target.startsWith('/')
            ? posix.join(target, e.name)
            : posix.join('/', target === '.' ? '' : target, e.name).replace(/\/+/g, '/')
        }))
        resolve(normalized)
      })
    })
  })
}

export async function validateRemotePath(
  server: ServerConfig,
  secret: ServerSecret,
  remotePath: string
): Promise<PathValidationResult> {
  if (!remotePath?.trim()) {
    return { ok: false, message: '未配置远端路径' }
  }
  try {
    await withSftp(server, secret, (sftp) => {
      return new Promise<void>((resolve, reject) => {
        sftp.stat(remotePath, (err, stats) => {
          if (err) {
            reject(err)
            return
          }
          if (!stats.isDirectory()) {
            reject(new Error('路径不是目录'))
            return
          }
          resolve()
        })
      })
    })
    return { ok: true, message: '路径有效' }
  } catch (err) {
    return { ok: false, message: (err as Error).message || '路径无效' }
  }
}

function uploadFile(sftp: SFTPWrapper, local: string, remote: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const read = createReadStream(local)
    const write = sftp.createWriteStream(remote)
    write.on('close', () => resolve())
    write.on('error', reject)
    read.on('error', reject)
    read.pipe(write)
  })
}

function packLocalDir(localDir: string, archivePath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('tar', ['-czf', archivePath, '-C', localDir, '.'], {
      stdio: ['ignore', 'ignore', 'pipe']
    })
    let stderr = ''
    child.stderr?.on('data', (buf: Buffer) => {
      stderr += buf.toString()
    })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(stderr.trim() || `本地打包失败，退出码 ${code}`))
    })
  })
}

function execRemoteCommand(
  client: Client,
  command: string
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    client.exec(command, (err, stream) => {
      if (err) {
        reject(err)
        return
      }
      let stdout = ''
      let stderr = ''
      stream.on('data', (data: Buffer) => {
        stdout += data.toString()
      })
      stream.stderr.on('data', (data: Buffer) => {
        stderr += data.toString()
      })
      stream.on('close', (code: number) => {
        resolve({ code: code ?? 1, stdout, stderr })
      })
    })
  })
}

function backupStamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  )
}

/**
 * 快速部署：本地 tar → 单文件上传 → 远端旧目录改名为「原名_备份日期」→ 解压到原路径
 */
export async function uploadDir(
  win: BrowserWindow | null,
  server: ServerConfig,
  secret: ServerSecret,
  localDir: string,
  remoteDir: string
): Promise<{ jobId: string }> {
  const jobId = randomUUID()
  const base = { jobId, category: 'upload' as const }
  if (!existsSync(localDir)) {
    emit(win, { ...base, type: 'error', message: `本地产物不存在: ${localDir}` })
    emit(win, { ...base, type: 'done', message: '失败', code: 1 })
    throw new Error(`本地产物不存在: ${localDir}`)
  }

  const stamp = backupStamp()
  const remoteParent = posix.dirname(remoteDir) || '/'
  const remoteBase = posix.basename(remoteDir)
  const backupDir = posix.join(remoteParent, `${remoteBase}_${stamp}`)
  const archiveName = `.deploy-${stamp}.tgz`
  const localArchive = join(tmpdir(), `deploy-manager-${jobId}.tgz`)
  // 包放在父目录，避免备份/重建目标目录时被带走
  const remoteArchive = posix.join(remoteParent, archiveName)

  emit(win, {
    ...base,
    type: 'info',
    message: `开始上传 ${basename(localDir)} -> ${server.host}:${remoteDir}`
  })

  try {
    emit(win, { ...base, type: 'info', message: '正在本地打包产物…' })
    await packLocalDir(localDir, localArchive)
    const sizeMb = (statSync(localArchive).size / (1024 * 1024)).toFixed(2)
    emit(win, { ...base, type: 'info', message: `打包完成 ${sizeMb} MB，开始上传…` })

    await withClient(server, secret, async (client) => {
      await execRemoteCommand(client, `mkdir -p ${shellQuote(remoteParent)}`)

      const sftp = await new Promise<SFTPWrapper>((resolve, reject) => {
        client.sftp((err, next) => (err ? reject(err) : resolve(next)))
      })
      await uploadFile(sftp, localArchive, remoteArchive)
      emit(win, { ...base, type: 'info', message: '上传完成，正在备份旧目录并解压…' })

      const remote = shellQuote(remoteDir)
      const backup = shellQuote(backupDir)
      const archive = shellQuote(remoteArchive)
      // 若目标目录已存在则改名为 原名_YYYYMMDD_HHmmss，再新建并解压
      const replaceCmd = [
        `if [ -e ${remote} ]; then mv ${remote} ${backup}; fi`,
        `mkdir -p ${remote}`,
        `tar -xzf ${archive} -C ${remote}`,
        `rm -f ${archive}`
      ].join(' && ')

      const result = await execRemoteCommand(client, replaceCmd)
      if (result.code !== 0) {
        throw new Error(result.stderr.trim() || result.stdout.trim() || '远端解压失败')
      }

      const check = await execRemoteCommand(
        client,
        `if [ -d ${backup} ]; then echo BACKED_UP; else echo NO_BACKUP; fi`
      )
      if (check.stdout.includes('BACKED_UP')) {
        emit(win, {
          ...base,
          type: 'info',
          message: `旧目录已备份为 ${backupDir}`
        })
      }
    })

    emit(win, { ...base, type: 'info', message: '部署完成' })
    emit(win, { ...base, type: 'done', message: '完成', code: 0 })
    return { jobId }
  } catch (err) {
    emit(win, { ...base, type: 'error', message: (err as Error).message })
    emit(win, { ...base, type: 'done', message: '失败', code: 1 })
    throw err
  } finally {
    try {
      if (existsSync(localArchive)) unlinkSync(localArchive)
    } catch {
      // ignore cleanup errors
    }
  }
}

export async function execRemote(
  win: BrowserWindow | null,
  server: ServerConfig,
  secret: ServerSecret,
  command: string
): Promise<{ jobId: string; code: number }> {
  const jobId = randomUUID()
  const base = { jobId, category: 'exec' as const }
  emit(win, { ...base, type: 'info', message: `远端执行: ${command}` })

  return withClient(server, secret, (client) => {
    return new Promise((resolve, reject) => {
      client.exec(command, (err, stream) => {
        if (err) {
          emit(win, { ...base, type: 'error', message: err.message })
          emit(win, { ...base, type: 'done', message: '失败', code: 1 })
          reject(err)
          return
        }
        stream.on('data', (data: Buffer) => {
          emit(win, { ...base, type: 'stdout', message: data.toString() })
        })
        stream.stderr.on('data', (data: Buffer) => {
          emit(win, { ...base, type: 'stderr', message: data.toString() })
        })
        stream.on('close', (code: number) => {
          const exit = code ?? 1
          emit(win, {
            ...base,
            type: exit === 0 ? 'info' : 'error',
            message: exit === 0 ? '远端命令完成' : `远端退出码 ${exit}`
          })
          emit(win, {
            ...base,
            type: 'done',
            message: exit === 0 ? '完成' : '失败',
            code: exit
          })
          resolve({ jobId, code: exit })
        })
      })
    })
  })
}
