<template>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand">
        部署管理器
        <span>本地打包 · 选服上传</span>
      </div>
      <nav class="nav">
        <RouterLink to="/">工作台</RouterLink>
        <RouterLink to="/servers">服务器</RouterLink>
        <RouterLink to="/projects">项目</RouterLink>
        <RouterLink to="/logs" class="nav-logs">
          运行日志
          <span v-if="running" class="nav-dot" title="进行中" />
        </RouterLink>
      </nav>
    </aside>
    <main class="content">
      <RouterView />
    </main>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useAppStore } from './stores/app'
import { useJobStore } from './stores/job'

const appStore = useAppStore()
const jobStore = useJobStore()
const { running } = storeToRefs(jobStore)
let off: (() => void) | undefined

onMounted(async () => {
  await appStore.load()
  off = window.api.onJobLog((event) => jobStore.append(event))
})

onUnmounted(() => off?.())
</script>
