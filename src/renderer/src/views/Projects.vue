<template>
  <div class="page">
    <h1 class="page-title">项目</h1>
    <p class="page-desc">配置本地项目、打包环境，以及各服务器对应的上传目录。</p>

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
        <el-table-column prop="localPath" label="本地路径" min-width="220" show-overflow-tooltip />
        <el-table-column label="环境数" width="90">
          <template #default="{ row }">{{ row.environments.length }}</template>
        </el-table-column>
        <el-table-column label="操作" width="180" fixed="right">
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
      width="720px"
      destroy-on-close
      top="5vh"
    >
      <el-form label-width="110px">
        <el-form-item label="名称">
          <el-input v-model="form.name" />
        </el-form-item>
        <el-form-item label="类型">
          <el-radio-group v-model="form.kind">
            <el-radio value="frontend">前端</el-radio>
            <el-radio value="backend">后端</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="本地路径">
          <div class="toolbar" style="margin: 0; width: 100%">
            <el-input v-model="form.localPath" placeholder="项目根目录" />
            <el-button @click="pickLocal">选择</el-button>
          </div>
        </el-form-item>
        <el-form-item label="上传后命令">
          <el-input
            v-model="form.postUploadCommand"
            placeholder="可选，如 pm2 restart app（后端停启）"
          />
        </el-form-item>

        <el-divider content-position="left">打包环境</el-divider>
        <div class="toolbar">
          <el-button @click="addEnv">添加环境</el-button>
        </div>
        <div v-for="(env, idx) in form.environments" :key="env.id" class="panel" style="margin-bottom: 12px">
          <div class="toolbar" style="justify-content: space-between">
            <strong>环境 {{ idx + 1 }}</strong>
            <el-button link type="danger" @click="form.environments.splice(idx, 1)">删除</el-button>
          </div>
          <el-form-item label="环境名">
            <el-input v-model="env.name" placeholder="test / uat / prod" />
          </el-form-item>
          <el-form-item label="打包命令">
            <el-input v-model="env.buildCommand" placeholder="pnpm build:test" />
          </el-form-item>
          <el-form-item label="产物目录">
            <el-input v-model="env.outputDir" placeholder="dist" />
          </el-form-item>
          <el-form-item label="环境文件">
            <el-input v-model="env.envFile" placeholder="可选，如 .env.production" />
          </el-form-item>
        </div>

        <el-divider content-position="left">服务器部署路径</el-divider>
        <div v-if="!servers.length" class="empty-hint">请先在「服务器」页添加主机</div>
        <div v-for="server in servers" :key="server.id" class="toolbar" style="align-items: flex-start">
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
import type { BuildEnvironment, ProjectConfig, ProjectKind } from '../../../shared/types'

const appStore = useAppStore()
const { projects, servers } = storeToRefs(appStore)

const visible = ref(false)
const saving = ref(false)
const editingId = ref<string | null>(null)
const pickerVisible = ref(false)
const pickerServerId = ref('')
const pathMap = reactive<Record<string, string>>({})

const form = reactive({
  name: '',
  kind: 'frontend' as ProjectKind,
  localPath: '',
  postUploadCommand: '',
  environments: [] as BuildEnvironment[]
})

function newEnv(): BuildEnvironment {
  return {
    id: crypto.randomUUID(),
    name: '',
    buildCommand: '',
    outputDir: 'dist',
    envFile: ''
  }
}

function resetForm() {
  form.name = ''
  form.kind = 'frontend'
  form.localPath = ''
  form.postUploadCommand = ''
  form.environments = [newEnv()]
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
  form.postUploadCommand = row.postUploadCommand || ''
  form.environments = row.environments.map((e) => ({ ...e }))
  Object.keys(pathMap).forEach((k) => delete pathMap[k])
  for (const d of row.deployPaths) pathMap[d.serverId] = d.remotePath
  visible.value = true
}

function addEnv() {
  form.environments.push(newEnv())
}

async function pickLocal() {
  const path = await window.api.selectDirectory()
  if (path) form.localPath = path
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
  if (!form.environments.length || form.environments.some((e) => !e.name || !e.buildCommand || !e.outputDir)) {
    ElMessage.warning('请完整填写打包环境（名称、命令、产物目录）')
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
      postUploadCommand: form.postUploadCommand.trim() || undefined,
      environments: form.environments.map((e) => ({
        ...e,
        name: e.name.trim(),
        buildCommand: e.buildCommand.trim(),
        outputDir: e.outputDir.trim(),
        envFile: e.envFile?.trim() || undefined
      })),
      deployPaths
    }

    const list = projects.value.slice()
    const idx = list.findIndex((p) => p.id === id)
    if (idx >= 0) list[idx] = next
    else list.push(next)
    await appStore.setProjects(list)
    ElMessage.success('已保存')
    visible.value = false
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
