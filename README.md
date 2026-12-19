# Club Hardware Manager / 社团硬件管理

A bilingual Obsidian plugin for club hardware inventory, lending, returns and project tracking. Every record is a normal Markdown note; no external database.

一个中英双语的 Obsidian 社团硬件管理插件：资产、借还、作品全部存成普通 Markdown 笔记，不依赖外部数据库。

**Version / 版本：0.1.2**

---

## English

### Features

- Create and edit hardware assets with ID, total quantity, location, owner and status.
- Lend and return items, including partial returns.
- Lend several assets in one go: multi-select with no selection limit, set a quantity for each; records share a batch ID.
- Link loans to projects and see project-related loans.
- Search assets, loans and projects inside a sidebar view.
- Export assets, loans or projects to CSV or Markdown.
- Bilingual UI: follows Obsidian's language automatically, or force English / Chinese in settings.
- Works on desktop and mobile. No Dataview or Templater required for the manager itself.

### Install

#### From Obsidian Community Plugins

Not submitted yet in 0.1.2. Once listed, search for **Club Hardware Manager** in `Settings → Community plugins → Browse`.

#### With BRAT

1. Install the **BRAT** community plugin.
2. Run `BRAT: Add a beta plugin for testing`.
3. Enter `yunyunlyk/club-hardware-manager`.
4. Enable **Club Hardware Manager** in `Settings → Community plugins`.

#### Manual

1. Download `main.js`, `manifest.json` and `styles.css` from the latest GitHub release.
2. Put them in `<your vault>/.obsidian/plugins/club-hardware-manager/`.
3. Reload Obsidian, then enable **Club Hardware Manager** in `Settings → Community plugins`.

### Quick start

1. Open the command palette and run `Initialize folders / 初始化文件夹`.
2. Open `Open manager / 打开硬件管理` from the ribbon icon (boxes) or command palette.
3. Click **New asset** to create your first asset.
4. Click **Lend** to create a loan; click **Return** when it comes back.
5. Create projects and link loans to them with the **Project** dropdown.
6. Use **Export** to write CSV/Markdown files into the export folder.

### Where to find it in Obsidian

- Ribbon icon: **boxes**.
- Command palette: `Open manager / 打开硬件管理`, `New asset / 新建资产`, `New loan / 借出登记`, `Return loan / 归还登记`, `New project / 新建作品`, `Export records / 导出记录`, `Initialize folders / 初始化文件夹`.
- Status bar: active loan count and overdue warning; click to open the manager.
- Settings: `Settings → Community plugins → Club Hardware Manager`.

### Data model

The plugin writes Chinese-compatible frontmatter so it can share a vault with the original Markdown-based system.

| Record | Type | ID | Main links |
| --- | --- | --- | --- |
| Asset | `类型: 硬件` | `编号: ZC-001` | referenced by `物品编号` |
| Loan | `类型: 借还` | `记录编号: JY-...` | `物品编号`, `项目编号` |
| Project | `类型: 作品` | `作品编号: ZP-001` | `硬件清单` table and `项目编号` in loans |

All files are plain `.md`. You can edit them by hand; the plugin reads the frontmatter again when files change.

### Settings

- **Root folder** — where the system lives, relative to the vault root.
- **Assets / Loans / Projects / Exports subfolders** — defaults are `assets`, `loans`, `projects`, `exports`.
- **Language** — Auto, 中文, English.
- **Default location** — used when creating assets.
- **Default loan days** — used for the due date.

To use an existing Markdown system, set the root folder to it and set the subfolders to your existing names (for example `资产`, `借还`, `作品`, `导出`).

### Export

The export modal writes UTF-8 CSV (with BOM) or Markdown into the export folder. CSV opens cleanly in Excel.

### Development

This 0.1.2 release is intentionally dependency-free: `main.js` is plain CommonJS, loaded directly by Obsidian. No build step is required.

```bash
node --check main.js
```

### License

MIT. See [LICENSE](LICENSE).

---

## 中文

### 功能

- 新建/编辑资产：编号、总数、存放位置、负责人、状态。
- 借出、全部归还、部分归还。
- 一次借出可多选多个硬件（不限数量），每个硬件单独填数量；同一次借出的记录共享批次号。
- 借还记录关联作品，作品页能看到相关借还。
- 在侧边栏里搜索资产、借还、作品。
- 导出资产 / 借还 / 作品为 CSV 或 Markdown。
- 中英双语界面：自动跟随 Obsidian，也可在设置里强制中文或英文。
- 桌面端和移动端都能用；管理界面本身不依赖 Dataview 或 Templater。

### 安装

#### Obsidian 社区插件市场

0.1.2 还没有提交到官方目录。上架后可在 `设置 → 第三方插件 → 浏览` 搜索 **Club Hardware Manager**。

#### 用 BRAT

1. 安装 **BRAT** 插件。
2. 运行 `BRAT: Add a beta plugin for testing`。
3. 输入 `yunyunlyk/club-hardware-manager`。
4. 在 `设置 → 第三方插件` 里启用 **Club Hardware Manager**。

#### 手动安装

1. 从 GitHub 最新 Release 下载 `main.js`、`manifest.json`、`styles.css`。
2. 放进 `<你的库>/.obsidian/plugins/club-hardware-manager/`。
3. 重载 Obsidian，在 `设置 → 第三方插件` 启用 **Club Hardware Manager**。

### 快速开始

1. 命令面板运行 `Initialize folders / 初始化文件夹`。
2. 点左侧 ribbon 的盒子图标，或命令面板运行 `Open manager / 打开硬件管理`。
3. 点「新建资产」建第一条资产。
4. 点「借出」登记借出，点「归还」登记归还。
5. 新建作品，并在借出时用「关联作品」下拉框关联。
6. 点「导出」把 CSV/Markdown 写进导出目录。

### 在 Obsidian 哪里找到

- 左侧 ribbon：**盒子图标**。
- 命令面板：`Open manager / 打开硬件管理`、`New asset / 新建资产`、`New loan / 借出登记`、`Return loan / 归还登记`、`New project / 新建作品`、`Export records / 导出记录`、`Initialize folders / 初始化文件夹`。
- 底部状态栏：显示在借数量和逾期提醒，点击打开管理台。
- 设置：`设置 → 第三方插件 → Club Hardware Manager`。

### 数据格式

为了兼容原来纯 Markdown 的社团硬件系统，插件写入中文 frontmatter：

| 记录 | 类型 | 编号 | 关联 |
| --- | --- | --- | --- |
| 资产 | `类型: 硬件` | `编号: ZC-001` | 被借还的 `物品编号` 引用 |
| 借还 | `类型: 借还` | `记录编号: JY-...` | `物品编号`、`项目编号` |
| 作品 | `类型: 作品` | `作品编号: ZP-001` | 正文「硬件清单」表；借还的 `项目编号` |

全部是普通 `.md`，可以手动改；文件变化后插件会重新读取字段。

### 设置

- **根目录**：系统所在文件夹，相对库根目录。
- **资产 / 借还 / 作品 / 导出子目录**：默认 `assets`、`loans`、`projects`、`exports`。
- **语言**：自动 / 中文 / English。
- **默认存放位置**：新建资产时使用。
- **默认借期（天）**：新建借出时计算应还日期。

如果要用现有的 Markdown 系统，把根目录指向它，并把子目录改成现有的 `资产`、`借还`、`作品`、`导出`。

### 导出

导出窗口会把 UTF-8 CSV（带 BOM）或 Markdown 写进导出目录；CSV 可直接用 Excel 打开。

### 开发

0.1.2 故意做成零依赖：`main.js` 是普通 CommonJS，Obsidian 直接加载，不需要构建。

```bash
node --check main.js
```

### 许可证

MIT，见 [LICENSE](LICENSE)。

---

Made for club equipment rooms, maker spaces and student projects.  
为社团器材室、创客空间和学生项目而做。
