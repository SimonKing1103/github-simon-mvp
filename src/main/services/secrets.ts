import { app, safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { SecretsMap, ServerSecret } from '../../shared/types'

function secretsPath(): string {
  const dir = app.getPath('userData')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return join(dir, 'secrets.json')
}

function encode(value: string): string {
  if (safeStorage.isEncryptionAvailable()) {
    return safeStorage.encryptString(value).toString('base64')
  }
  return Buffer.from(value, 'utf-8').toString('base64')
}

function decode(value: string): string {
  if (safeStorage.isEncryptionAvailable()) {
    return safeStorage.decryptString(Buffer.from(value, 'base64'))
  }
  return Buffer.from(value, 'base64').toString('utf-8')
}

function loadRaw(): Record<string, { password?: string; passphrase?: string }> {
  const path = secretsPath()
  if (!existsSync(path)) return {}
  try {
    return JSON.parse(readFileSync(path, 'utf-8'))
  } catch {
    return {}
  }
}

export function loadSecrets(): SecretsMap {
  const raw = loadRaw()
  const result: SecretsMap = {}
  for (const [id, secret] of Object.entries(raw)) {
    result[id] = {
      password: secret.password ? decode(secret.password) : undefined,
      passphrase: secret.passphrase ? decode(secret.passphrase) : undefined
    }
  }
  return result
}

export function getServerSecret(serverId: string): ServerSecret {
  return loadSecrets()[serverId] ?? {}
}

export function setServerSecret(serverId: string, secret: ServerSecret): void {
  const raw = loadRaw()
  raw[serverId] = {
    password: secret.password ? encode(secret.password) : undefined,
    passphrase: secret.passphrase ? encode(secret.passphrase) : undefined
  }
  writeFileSync(secretsPath(), JSON.stringify(raw, null, 2), 'utf-8')
}

export function deleteServerSecret(serverId: string): void {
  const raw = loadRaw()
  delete raw[serverId]
  writeFileSync(secretsPath(), JSON.stringify(raw, null, 2), 'utf-8')
}
