import type { DeployApi } from './index'

declare global {
  interface Window {
    api: DeployApi
  }
}

export {}
