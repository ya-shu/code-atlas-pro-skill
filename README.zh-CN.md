# Code Atlas Pro

**给 AI 编程代理使用的仓库级代码地图册。**

Code Atlas Pro 会把真实代码仓库生成一份可以长期使用的结构地图，让人和 Agent 可以用 `R.2.5.12`、`D.1.8`、`DB.1.43` 这样的稳定引用来讨论代码。

默认文档是英文版：[README.md](README.md)。

## v0.2.0 新增内容

- 新增 `<out>.sqlite` 生成型 SQLite 索引。
- 新增 `<out>.html` 离线 HTML Navigator。
- 增加文件级颗粒度：exported symbols、route handler methods、`data-test` anchors、SQL objects。
- HTML 中可以一键复制适合发给 Codex 的定位 prompt。
- 保留 JSON 和 Markdown 输出兼容性。

## 为什么需要它

大型项目里，Agent 能读文件，但用户和 Agent 经常缺少共同坐标系。  
有了 atlas，类似“改团队项目页”这样的需求，可以先定位成：

```text
R.2.5.12 -> /home/[account]/projects
D.1.8    -> Drama server domain
DB.1.43  -> Drama production schema
```

这不是普通文件树。它按产品面、路由、领域服务、packages、数据库 schema 和文档来组织代码，更适合 AI coding agent 使用。

## 功能

- 为路由、领域服务、数据库、配置和文档生成稳定引用。
- 支持 Next.js App Router：`page.tsx`、`route.ts`、layout、route group、本地组件。
- 支持领域发现：`lib/server/*`、`packages/features/*`、runtime registry、共享 packages。
- 支持 Supabase 映射：schemas、migrations、policies、tests、generated types。
- 同时输出 Markdown 和 JSON：`docs/code-atlas.md`、`docs/code-atlas.json`。
- 输出 SQLite 查询索引：`docs/code-atlas.sqlite`。
- 输出离线 HTML Navigator：`docs/code-atlas.html`。
- 支持 overrides：补充 label、alias、notes、files、anchors。
- 支持安装 `AGENTS.md` 维护提醒，让后续 Agent 知道什么时候刷新 atlas。

## 本地安装

克隆仓库：

```bash
git clone https://github.com/ya-shu/code-atlas-pro-skill.git ~/Code/skills/code-atlas-pro-skill
```

把真正的 skill 目录软链到 Codex skills 目录：

```bash
ln -s ~/Code/skills/code-atlas-pro-skill/src/code-atlas-pro \
  ~/.codex/skills/code-atlas-pro
```

以后在这个仓库里执行 `git pull`，本地 Codex 使用的 skill 就会更新。

## 生成 Atlas

SQLite 输出依赖系统里的 `sqlite3` CLI。如果当前环境没有，可以使用 `--no-sqlite` 或 `--format json|md|html`。

在任意目标项目里运行：

```bash
node ~/Code/skills/code-atlas-pro-skill/src/code-atlas-pro/scripts/generate-code-atlas.mjs \
  --root . \
  --out docs/code-atlas
```

输出：

- `docs/code-atlas.md`：给人浏览。
- `docs/code-atlas.json`：给 Agent 和工具解析。
- `docs/code-atlas.sqlite`：给本地查询和更细颗粒度索引使用。
- `docs/code-atlas.html`：给浏览器点击式定位使用。

输出选择：

```bash
# 默认输出 JSON、Markdown、SQLite、HTML
node ~/Code/skills/code-atlas-pro-skill/src/code-atlas-pro/scripts/generate-code-atlas.mjs \
  --root . \
  --out docs/code-atlas

# 只输出 JSON
node ~/Code/skills/code-atlas-pro-skill/src/code-atlas-pro/scripts/generate-code-atlas.mjs \
  --root . \
  --out docs/code-atlas \
  --format json

# 兼容模式：只输出 JSON + Markdown
node ~/Code/skills/code-atlas-pro-skill/src/code-atlas-pro/scripts/generate-code-atlas.mjs \
  --root . \
  --out docs/code-atlas \
  --no-html \
  --no-sqlite
```

## 使用 HTML Navigator

直接用浏览器打开 `docs/code-atlas.html`。它是静态文件，不需要后端服务。

你可以：

- 像目录一样展开 `C/R/D/DB/DOC`。
- 从 entry 继续点到 file，再点到 symbol 或 anchor。
- 搜索 ref、label、route、file、anchor。
- 一键复制适合发给 Codex 的定位 prompt。

示例复制内容：

```text
Use $code-atlas-pro to inspect R.2.5.12 (route:apps-web-app-home-account-projects, route: /home/[account]/projects), files: apps/web/app/home/[account]/projects/page.tsx, ...
```

## 查询 SQLite 索引

SQLite 是生成型查询索引，不是唯一 source of truth。真正的 source of truth 仍然是代码仓库源码、scanner 逻辑和可选的 `docs/code-atlas.overrides.json`。

常用查询：

```bash
sqlite3 docs/code-atlas.sqlite \
  "select ref,label,route from entries where route like '%projects%';"

sqlite3 docs/code-atlas.sqlite \
  "select entry_id,anchor,anchor_kind,file_path,line from entry_anchors where anchor like '%project%';"

sqlite3 docs/code-atlas.sqlite \
  "select path,role,start_line,end_line from entry_files where entry_id='route:apps-web-app-home-account-projects';"
```

常用提示词：

```text
使用 $code-atlas-pro 给当前项目生成结构地图。
使用 $code-atlas-pro 展开 R.2.5。
使用 $code-atlas-pro 定位团队项目查询路径。
使用 $code-atlas-pro 在这次路由改动后刷新 atlas。
```

## 安装维护 Hook

写入 `AGENTS.md` 的托管维护段落：

```bash
node ~/Code/skills/code-atlas-pro-skill/src/code-atlas-pro/scripts/install-agents-hook.mjs \
  --root . \
  --out docs/code-atlas
```

移除：

```bash
node ~/Code/skills/code-atlas-pro-skill/src/code-atlas-pro/scripts/install-agents-hook.mjs \
  --root . \
  --remove
```

## Overrides

当自动 label 或 notes 不够准确时，可以创建 `docs/code-atlas.overrides.json`：

```json
{
  "entries": {
    "route:apps-web-app-home-account-projects": {
      "label": "Team Projects",
      "aliases": ["project list", "团队项目"],
      "notes": "Primary project list surface."
    }
  }
}
```

## 开发维护

运行 smoke test：

```bash
npm run test:smoke
```

手动生成 fixture atlas：

```bash
npm run atlas:fixture
```

建议维护节奏：

1. 在真实项目里 dogfood。
2. 收集识别不准、覆盖不足、输出不好读的问题。
3. 回到本仓库改脚本或 `SKILL.md`。
4. 用 fixture 和真实项目各跑一次。
5. 更新 `CHANGELOG.md`，发 release。

## 许可证

MIT
