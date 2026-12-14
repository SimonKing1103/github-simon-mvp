import { Client, type ConnectConfig, type SFTPWrapper } from 'ssh2'
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'fs'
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

export async function testConnection(server: ServerConfig, secret: ServerSecret): Promise<string> {
  await withClient(server, secret, async () => undefined)
  return '连接成功'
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

function mkdirp(sftp: SFTPWrapper, dir: string): Promise<void> {
  const parts = dir.split('/').filter(Boolean)
  let current = dir.startsWith('/') ? '/' : ''
  return parts.reduce(async (prev, part) => {
    await prev
    current = current === '/' ? `/${part}` : current ? `${current}/${part}` : part
    await new Promise<void>((resolve) => {
      sftp.mkdir(current, (err) => {
        // ignore exists
        void err
        resolve()
      })
    })
  }, Promise.resolve())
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

async function uploadDirectory(
  sftp: SFTPWrapper,
  localDir: string,
  remoteDir: string,
  onProgress?: (msg: string) => void
): Promise<void> {
  await mkdirp(sftp, remoteDir)
  const entries = readdirSync(localDir)
  for (const name of entries) {
    const localPath = join(localDir, name)
    const remotePath = posix.join(remoteDir, name)
    const st = statSync(localPath)
    if (st.isDirectory()) {
      await uploadDirectory(sftp, localPath, remotePath, onProgress)
    } else {
      onProgress?.(`上传 ${name}`)
      await uploadFile(sftp, localPath, remotePath)
    }
  }
}

export async function uploadDir(
  win: BrowserWindow | null,
  server: ServerConfig,
  secret: ServerSecret,
  localDir: string,
  remoteDir: string
): Promise<{ jobId: string }> {
  const jobId = randomUUID()
  if (!existsSync(localDir)) {
    emit(win, { jobId, type: 'error', message: `本地产物不存在: ${localDir}` })
    emit(win, { jobId, type: 'done', message: '失败', code: 1 })
    throw new Error(`本地产物不存在: ${localDir}`)
  }

  emit(win, {
    jobId,
    type: 'info',
    message: `开始上传 ${basename(localDir)} -> ${server.host}:${remoteDir}`
  })

  try {
    await withSftp(server, secret, async (sftp) => {
      await uploadDirectory(sftp, localDir, remoteDir, (msg) => {
        emit(win, { jobId, type: 'stdout', message: msg })
      })
    })
    emit(win, { jobId, type: 'info', message: '上传完成' })
    emit(win, { jobId, type: 'done', message: '完成', code: 0 })
    return { jobId }
  } catch (err) {
    emit(win, { jobId, type: 'error', message: (err as Error).message })
    emit(win, { jobId, type: 'done', message: '失败', code: 1 })
    throw err
  }
}

export async function execRemote(
  win: BrowserWindow | null,
  server: ServerConfig,
  secret: ServerSecret,
  command: string
): Promise<{ jobId: string; code: number }> {
  const jobId = randomUUID()
  emit(win, { jobId, type: 'info', message: `远端执行: ${command}` })

  return withClient(server, secret, (client) => {
    return new Promise((resolve, reject) => {
      client.exec(command, (err, stream) => {
        if (err) {
          emit(win, { jobId, type: 'error', message: err.message })
          emit(win, { jobId, type: 'done', message: '失败', code: 1 })
          reject(err)
          return
        }
        stream.on('data', (data: Buffer) => {
          emit(win, { jobId, type: 'stdout', message: data.toString() })
        })
        stream.stderr.on('data', (data: Buffer) => {
          emit(win, { jobId, type: 'stderr', message: data.toString() })
        })
        stream.on('close', (code: number) => {
          const exit = code ?? 1
          emit(win, {
            jobId,
            type: exit === 0 ? 'info' : 'error',
            message: exit === 0 ? '远端命令完成' : `远端退出码 ${exit}`
          })
          emit(win, {
            jobId,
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
