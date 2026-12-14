import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppConfig,
  JobLogEvent,
  PathValidationResult,
  RemoteEntry,
  ServerSecret
} from '../shared/types'

const api = {
  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke('config:get'),
  saveConfig: (config: AppConfig): Promise<AppConfig> =>
    ipcRenderer.invoke('config:save', config),

  getSecretMeta: (
    serverId: string
  ): Promise<{ hasPassword: boolean; hasPassphrase: boolean }> =>
    ipcRenderer.invoke('secrets:get', serverId),
  setSecret: (serverId: string, secret: ServerSecret): Promise<boolean> =>
    ipcRenderer.invoke('secrets:set', serverId, secret),
  deleteSecret: (serverId: string): Promise<boolean> =>
    ipcRenderer.invoke('secrets:delete', serverId),

  selectDirectory: (): Promise<string | null> =>
    ipcRenderer.invoke('dialog:selectDirectory'),
  selectFile: (): Promise<string | null> => ipcRenderer.invoke('dialog:selectFile'),

  gitPull: (localPath: string): Promise<{ jobId: string; code: number }> =>
    ipcRenderer.invoke('git:pull', localPath),
  detectBuildCommand: (localPath: string): Promise<string> =>
    ipcRenderer.invoke('build:detectCommand', localPath),
  runBuild: (payload: {
    localPath: string
    buildCommand?: string
  }): Promise<{ jobId: string; code: number; outputPath: string; buildCommand: string }> =>
    ipcRenderer.invoke('build:run', payload),

  sshTest: (serverId: string): Promise<string> =>
    ipcRenderer.invoke('ssh:test', serverId),
  sshListDir: (serverId: string, remotePath: string): Promise<RemoteEntry[]> =>
    ipcRenderer.invoke('ssh:listDir', serverId, remotePath),
  sshValidatePath: (
    serverId: string,
    remotePath: string
  ): Promise<PathValidationResult> =>
    ipcRenderer.invoke('ssh:validatePath', serverId, remotePath),
  sshUpload: (payload: {
    serverId: string
    localDir: string
    remoteDir: string
  }): Promise<{ jobId: string }> => ipcRenderer.invoke('ssh:upload', payload),
  sshExec: (payload: {
    serverId: string
    command: string
  }): Promise<{ jobId: string; code: number }> =>
    ipcRenderer.invoke('ssh:exec', payload),

  onJobLog: (handler: (event: JobLogEvent) => void): (() => void) => {
    const listener = (_: Electron.IpcRendererEvent, event: JobLogEvent) =>
      handler(event)
    ipcRenderer.on('job:log', listener)
    return () => ipcRenderer.removeListener('job:log', listener)
  }
}

contextBridge.exposeInMainWorld('api', api)

export type DeployApi = typeof api
