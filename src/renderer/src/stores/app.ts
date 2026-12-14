import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { AppConfig, ProjectConfig, ServerConfig } from '../../../shared/types'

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
    const config: AppConfig = {
      servers: servers.value,
      projects: projects.value
    }
    const saved = await window.api.saveConfig(config)
    servers.value = saved.servers
    projects.value = saved.projects
  }

  async function setServers(next: ServerConfig[]) {
    servers.value = next
    await persist()
  }

  async function setProjects(next: ProjectConfig[]) {
    projects.value = next
    await persist()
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
