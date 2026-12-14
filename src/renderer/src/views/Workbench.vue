<template>
  <div class="page">
    <h1 class="page-title">工作台</h1>

    <div class="panel" style="margin-bottom: 16px">
      <el-form label-width="96px">
        <el-form-item label="项目">
          <el-select
            v-model="projectId"
            placeholder="选择项目"
            filterable
            style="width: 100%"
            @change="onProjectChange"
          >
            <el-option
              v-for="p in projects"
              :key="p.id"
              :label="`${p.name}（${p.kind === 'frontend' ? '前端' : '后端'}）`"
              :value="p.id"
            />
          </el-select>
        </el-form-item>
      </el-form>

      <div v-if="!projects.length" class="empty-hint">请先在「项目」页添加本地项目</div>
      <p v-else-if="project" class="page-desc" style="margin: 0">
        {{ project.localPath }}
        <span v-if="project.buildCommand"> · 命令 {{ project.buildCommand }}</span>
        <span v-else> · 打包命令自动识别</span>
      </p>
    </div>

    <div class="flow-row">
      <section class="panel">
        <h3 style="margin: 0 0 12px">1. 更新代码</h3>
        <p class="page-desc" style="margin-bottom: 16px">仅执行 git pull，不会打包。</p>
        <el-button type="primary" :disabled="!project" :loading="busy" @click="doPull">
          Git 拉取
        </el-button>
      </section>

      <section class="panel">
        <h3 style="margin: 0 0 12px">2. 本地打包</h3>
        <p class="page-desc" style="margin-bottom: 16px">
          一键打包；完成后会尽量自动填入产物目录。
        </p>
        <el-button type="primary" :disabled="!project" :loading="busy" @click="doBuild">
          开始打包
        </el-button>
      </section>
    </div>

    <section class="panel" style="margin-top: 16px">
      <h3 style="margin: 0 0 12px">3. 上传到服务器</h3>
      <el-form label-width="96px">
        <el-form-item label="本地产物">
          <div class="toolbar" style="margin: 0; width: 100%">
            <el-input
              v-model="localArtifact"
              placeholder="选择要上传的本地目录，如项目下的 dist"
              :disabled="!project"
            />
            <el-button :disabled="!project" @click="pickArtifact">选择</el-button>
          </div>
        </el-form-item>
        <el-form-item label="服务器">
          <el-select
            v-model="serverId"
            placeholder="选择服务器"
            style="width: 100%"
            :disabled="!project"
            @change="onServerChange"
          >
            <el-option
              v-for="s in servers"
              :key="s.id"
              :label="`${s.name}（${s.host}）`"
              :value="s.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="远端路径" :class="{ 'field-error': pathInvalid }">
          <div class="toolbar" style="margin: 0; width: 100%">
            <el-input
              v-model="remotePath"
              placeholder="该项目在此服务器上的部署目录"
              @change="validatePath"
            />
            <el-button :disabled="!serverId" @click="remotePickerVisible = true">浏览</el-button>
            <el-button
              :disabled="!serverId || !remotePath"
              :loading="validating"
              @click="validatePath"
            >
              校验
            </el-button>
          </div>
          <div
            v-if="pathMessage"
            class="error-text"
            :style="{ color: pathInvalid ? 'var(--danger)' : '#059669' }"
          >
            {{ pathMessage }}
          </div>
        </el-form-item>
      </el-form>
      <el-button type="primary" :disabled="!canUpload" :loading="busy" @click="doUpload">
        上传产物
      </el-button>
    </section>

    <RemotePathPicker
      v-model="remotePickerVisible"
      :server-id="serverId"
      :initial-path="remotePath || '/'"
      @select="onPickedRemotePath"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { storeToRefs } from 'pinia'
import { useAppStore } from '../stores/app'
import { useJobStore } from '../stores/job'
import RemotePathPicker from '../components/RemotePathPicker.vue'

const appStore = useAppStore()
const jobStore = useJobStore()
const { projects, servers } = storeToRefs(appStore)

const projectId = ref('')
const serverId = ref('')
const remotePath = ref('')
const localArtifact = ref('')
const pathInvalid = ref(false)
const pathMessage = ref('')
const validating = ref(false)
const busy = ref(false)
const remotePickerVisible = ref(false)

const project = computed(() => projects.value.find((p) => p.id === projectId.value))

const canUpload = computed(
  () =>
    Boolean(project.value && serverId.value && remotePath.value && localArtifact.value.trim()) &&
    !pathInvalid.value &&
    !busy.value
)

function onProjectChange() {
  localArtifact.value = ''
  syncPathFromProject()
}

function syncPathFromProject() {
  if (!project.value || !serverId.value) {
    remotePath.value = ''
    pathInvalid.value = false
    pathMessage.value = ''
    return
  }
  const found = project.value.deployPaths.find((d) => d.serverId === serverId.value)
  remotePath.value = found?.remotePath || ''
  if (!remotePath.value) {
    pathInvalid.value = true
    pathMessage.value = '当前服务器未配置部署路径，请先配置或浏览选择'
  } else {
    void validatePath()
  }
}

function onServerChange() {
  syncPathFromProject()
}

async function pickArtifact() {
  const path = await window.api.selectDirectory()
  if (path) localArtifact.value = path
}

async function validatePath() {
  if (!serverId.value) return
  if (!remotePath.value.trim()) {
    pathInvalid.value = true
    pathMessage.value = '未配置远端路径'
    return
  }
  validating.value = true
  try {
    const result = await window.api.sshValidatePath(serverId.value, remotePath.value.trim())
    pathInvalid.value = !result.ok
    pathMessage.value = result.message
  } catch (err) {
    pathInvalid.value = true
    pathMessage.value = (err as Error).message || '校验失败'
  } finally {
    validating.value = false
  }
}

async function onPickedRemotePath(path: string) {
  remotePath.value = path
  if (project.value && serverId.value) {
    const deployPaths = project.value.deployPaths.filter((d) => d.serverId !== serverId.value)
    deployPaths.push({ serverId: serverId.value, remotePath: path })
    const next = projects.value.map((p) =>
      p.id === project.value!.id ? { ...p, deployPaths } : p
    )
    await appStore.setProjects(next)
  }
  await validatePath()
}

async function doPull() {
  if (!project.value) return
  busy.value = true
  jobStore.clear('all')
  try {
    const result = await window.api.gitPull(project.value.localPath)
    if (result.code === 0) ElMessage.success('代码已更新')
    else ElMessage.error('拉取失败')
  } catch (err) {
    ElMessage.error((err as Error).message || '拉取失败')
  } finally {
    busy.value = false
  }
}

async function doBuild() {
  if (!project.value) return
  busy.value = true
  jobStore.clear('all')
  try {
    const result = await window.api.runBuild({
      localPath: project.value.localPath,
      buildCommand: project.value.buildCommand
    })
    if (result.outputPath) {
      localArtifact.value = result.outputPath
      ElMessage.success(`打包完成，已填入产物：${result.outputPath}`)
    } else {
      ElMessage.success('打包完成，请手动选择本地产物目录')
    }
  } catch (err) {
    ElMessage.error((err as Error).message || '打包失败')
  } finally {
    busy.value = false
  }
}

async function doUpload() {
  if (!project.value || !serverId.value || !localArtifact.value.trim()) return
  await validatePath()
  if (pathInvalid.value) {
    ElMessage.error(pathMessage.value || '远端路径无效')
    return
  }
  busy.value = true
  jobStore.clear('all')
  try {
    await window.api.sshUpload({
      serverId: serverId.value,
      localDir: localArtifact.value.trim(),
      remoteDir: remotePath.value.trim()
    })
    const cmd = project.value.postUploadCommand?.trim()
    if (cmd) {
      await window.api.sshExec({ serverId: serverId.value, command: cmd })
    }
    ElMessage.success('上传完成')
  } catch (err) {
    ElMessage.error((err as Error).message || '上传失败')
  } finally {
    busy.value = false
  }
}
</script>
