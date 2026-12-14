import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { JobLogEvent } from '../../../shared/types'

export const useJobStore = defineStore('job', () => {
  const lines = ref<JobLogEvent[]>([])
  const running = ref(false)

  function append(event: JobLogEvent) {
    lines.value.push(event)
    if (event.type === 'info' || event.type === 'stdout' || event.type === 'stderr') {
      running.value = true
    }
    if (event.type === 'done' || event.type === 'error') {
      if (event.type === 'done') running.value = false
    }
  }

  function clear() {
    lines.value = []
  }

  return { lines, running, append, clear }
})
