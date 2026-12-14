import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { JobLogCategory, JobLogEvent } from '../../../shared/types'

export type LogTab = 'all' | JobLogCategory

export const LOG_TABS: { key: LogTab; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'git', label: 'Git 拉取' },
  { key: 'build', label: '本地打包' },
  { key: 'upload', label: '上传' },
  { key: 'exec', label: '远端执行' }
]

export const useJobStore = defineStore('job', () => {
  const lines = ref<JobLogEvent[]>([])
  const running = ref(false)
  const activeTab = ref<LogTab>('all')

  const filteredLines = computed(() => {
    if (activeTab.value === 'all') return lines.value
    return lines.value.filter((line) => line.category === activeTab.value)
  })

  const tabCounts = computed(() => {
    const counts: Record<LogTab, number> = {
      all: lines.value.length,
      git: 0,
      build: 0,
      upload: 0,
      exec: 0
    }
    for (const line of lines.value) {
      counts[line.category] += 1
    }
    return counts
  })

  function append(event: JobLogEvent) {
    lines.value.push(event)
    if (event.type === 'info' || event.type === 'stdout' || event.type === 'stderr') {
      running.value = true
    }
    if (event.type === 'done') {
      running.value = false
    }
  }

  function clear(tab: LogTab = activeTab.value) {
    if (tab === 'all') {
      lines.value = []
      return
    }
    lines.value = lines.value.filter((line) => line.category !== tab)
  }

  return {
    lines,
    filteredLines,
    tabCounts,
    running,
    activeTab,
    append,
    clear
  }
})
