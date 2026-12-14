# 部署管理器

本地桌面端工具：配置多台 SSH 服务器与本地前后端项目，按打包环境执行构建，再选择服务器上传产物。

## 功能

- 多服务器 SSH（密码 / 私钥），凭证仅存本机
- 多项目、多打包环境（命令、产物目录、可选 env 文件）
- Git 拉取与打包相互独立
- 按「项目 × 服务器」配置远端路径；切换服务器后路径无效会标红并禁止上传
- 可连接服务器浏览远端目录
- 可选上传后远端命令（如 `pm2 restart`）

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
2. **项目**：选择本地目录，配置打包环境与各服务器部署路径  
3. **工作台**：选项目 → Git 拉取（可选）→ 选环境打包 → 选服务器上传  

配置文件位于 Electron `userData` 目录下的 `config.json` / `secrets.json`。
