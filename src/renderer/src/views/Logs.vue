<template>
  <div class="page logs-page">
    <div class="logs-toolbar">
      <div>
        <h1 class="page-title">运行日志</h1>
        <p class="page-desc" style="margin-bottom: 0">
          {{ running ? '任务进行中…' : '查看 Git、打包、上传与远端执行输出' }}
        </p>
      </div>
      <el-button @click="jobStore.clear()">清空当前</el-button>
    </div>

    <section class="log-panel log-panel--page">
      <el-tabs v-model="activeTab" class="log-tabs">
        <el-tab-pane
          v-for="tab in LOG_TABS"
          :key="tab.key"
          :name="tab.key"
          :label="tabLabel(tab)"
        />
      </el-tabs>

      <div ref="bodyRef" class="log-body">
        <div
          v-for="(line, idx) in filteredLines"
          :key="idx"
          class="log-line"
          :class="line.type"
        >
          <span v-if="activeTab === 'all'" class="log-tag">{{ categoryLabel(line.category) }}</span>{{ line.message }}
        </div>
        <div v-if="!filteredLines.length" class="empty-hint" style="color: #9ca3af">
          暂无日志
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { LOG_TABS, useJobStore, type LogTab } from '../stores/job'
import type { JobLogCategory } from '../../../shared/types'

const jobStore = useJobStore()
const { filteredLines, tabCounts, running, activeTab } = storeToRefs(jobStore)
const bodyRef = ref<HTMLElement | null>(null)

const categoryNames: Record<JobLogCategory, string> = {
  git: 'Git',
  build: '打包',
  upload: '上传',
  exec: '远端'
}

function categoryLabel(category: JobLogCategory): string {
  return categoryNames[category]
}

function tabLabel(tab: { key: LogTab; label: string }): string {
  const count = tabCounts.value[tab.key]
  return count ? `${tab.label} (${count})` : tab.label
}

watch(
  () => filteredLines.value.length,
  async () => {
    await nextTick()
    if (bodyRef.value) bodyRef.value.scrollTop = bodyRef.value.scrollHeight
  }
)
</script>
