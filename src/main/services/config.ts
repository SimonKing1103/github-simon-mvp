import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { AppConfig } from '../../shared/types'

const emptyConfig = (): AppConfig => ({ servers: [], projects: [] })

function configPath(): string {
  const dir = app.getPath('userData')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return join(dir, 'config.json')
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
    return {
      servers: parsed.servers ?? [],
      projects: parsed.projects ?? []
    }
  } catch {
    return emptyConfig()
  }
}

export function saveConfig(config: AppConfig): AppConfig {
  const next: AppConfig = {
    servers: config.servers ?? [],
    projects: config.projects ?? []
  }
  writeFileSync(configPath(), JSON.stringify(next, null, 2), 'utf-8')
  return next
}
