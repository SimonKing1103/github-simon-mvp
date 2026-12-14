<template>
  <section class="log-panel">
    <div class="log-header">
      <span>运行日志 {{ running ? '· 进行中' : '' }}</span>
      <el-button link type="primary" @click="jobStore.clear()">清空</el-button>
    </div>
    <div ref="bodyRef" class="log-body">
      <div
        v-for="(line, idx) in lines"
        :key="idx"
        class="log-line"
        :class="line.type"
      >{{ line.message }}</div>
      <div v-if="!lines.length" class="empty-hint" style="color:#9ca3af">暂无日志</div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useJobStore } from '../stores/job'

const jobStore = useJobStore()
const { lines, running } = storeToRefs(jobStore)
const bodyRef = ref<HTMLElement | null>(null)

watch(
  () => lines.value.length,
  async () => {
    await nextTick()
    if (bodyRef.value) bodyRef.value.scrollTop = bodyRef.value.scrollHeight
  }
)
</script>
