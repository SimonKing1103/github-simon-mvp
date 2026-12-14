import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { AppConfig, ProjectConfig, ServerConfig } from '../../../shared/types'

/** Electron IPC 不能克隆 Vue Proxy，落盘前先转成纯 JSON */
function toPlainConfig(servers: ServerConfig[], projects: ProjectConfig[]): AppConfig {
  return JSON.parse(JSON.stringify({ servers, projects })) as AppConfig
}

export const useAppStore = defineStore('app', () => {
  const servers = ref<ServerConfig[]>([])
  const projects = ref<ProjectConfig[]>([])
  const loaded = ref(false)

  async function load() {
    const config = await window.api.getConfig()
    servers.value = config.servers
    projects.value = config.projects
    loaded.value = true
  }

  async function persist() {
    const config = toPlainConfig(servers.value, projects.value)
    const saved = await window.api.saveConfig(config)
    servers.value = saved.servers
    projects.value = saved.projects
  }

  async function setServers(next: ServerConfig[]) {
    const prev = servers.value
    servers.value = next
    try {
      await persist()
    } catch (err) {
      servers.value = prev
      throw err
    }
  }

  async function setProjects(next: ProjectConfig[]) {
    const prev = projects.value
    projects.value = next
    try {
      await persist()
    } catch (err) {
      projects.value = prev
      throw err
    }
  }

  return {
    servers,
    projects,
    loaded,
    load,
    persist,
    setServers,
    setProjects
  }
})
