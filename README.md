# 部署管理器

本地桌面端工具：配置 SSH 服务器与本地项目，一键拉取 / 打包 / 上传产物。

## 功能

- 多服务器 SSH（密码 / 私钥），凭证仅存本机
- 项目只配本地路径；打包命令按 pnpm / yarn / npm / bun 自动识别
- Git 拉取与打包相互独立
- 按「项目 × 服务器」配置远端路径；切换服务器后路径无效会标红并禁止上传
- 可连接服务器浏览远端目录
- 可选上传后远端命令（如 `pm2 restart`）
- 运行日志按 Git / 打包 / 上传 / 远端分 Tab 查看

## 开发

```bash
cd /Users/simon/wwzh/github-simon-mvp
# 若 Electron 二进制下载超时，可先导出镜像：
# export ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
npm install
npm run electron:dev
```

## 使用流程

1. **服务器**：添加主机并测试连接  
2. **项目**：选本地目录（命令一般不用填）并配置各服务器部署路径  
3. **工作台**：选项目 → Git 拉取（可选）→ 打包 → 选择本地产物目录并上传  

配置文件位于 Electron `userData` 目录下的 `config.json` / `secrets.json`。
