export type AuthType = 'password' | 'privateKey'

export interface ServerConfig {
  id: string
  name: string
  host: string
  port: number
  username: string
  authType: AuthType
  privateKeyPath?: string
}

export interface BuildEnvironment {
  id: string
  name: string
  buildCommand: string
  outputDir: string
  envFile?: string
}

export interface DeployPath {
  serverId: string
  remotePath: string
}

export type ProjectKind = 'frontend' | 'backend'

export interface ProjectConfig {
  id: string
  name: string
  localPath: string
  kind: ProjectKind
  environments: BuildEnvironment[]
  deployPaths: DeployPath[]
  postUploadCommand?: string
}

export interface AppConfig {
  servers: ServerConfig[]
  projects: ProjectConfig[]
}

export interface ServerSecret {
  password?: string
  passphrase?: string
}

export interface SecretsMap {
  [serverId: string]: ServerSecret
}

export interface RemoteEntry {
  name: string
  path: string
  isDirectory: boolean
}

export interface JobLogEvent {
  jobId: string
  type: 'stdout' | 'stderr' | 'info' | 'error' | 'done'
  message: string
  code?: number
}

export interface PathValidationResult {
  ok: boolean
  message: string
}
