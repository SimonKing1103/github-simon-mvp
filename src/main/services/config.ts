import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { AppConfig, ProjectConfig } from '../../shared/types'

const emptyConfig = (): AppConfig => ({ servers: [], projects: [] })

function configPath(): string {
  const dir = app.getPath('userData')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return join(dir, 'config.json')
}

/** 把旧版 environments / outputDir 收敛成精简项目配置 */
export function normalizeProject(raw: ProjectConfig): ProjectConfig {
  const legacy = raw.environments?.[0]
  const {
    environments: _env,
    outputDir: _out,
    ...rest
  } = raw
  return {
    ...rest,
    buildCommand: (raw.buildCommand || legacy?.buildCommand || '').trim() || undefined,
    deployPaths: raw.deployPaths ?? [],
    postUploadCommand: raw.postUploadCommand?.trim() || undefined
  }
}

function normalizeConfig(parsed: AppConfig): AppConfig {
  return {
    servers: parsed.servers ?? [],
    projects: (parsed.projects ?? []).map(normalizeProject)
  }
}

export function loadConfig(): AppConfig {
  const path = configPath()
  if (!existsSync(path)) {
    const cfg = emptyConfig()
    writeFileSync(path, JSON.stringify(cfg, null, 2), 'utf-8')
    return cfg
  }
  try {
    const raw = readFileSync(path, 'utf-8')
    const parsed = JSON.parse(raw) as AppConfig
    return normalizeConfig(parsed)
  } catch {
    return emptyConfig()
  }
}

export function saveConfig(config: AppConfig): AppConfig {
  const next = normalizeConfig({
    servers: config.servers ?? [],
    projects: config.projects ?? []
  })
  writeFileSync(configPath(), JSON.stringify(next, null, 2), 'utf-8')
  return next
}
