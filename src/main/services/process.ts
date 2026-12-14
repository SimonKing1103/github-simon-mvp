import { spawn } from 'child_process'
import type { BrowserWindow } from 'electron'
import { randomUUID } from 'crypto'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import type { JobLogEvent } from '../../shared/types'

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
  }
): Promise<{ jobId: string; code: number }> {
  const jobId = randomUUID()
  const { cwd, command, envFile, label } = options

  return new Promise((resolve, reject) => {
    if (!existsSync(cwd)) {
      emit(win, {
        jobId,
        type: 'error',
        message: `目录不存在: ${cwd}`
      })
      emit(win, { jobId, type: 'done', message: '失败', code: 1 })
      reject(new Error(`目录不存在: ${cwd}`))
      return
    }

    emit(win, {
      jobId,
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
          emit(win, { jobId, type: 'info', message: `已加载环境文件: ${envFile}` })
        } catch (err) {
          emit(win, {
            jobId,
            type: 'stderr',
            message: `读取环境文件失败: ${(err as Error).message}`
          })
        }
      } else {
        emit(win, { jobId, type: 'stderr', message: `环境文件不存在: ${envFile}` })
      }
    }

    const child = spawn(command, {
      cwd,
      env,
      shell: true
    })

    child.stdout?.on('data', (buf: Buffer) => {
      emit(win, { jobId, type: 'stdout', message: buf.toString() })
    })
    child.stderr?.on('data', (buf: Buffer) => {
      emit(win, { jobId, type: 'stderr', message: buf.toString() })
    })
    child.on('error', (err) => {
      emit(win, { jobId, type: 'error', message: err.message })
      emit(win, { jobId, type: 'done', message: '失败', code: 1 })
      reject(err)
    })
    child.on('close', (code) => {
      const exit = code ?? 1
      emit(win, {
        jobId,
        type: exit === 0 ? 'info' : 'error',
        message: exit === 0 ? '完成' : `退出码 ${exit}`,
        code: exit
      })
      emit(win, { jobId, type: 'done', message: exit === 0 ? '完成' : '失败', code: exit })
      resolve({ jobId, code: exit })
    })
  })
}

export async function gitPull(win: BrowserWindow | null, localPath: string) {
  return runCommand(win, {
    cwd: localPath,
    command: 'git pull',
    label: 'Git 拉取'
  })
}

export async function runBuild(
  win: BrowserWindow | null,
  options: { localPath: string; buildCommand: string; outputDir: string; envFile?: string }
) {
  const result = await runCommand(win, {
    cwd: options.localPath,
    command: options.buildCommand,
    envFile: options.envFile,
    label: '打包'
  })
  if (result.code !== 0) {
    throw new Error(`打包失败，退出码 ${result.code}`)
  }
  const out = join(options.localPath, options.outputDir)
  if (!existsSync(out)) {
    throw new Error(`产物目录不存在: ${options.outputDir}`)
  }
  return { ...result, outputPath: out }
}
