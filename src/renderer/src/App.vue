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
      </nav>
    </aside>
    <main class="content">
      <RouterView />
      <JobLog />
    </main>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { useAppStore } from './stores/app'
import { useJobStore } from './stores/job'
import JobLog from './components/JobLog.vue'

const appStore = useAppStore()
const jobStore = useJobStore()
let off: (() => void) | undefined

onMounted(async () => {
  await appStore.load()
  off = window.api.onJobLog((event) => jobStore.append(event))
})

onUnmounted(() => off?.())
</script>
