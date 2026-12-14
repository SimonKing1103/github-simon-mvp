<template>
  <div class="page">
    <h1 class="page-title">项目</h1>
    <p class="page-desc">选好本地项目目录即可；产物目录在工作台上传时再选。</p>

    <div class="panel">
      <div class="toolbar">
        <el-button type="primary" @click="openCreate">添加项目</el-button>
      </div>

      <el-table :data="projects" empty-text="还没有项目">
        <el-table-column prop="name" label="名称" min-width="120" />
        <el-table-column prop="kind" label="类型" width="100">
          <template #default="{ row }">
            {{ row.kind === 'frontend' ? '前端' : '后端' }}
          </template>
        </el-table-column>
        <el-table-column prop="localPath" label="本地路径" min-width="240" show-overflow-tooltip />
        <el-table-column label="操作" width="160" fixed="right">
          <template #default="{ row }">
            <el-button link @click="openEdit(row)">编辑</el-button>
            <el-button link type="danger" @click="remove(row.id)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog
      v-model="visible"
      :title="editingId ? '编辑项目' : '添加项目'"
      width="560px"
      destroy-on-close
      top="8vh"
    >
      <el-form label-width="110px">
        <el-form-item label="名称">
          <el-input v-model="form.name" placeholder="如 质量管理系统" />
        </el-form-item>
        <el-form-item label="类型">
          <el-radio-group v-model="form.kind">
            <el-radio value="frontend">前端</el-radio>
            <el-radio value="backend">后端</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="本地路径">
          <div class="toolbar" style="margin: 0; width: 100%">
            <el-input v-model="form.localPath" placeholder="项目根目录" @change="refreshDetected" />
            <el-button @click="pickLocal">选择</el-button>
          </div>
        </el-form-item>

        <el-collapse>
          <el-collapse-item title="高级选项（一般不用改）" name="advanced">
            <el-form-item label="打包命令">
              <el-input
                v-model="form.buildCommand"
                :placeholder="detectedCommand || '自动识别，如 pnpm build'"
              />
              <div class="form-hint">
                留空则自动识别：{{ detectedCommand || '选择本地路径后显示' }}
              </div>
            </el-form-item>
            <el-form-item label="上传后命令">
              <el-input
                v-model="form.postUploadCommand"
                placeholder="可选，如 pm2 restart app"
              />
            </el-form-item>
          </el-collapse-item>
        </el-collapse>

        <el-divider content-position="left">服务器部署路径</el-divider>
        <div v-if="!servers.length" class="empty-hint">请先在「服务器」页添加主机</div>
        <div
          v-for="server in servers"
          :key="server.id"
          class="toolbar"
          style="align-items: flex-start"
        >
          <div style="width: 140px; padding-top: 8px">{{ server.name }}</div>
          <div style="flex: 1">
            <el-input
              v-model="pathMap[server.id]"
              :placeholder="`部署到 ${server.name} 的目录`"
            />
          </div>
          <el-button @click="openPicker(server.id)">浏览</el-button>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="visible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>

    <RemotePathPicker
      v-model="pickerVisible"
      :server-id="pickerServerId"
      :initial-path="pathMap[pickerServerId] || '/'"
      @select="onPickedPath"
    />
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { storeToRefs } from 'pinia'
import { useAppStore } from '../stores/app'
import RemotePathPicker from '../components/RemotePathPicker.vue'
import type { ProjectConfig, ProjectKind } from '../../../shared/types'

const appStore = useAppStore()
const { projects, servers } = storeToRefs(appStore)

const visible = ref(false)
const saving = ref(false)
const editingId = ref<string | null>(null)
const pickerVisible = ref(false)
const pickerServerId = ref('')
const pathMap = reactive<Record<string, string>>({})
const detectedCommand = ref('')

const form = reactive({
  name: '',
  kind: 'frontend' as ProjectKind,
  localPath: '',
  buildCommand: '',
  postUploadCommand: ''
})

function resetForm() {
  form.name = ''
  form.kind = 'frontend'
  form.localPath = ''
  form.buildCommand = ''
  form.postUploadCommand = ''
  detectedCommand.value = ''
  Object.keys(pathMap).forEach((k) => delete pathMap[k])
}

function openCreate() {
  editingId.value = null
  resetForm()
  visible.value = true
}

function openEdit(row: ProjectConfig) {
  editingId.value = row.id
  form.name = row.name
  form.kind = row.kind
  form.localPath = row.localPath
  form.buildCommand = row.buildCommand || ''
  form.postUploadCommand = row.postUploadCommand || ''
  Object.keys(pathMap).forEach((k) => delete pathMap[k])
  for (const d of row.deployPaths) pathMap[d.serverId] = d.remotePath
  visible.value = true
  void refreshDetected()
}

async function refreshDetected() {
  if (!form.localPath.trim()) {
    detectedCommand.value = ''
    return
  }
  try {
    detectedCommand.value = await window.api.detectBuildCommand(form.localPath.trim())
  } catch {
    detectedCommand.value = 'npm run build'
  }
}

async function pickLocal() {
  const path = await window.api.selectDirectory()
  if (path) {
    form.localPath = path
    await refreshDetected()
  }
}

function openPicker(serverId: string) {
  pickerServerId.value = serverId
  pickerVisible.value = true
}

function onPickedPath(path: string) {
  pathMap[pickerServerId.value] = path
}

async function save() {
  if (!form.name.trim() || !form.localPath.trim()) {
    ElMessage.warning('请填写名称和本地路径')
    return
  }
  saving.value = true
  try {
    const id = editingId.value ?? crypto.randomUUID()
    const deployPaths = Object.entries(pathMap)
      .filter(([, remotePath]) => remotePath?.trim())
      .map(([serverId, remotePath]) => ({ serverId, remotePath: remotePath.trim() }))

    const next: ProjectConfig = {
      id,
      name: form.name.trim(),
      kind: form.kind,
      localPath: form.localPath.trim(),
      buildCommand: form.buildCommand.trim() || undefined,
      postUploadCommand: form.postUploadCommand.trim() || undefined,
      deployPaths
    }

    const list = projects.value.map((p) => ({ ...p }))
    const idx = list.findIndex((p) => p.id === id)
    if (idx >= 0) list[idx] = next
    else list.push(next)
    await appStore.setProjects(list)
    ElMessage.success('已保存')
    visible.value = false
  } catch (err) {
    ElMessage.error((err as Error).message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function remove(id: string) {
  await ElMessageBox.confirm('确定删除该项目配置？', '确认', { type: 'warning' })
  await appStore.setProjects(projects.value.filter((p) => p.id !== id))
  ElMessage.success('已删除')
}
</script>
