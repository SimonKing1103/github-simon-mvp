<template>
  <el-dialog
    :model-value="modelValue"
    title="选择远端目录"
    width="560px"
    @close="emit('update:modelValue', false)"
  >
    <div class="toolbar">
      <el-input v-model="currentPath" placeholder="/ 开头的路径" @keyup.enter="load" />
      <el-button @click="goParent">上级</el-button>
      <el-button type="primary" :loading="loading" @click="load">刷新</el-button>
    </div>
    <el-table
      :data="entries"
      height="320"
      highlight-current-row
      @row-dblclick="onDblClick"
      @current-change="onSelect"
    >
      <el-table-column prop="name" label="名称">
        <template #default="{ row }">
          [{{ row.isDirectory ? '目录' : '文件' }}] {{ row.name }}
        </template>
      </el-table-column>
      <el-table-column prop="path" label="路径" show-overflow-tooltip />
    </el-table>
    <template #footer>
      <el-button @click="emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :disabled="!selectedDir" @click="confirm">
        使用此目录
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type { RemoteEntry } from '../../../shared/types'

const props = defineProps<{
  modelValue: boolean
  serverId: string
  initialPath?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  select: [path: string]
}>()

const currentPath = ref('/')
const entries = ref<RemoteEntry[]>([])
const loading = ref(false)
const selectedDir = ref('')

watch(
  () => props.modelValue,
  async (open) => {
    if (!open) return
    currentPath.value = props.initialPath || '/'
    selectedDir.value = currentPath.value
    await load()
  }
)

async function load() {
  if (!props.serverId) return
  loading.value = true
  try {
    entries.value = await window.api.sshListDir(props.serverId, currentPath.value || '/')
    selectedDir.value = currentPath.value || '/'
  } catch (err) {
    ElMessage.error((err as Error).message || '读取目录失败')
  } finally {
    loading.value = false
  }
}

function goParent() {
  if (!currentPath.value || currentPath.value === '/') return
  const parts = currentPath.value.split('/').filter(Boolean)
  parts.pop()
  currentPath.value = '/' + parts.join('/')
  void load()
}

function onDblClick(row: RemoteEntry) {
  if (!row.isDirectory) return
  currentPath.value = row.path
  void load()
}

function onSelect(row: RemoteEntry | undefined) {
  if (!row) return
  selectedDir.value = row.isDirectory ? row.path : currentPath.value
}

function confirm() {
  emit('select', selectedDir.value || currentPath.value)
  emit('update:modelValue', false)
}
</script>
