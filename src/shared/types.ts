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

/** @deprecated 旧版多环境配置，加载时会迁移到项目级字段 */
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
  /** 打包命令；留空则按包管理器自动推断 */
  buildCommand?: string
  deployPaths: DeployPath[]
  postUploadCommand?: string
  /** 旧数据兼容，持久化时会去掉 */
  outputDir?: string
  environments?: BuildEnvironment[]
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

export type JobLogCategory = 'git' | 'build' | 'upload' | 'exec'

export interface JobLogEvent {
  jobId: string
  category: JobLogCategory
  type: 'stdout' | 'stderr' | 'info' | 'error' | 'done'
  message: string
  code?: number
}

export interface PathValidationResult {
  ok: boolean
  message: string
}
