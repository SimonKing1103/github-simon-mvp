import { spawn } from 'child_process'
import type { BrowserWindow } from 'electron'
import { randomUUID } from 'crypto'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import type { JobLogCategory, JobLogEvent } from '../../shared/types'

/** 根据锁文件推断默认打包命令 */
export function detectBuildCommand(localPath: string): string {
  if (existsSync(join(localPath, 'pnpm-lock.yaml'))) return 'pnpm build'
  if (existsSync(join(localPath, 'yarn.lock'))) return 'yarn build'
  if (existsSync(join(localPath, 'bun.lockb')) || existsSync(join(localPath, 'bun.lock'))) {
    return 'bun run build'
  }
  return 'npm run build'
}

function emit(win: BrowserWindow | null, event: JobLogEvent): void {
  win?.webContents.send('job:log', event)
}

export function runCommand(
  win: BrowserWindow | null,
  options: {
    cwd: string
    command: string
    envFile?: string
    label?: string
    category: JobLogCategory
  }
): Promise<{ jobId: string; code: number }> {
  const jobId = randomUUID()
  const { cwd, command, envFile, label, category } = options
  const base = { jobId, category }

  return new Promise((resolve, reject) => {
    if (!existsSync(cwd)) {
      emit(win, { ...base, type: 'error', message: `目录不存在: ${cwd}` })
      emit(win, { ...base, type: 'done', message: '失败', code: 1 })
      reject(new Error(`目录不存在: ${cwd}`))
      return
    }

    emit(win, {
      ...base,
      type: 'info',
      message: `${label ?? '执行'}: ${command}`
    })

    const env = { ...process.env }
    if (envFile) {
      const full = join(cwd, envFile)
      if (existsSync(full)) {
        try {
          const content = readFileSync(full, 'utf-8')
          for (const line of content.split(/\r?\n/)) {
            const trimmed = line.trim()
            if (!trimmed || trimmed.startsWith('#')) continue
            const idx = trimmed.indexOf('=')
            if (idx <= 0) continue
            const key = trimmed.slice(0, idx).trim()
            let value = trimmed.slice(idx + 1).trim()
            if (
              (value.startsWith('"') && value.endsWith('"')) ||
              (value.startsWith("'") && value.endsWith("'"))
            ) {
              value = value.slice(1, -1)
            }
            env[key] = value
          }
          emit(win, { ...base, type: 'info', message: `已加载环境文件: ${envFile}` })
        } catch (err) {
          emit(win, {
            ...base,
            type: 'stderr',
            message: `读取环境文件失败: ${(err as Error).message}`
          })
        }
      } else {
        emit(win, { ...base, type: 'stderr', message: `环境文件不存在: ${envFile}` })
      }
    }

    const child = spawn(command, {
      cwd,
      env,
      shell: true
    })

    child.stdout?.on('data', (buf: Buffer) => {
      emit(win, { ...base, type: 'stdout', message: buf.toString() })
    })
    child.stderr?.on('data', (buf: Buffer) => {
      emit(win, { ...base, type: 'stderr', message: buf.toString() })
    })
    child.on('error', (err) => {
      emit(win, { ...base, type: 'error', message: err.message })
      emit(win, { ...base, type: 'done', message: '失败', code: 1 })
      reject(err)
    })
    child.on('close', (code) => {
      const exit = code ?? 1
      emit(win, {
        ...base,
        type: exit === 0 ? 'info' : 'error',
        message: exit === 0 ? '完成' : `退出码 ${exit}`,
        code: exit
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
}

export async function gitPull(win: BrowserWindow | null, localPath: string) {
  return runCommand(win, {
    cwd: localPath,
    command: 'git pull',
    label: 'Git 拉取',
    category: 'git'
  })
}

const OUTPUT_CANDIDATES = ['dist', 'build', 'out', '.output', 'release']

function findOutputDir(localPath: string): string {
  for (const name of OUTPUT_CANDIDATES) {
    const full = join(localPath, name)
    if (existsSync(full)) return full
  }
  return ''
}

export async function runBuild(
  win: BrowserWindow | null,
  options: { localPath: string; buildCommand?: string }
) {
  const command =
    options.buildCommand?.trim() || detectBuildCommand(options.localPath)
  const result = await runCommand(win, {
    cwd: options.localPath,
    command,
    label: '打包',
    category: 'build'
  })
  if (result.code !== 0) {
    throw new Error(`打包失败，退出码 ${result.code}`)
  }
  const outputPath = findOutputDir(options.localPath)
  if (outputPath) {
    emit(win, {
      jobId: result.jobId,
      category: 'build',
      type: 'info',
      message: `检测到产物目录: ${outputPath}`
    })
  } else {
    emit(win, {
      jobId: result.jobId,
      category: 'build',
      type: 'info',
      message: '未自动找到产物目录，请在上传时手动选择'
    })
  }
  return { ...result, outputPath, buildCommand: command }
}
