import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { join } from 'path'
import { loadConfig, saveConfig } from './services/config'
import {
  deleteServerSecret,
  getServerSecret,
  setServerSecret
} from './services/secrets'
import { detectBuildCommand, gitPull, runBuild } from './services/process'
import {
  execRemote,
  listRemoteDir,
  testConnection,
  uploadDir,
  validateRemotePath
} from './services/ssh'
import type { AppConfig, ServerConfig, ServerSecret } from '../shared/types'

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: '部署管理器',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function findServer(serverId: string): { server: ServerConfig; secret: ServerSecret } {
  const config = loadConfig()
  const server = config.servers.find((s) => s.id === serverId)
  if (!server) throw new Error('服务器不存在')
  return { server, secret: getServerSecret(serverId) }
}

function registerIpc(): void {
  ipcMain.handle('config:get', () => loadConfig())
  ipcMain.handle('config:save', (_e, config: AppConfig) => saveConfig(config))

  ipcMain.handle('secrets:get', (_e, serverId: string) => {
    const secret = getServerSecret(serverId)
    return {
      hasPassword: Boolean(secret.password),
      hasPassphrase: Boolean(secret.passphrase)
    }
  })
  ipcMain.handle(
    'secrets:set',
    (_e, serverId: string, secret: ServerSecret) => {
      const current = getServerSecret(serverId)
      setServerSecret(serverId, {
        password:
          secret.password === undefined ? current.password : secret.password || undefined,
        passphrase:
          secret.passphrase === undefined
            ? current.passphrase
            : secret.passphrase || undefined
      })
      return true
    }
  )
  ipcMain.handle('secrets:delete', (_e, serverId: string) => {
    deleteServerSecret(serverId)
    return true
  })

  ipcMain.handle('dialog:selectDirectory', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return null
    return result.filePaths[0]
  })

  ipcMain.handle('dialog:selectFile', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openFile']
    })
    if (result.canceled || !result.filePaths[0]) return null
    return result.filePaths[0]
  })

  ipcMain.handle('git:pull', async (_e, localPath: string) => {
    return gitPull(mainWindow, localPath)
  })

  ipcMain.handle('build:detectCommand', (_e, localPath: string) => {
    return detectBuildCommand(localPath)
  })

  ipcMain.handle(
    'build:run',
    async (
      _e,
      payload: {
        localPath: string
        buildCommand?: string
      }
    ) => {
      return runBuild(mainWindow, payload)
    }
  )

  ipcMain.handle('ssh:test', async (_e, serverId: string) => {
    try {
      const { server, secret } = findServer(serverId)
      return await testConnection(server, secret)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (message === '服务器不存在') {
        throw new Error('服务器配置未保存成功，请重新编辑并保存后再测试')
      }
      throw err instanceof Error ? err : new Error(message || '服务器连接失败')
    }
  })

  ipcMain.handle(
    'ssh:listDir',
    async (_e, serverId: string, remotePath: string) => {
      const { server, secret } = findServer(serverId)
      return listRemoteDir(server, secret, remotePath || '/')
    }
  )

  ipcMain.handle(
    'ssh:validatePath',
    async (_e, serverId: string, remotePath: string) => {
      const { server, secret } = findServer(serverId)
      return validateRemotePath(server, secret, remotePath)
    }
  )

  ipcMain.handle(
    'ssh:upload',
    async (
      _e,
      payload: { serverId: string; localDir: string; remoteDir: string }
    ) => {
      const { server, secret } = findServer(payload.serverId)
      return uploadDir(mainWindow, server, secret, payload.localDir, payload.remoteDir)
    }
  )

  ipcMain.handle(
    'ssh:exec',
    async (_e, payload: { serverId: string; command: string }) => {
      const { server, secret } = findServer(payload.serverId)
      return execRemote(mainWindow, server, secret, payload.command)
    }
  )
}

// 开发态下 stdout 可能已被关闭，IPC 报错时 console.warn 会触发未捕获的 EPIPE
function ignoreBrokenPipe(stream: NodeJS.WriteStream | null | undefined): void {
  stream?.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EPIPE' || err.code === 'ERR_STREAM_DESTROYED') return
    throw err
  })
}
ignoreBrokenPipe(process.stdout)
ignoreBrokenPipe(process.stderr)
process.on('uncaughtException', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EPIPE' || err.code === 'ERR_STREAM_DESTROYED') return
  console.error(err)
})

app.whenReady().then(() => {
  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
