# GitNexus

> 一款基于 Tauri 2 + React 19 的本地 Git 可视化桌面客户端，参考 SourceTree 设计，支持提交图谱、分支管理、文件变更 diff、提交暂存与 AI Commit。

![Tauri](https://img.shields.io/badge/Tauri-2-blue?logo=tauri)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite)
![TailwindCSS](https://img.shields.io/badge/Tailwind-v4-06B6D4?logo=tailwindcss)
![Rust](https://img.shields.io/badge/Rust-git2-DEA584?logo=rust)

---

## ✨ 功能特性

### 📁 项目管理
- 多仓库管理，一键添加 / 切换 / 删除本地 Git 仓库
- 系统原生文件夹选择器（`@tauri-apps/plugin-dialog`）
- 项目列表持久化（localStorage），重启后保留

### 🌿 分支管理
- 本地分支 / 远程分支 / 标签（Tag）分区展示
- 本地分支 **双击切换**（`checkout`），带确认弹框
- 远程分支检出：本地已存在则切换，不存在则新建本地分支并追踪
- 分支 **ahead / behind** 计数（相对 upstream，↑领先 ↓落后）
- 搜索过滤、折叠展开、悬停显示完整名称

### 📊 提交记录
- SourceTree 风格列表（图轨道 + 提交信息 + Hash + 作者 + 日期）
- 自实现的 **Git Lane 轨道算法**，彩色分支线 + merge 曲线
- 点击提交查看详情，选中高亮

### 🔍 提交详情
- 文件变更以 **目录树** 展示（可折叠）
- **GitHub 风格 diff**（`react-diff-viewer-continued`），行号 + word 级高亮
- 提交元数据（hash / 父域 / 作者 / 日期 / 提交信息）

### 📝 提交页面（整页）
- 已暂存 / 未暂存 **文件树** 分区
- **多选 + 批量暂存**，默认全选已暂存文件
- 实时 diff 预览（暂存 = HEAD vs index；未暂存 = index vs worktree）
- 显示当前 **提交人** 与 **分支**
- 文件列表与提交区 **可上下拖动** 调整高度
- 文件 **右键菜单**：暂存 / 取消暂存 / 放弃更改 / 删除未跟踪 / 在文件管理器显示 / 复制路径
- 提交后可选立即推送

### 🔧 Git 操作工具栏
- 获取（Fetch）/ 拉取（Pull，含 `--autostash`）/ 推送（Push）
- 提交（Commit）/ 新建分支（Branch）/ 新建标签（Tag）/ 贮藏（Stash）
- 操作状态实时反馈（成功绿色 / 失败红色），执行后自动刷新

### 🎨 体验
- 暗色模式支持
- 全局响应式适配，各面板独立滚动
- 侧栏 / 提交区可拖动调宽 / 调高

---

## 🛠 技术栈

| 层 | 技术 | 说明 |
|---|---|---|
| 桌面壳 | **Tauri 2** | Rust 内核，~10MB 体积，系统 WebView |
| 前端框架 | **React 19** + **TypeScript 5.8** | |
| 构建 | **Vite 7** | Tauri 官方默认工具链 |
| 样式 | **Tailwind CSS v4** | `@tailwindcss/vite` 插件 |
| UI 组件 | **shadcn/ui**（Radix）+ **lucide-react** | 零运行时、可定制 |
| 状态管理 | **Zustand** | 轻量，项目 / 设置 store |
| diff 渲染 | **react-diff-viewer-continued** | GitHub 风格 |
| Git 操作 | **git2**（Rust libgit2 绑定）+ git CLI | 读取仓库 / checkout / commit 等 |
| 文件选择 | **@tauri-apps/plugin-dialog** | 原生目录选择 |

---

## 📂 项目结构

```
GitNexus/
├── src/                          # 前端
│   ├── App.tsx                   # 主布局 + 路由（提交视图/设置）
│   ├── components/
│   │   ├── ProjectSidebar.tsx    # 项目管理 + 分支管理（双列）
│   │   ├── GitGraph.tsx          # 提交记录列表 + Lane 轨道算法
│   │   ├── CommitChanges.tsx     # 提交详情（文件树 + diff）
│   │   ├── CommitDetails.tsx     # 提交元数据
│   │   ├── CommitView.tsx        # 整页提交视图（暂存/diff/提交）
│   │   ├── GitActionDialog.tsx   # 分支/标签/贮藏弹窗
│   │   ├── ContextMenu.tsx       # 通用右键菜单
│   │   └── ui/button.tsx         # shadcn Button
│   ├── store/
│   │   ├── useProjectStore.ts    # 项目列表（localStorage）
│   │   └── useSettingsStore.ts   # AI Commit 设置（localStorage）
│   └── types/git.ts              # 类型定义
├── src-tauri/                    # Rust 后端
│   ├── src/lib.rs                # 所有 Tauri 命令（git2 + CLI）
│   ├── Cargo.toml
│   └── tauri.conf.json
└── package.json
```

---

## 🚀 快速开始

### 环境要求

- [Node.js](https://nodejs.org/) ≥ 18
- [Rust](https://www.rust-lang.org/)（stable）+ cargo
- Tauri 2 系统依赖：参见 [Tauri Prerequisites](https://v2.tauri.app/start/prerequisites/)

### 安装与开发

```bash
# 安装前端依赖
npm install

# 开发模式（启动 Tauri + Vite，弹出桌面窗口）
npm run tauri dev
```

> 首次启动会编译 Rust 依赖（git2 / tauri），耗时几分钟，属正常现象。

### 构建发布

```bash
# 打包成当前平台的安装包（.dmg / .msi / .AppImage）
npm run tauri build
```

### 常用脚本

| 命令 | 说明 |
|---|---|
| `npm run dev` | 仅启动前端 Vite 开发服务器 |
| `npm run build` | 前端构建（tsc + vite build） |
| `npm run tauri dev` | 启动桌面应用（开发） |
| `npm run tauri build` | 打包发布 |

---

## 🧑‍💻 使用说明

1. 启动应用后，点击左侧「项目管理」的 **＋** 按钮
2. 在系统文件夹选择器中选择一个 Git 仓库目录
3. 项目添加后自动加载提交记录与分支
4. **切换分支**：双击本地分支（带确认）
5. **查看 diff**：点击提交记录中的提交，下方显示文件变更
6. **提交**：点工具栏「提交」进入整页提交视图，选择文件 → 输入信息 → 提交
7. **同步**：点工具栏「获取 / 拉取 / 推送」

---

## 🔌 Rust 命令（Tauri IPC）

| 命令 | 功能 |
|---|---|
| `get_commits` | 获取提交记录 |
| `get_branches` / `get_tags` | 分支 / 标签列表（含 ahead/behind） |
| `checkout_branch` / `checkout_remote_branch` | 切换 / 检出分支 |
| `get_commit_files` / `get_file_versions` | 提交文件变更 / diff 文本 |
| `get_working_versions` | 工作区文件新旧文本 |
| `git_status` / `git_stage` / `git_unstage` | 工作区状态 / 暂存 / 取消暂存 |
| `git_commit` | 提交 |
| `git_discard` / `git_remove_untracked` | 丢弃改动 / 删除未跟踪 |
| `git_pull`（`--autostash`）/ `git_fetch` / `git_push` | 同步 |
| `git_stash` / `git_stash_pop` | 贮藏 / 恢复 |
| `git_create_branch` / `git_create_tag` | 新建分支 / 标签 |
| `get_git_user` / `get_current_branch` | 用户信息 / 当前分支 |
| `reveal_in_manager` | 在系统文件管理器中显示 |

---

## 📌 开发说明

- **架构原则**：读 Git 放 Rust 侧（git2 + CLI），前端只渲染；重计算留 Rust，前端保持轻量
- **包体积敏感**：避免引入 moment / 整包 lodash / Monaco 等重型依赖
- **认证**：Pull / Push 走系统 git 凭据（SSH key / credential helper）

## 📄 License

MIT
