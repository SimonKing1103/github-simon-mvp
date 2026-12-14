<template>
  <div class="page">
    <h1 class="page-title">服务器</h1>
    <p class="page-desc">配置可部署的 SSH 主机，凭证仅保存在本机。</p>

    <div class="panel">
      <div class="toolbar">
        <el-button type="primary" @click="openCreate">添加服务器</el-button>
      </div>

      <el-table :data="servers" empty-text="还没有服务器">
        <el-table-column prop="name" label="名称" min-width="120" />
        <el-table-column label="地址" min-width="160">
          <template #default="{ row }">
            {{ row.host }}:{{ row.port }}
          </template>
        </el-table-column>
        <el-table-column prop="username" label="用户名" width="100" />
        <el-table-column prop="authType" label="认证" width="90">
          <template #default="{ row }">
            {{ row.authType === 'password' ? '密码' : '私钥' }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="220" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="test(row.id)">测试连接</el-button>
            <el-button link @click="openEdit(row)">编辑</el-button>
            <el-button link type="danger" @click="remove(row.id)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog
      v-model="visible"
      :title="editingId ? '编辑服务器' : '添加服务器'"
      width="520px"
      destroy-on-close
    >
      <el-form label-width="96px">
        <el-form-item label="名称">
          <el-input v-model="form.name" placeholder="如 测试机" />
        </el-form-item>
        <el-form-item label="主机">
          <el-input v-model="form.host" placeholder="IP 或域名" />
        </el-form-item>
        <el-form-item label="端口">
          <el-input-number v-model="form.port" :min="1" :max="65535" />
        </el-form-item>
        <el-form-item label="用户名">
          <el-input v-model="form.username" />
        </el-form-item>
        <el-form-item label="认证方式">
          <el-radio-group v-model="form.authType">
            <el-radio value="password">密码</el-radio>
            <el-radio value="privateKey">私钥</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="form.authType === 'password'" label="密码">
          <el-input
            v-model="form.password"
            type="password"
            show-password
            :placeholder="secretMeta.hasPassword ? '已保存，留空则不修改' : 'SSH 密码'"
          />
        </el-form-item>
        <template v-else>
          <el-form-item label="私钥路径">
            <div class="toolbar" style="margin: 0; width: 100%">
              <el-input v-model="form.privateKeyPath" placeholder="~/.ssh/id_rsa" />
              <el-button @click="pickKey">选择</el-button>
            </div>
          </el-form-item>
          <el-form-item label="口令">
            <el-input
              v-model="form.passphrase"
              type="password"
              show-password
              :placeholder="secretMeta.hasPassphrase ? '已保存，留空则不修改' : '可选'"
            />
          </el-form-item>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="visible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { storeToRefs } from 'pinia'
import { useAppStore } from '../stores/app'
import type { AuthType, ServerConfig } from '../../../shared/types'

const appStore = useAppStore()
const { servers } = storeToRefs(appStore)

const visible = ref(false)
const saving = ref(false)
const editingId = ref<string | null>(null)
const secretMeta = reactive({ hasPassword: false, hasPassphrase: false })

const form = reactive({
  name: '',
  host: '',
  port: 22,
  username: '',
  authType: 'password' as AuthType,
  privateKeyPath: '',
  password: '',
  passphrase: ''
})

function resetForm() {
  form.name = ''
  form.host = ''
  form.port = 22
  form.username = ''
  form.authType = 'password'
  form.privateKeyPath = ''
  form.password = ''
  form.passphrase = ''
  secretMeta.hasPassword = false
  secretMeta.hasPassphrase = false
}

function openCreate() {
  editingId.value = null
  resetForm()
  visible.value = true
}

async function openEdit(row: ServerConfig) {
  editingId.value = row.id
  form.name = row.name
  form.host = row.host
  form.port = row.port
  form.username = row.username
  form.authType = row.authType
  form.privateKeyPath = row.privateKeyPath || ''
  form.password = ''
  form.passphrase = ''
  const meta = await window.api.getSecretMeta(row.id)
  secretMeta.hasPassword = meta.hasPassword
  secretMeta.hasPassphrase = meta.hasPassphrase
  visible.value = true
}

async function pickKey() {
  const path = await window.api.selectFile()
  if (path) form.privateKeyPath = path
}

async function save() {
  if (!form.name.trim() || !form.host.trim() || !form.username.trim()) {
    ElMessage.warning('请填写名称、主机和用户名')
    return
  }
  if (form.host.includes('@')) {
    ElMessage.warning('主机请只填 IP 或域名，用户名请单独填写')
    return
  }
  if (form.authType === 'password' && !editingId.value && !form.password) {
    ElMessage.warning('请填写 SSH 密码')
    return
  }
  if (form.authType === 'privateKey' && !form.privateKeyPath.trim()) {
    ElMessage.warning('请填写私钥路径')
    return
  }
  saving.value = true
  try {
    const id = editingId.value ?? crypto.randomUUID()
    const next: ServerConfig = {
      id,
      name: form.name.trim(),
      host: form.host.trim(),
      port: form.port || 22,
      username: form.username.trim(),
      authType: form.authType,
      privateKeyPath:
        form.authType === 'privateKey' ? form.privateKeyPath.trim() : undefined
    }
    const list = servers.value.map((s) => ({ ...s }))
    const idx = list.findIndex((s) => s.id === id)
    if (idx >= 0) list[idx] = next
    else list.push(next)
    await appStore.setServers(list)

    const secretPayload: { password?: string; passphrase?: string } = {}
    if (form.authType === 'password') {
      if (form.password) secretPayload.password = form.password
      else if (!editingId.value) secretPayload.password = ''
    } else if (form.passphrase) {
      secretPayload.passphrase = form.passphrase
    }
    if (Object.keys(secretPayload).length) {
      await window.api.setSecret(id, secretPayload)
    }

    ElMessage.success('已保存')
    visible.value = false
  } catch (err) {
    ElMessage.error((err as Error).message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function remove(id: string) {
  await ElMessageBox.confirm('确定删除该服务器？相关项目部署路径也会失效。', '确认', {
    type: 'warning'
  })
  await appStore.setServers(servers.value.filter((s) => s.id !== id))
  const projects = appStore.projects.map((p) => ({
    ...p,
    deployPaths: p.deployPaths.filter((d) => d.serverId !== id)
  }))
  await appStore.setProjects(projects)
  await window.api.deleteSecret(id)
  ElMessage.success('已删除')
}

function shortError(err: unknown): string {
  const raw = (err as Error)?.message || String(err) || '连接失败'
  return raw.replace(/^Error invoking remote method '[^']+':\s*/i, '').replace(/^Error:\s*/i, '')
}

async function test(id: string) {
  try {
    const msg = await window.api.sshTest(id)
    ElMessage.success(msg)
  } catch (err) {
    ElMessage.error(shortError(err))
  }
}
</script>
