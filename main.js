const obsidian = require("obsidian");
const {
  Plugin,
  ItemView,
  Modal,
  Setting,
  Notice,
  PluginSettingTab,
  normalizePath,
} = obsidian;

const VIEW_TYPE = "club-hardware-manager-view";
const TYPE_ASSET = "硬件";
const TYPE_LOAN = "借还";
const TYPE_PROJECT = "作品";

const DEFAULT_SETTINGS = {
  rootFolder: "Club Hardware Manager",
  assetFolder: "assets",
  loanFolder: "loans",
  projectFolder: "projects",
  exportFolder: "exports",
  language: "auto",
  defaultLocation: "器材盒",
  defaultLoanDays: 7,
};

function str(value) {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function fmValue(fm, zh, en) {
  if (!fm) return "";
  if (fm[zh] !== undefined && fm[zh] !== null) return fm[zh];
  if (fm[en] !== undefined && fm[en] !== null) return fm[en];
  return "";
}

function yamlStr(value) {
  return JSON.stringify(String(value === null || value === undefined ? "" : value));
}

function safeName(value) {
  return String(value || "")
    .replace(/[\\/:*?"<>|#^[\]]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function today(offset = 0) {
  const m = (obsidian.moment || window.moment)();
  return m.add(offset, "days").format("YYYY-MM-DD");
}

function detectLanguage() {
  const raw =
    (window.localStorage && window.localStorage.getItem("language")) ||
    navigator.language ||
    "en";
  return String(raw).toLowerCase().startsWith("zh") ? "zh" : "en";
}

class ClubHardwareManagerPlugin extends Plugin {
  async onload() {
    await this.loadSettings();

    this.registerView(VIEW_TYPE, (leaf) => new HardwareManagerView(leaf, this));

    this.addRibbonIcon(
      "boxes",
      this.L("社团硬件管理", "Club Hardware Manager"),
      () => this.openManager()
    );

    this.addCommand({
      id: "open-manager",
      name: "Open manager / 打开硬件管理",
      callback: () => this.openManager(),
    });
    this.addCommand({
      id: "new-asset",
      name: "New asset / 新建资产",
      callback: () => this.openManager().then(() => this.openAssetModal()),
    });
    this.addCommand({
      id: "new-loan",
      name: "New loan / 借出登记",
      callback: () => this.openManager().then(() => this.openLoanModal()),
    });
    this.addCommand({
      id: "return-loan",
      name: "Return loan / 归还登记",
      callback: () => this.openManager().then(() => this.openReturnPicker()),
    });
    this.addCommand({
      id: "new-project",
      name: "New project / 新建作品",
      callback: () => this.openManager().then(() => this.openProjectModal()),
    });
    this.addCommand({
      id: "export-records",
      name: "Export records / 导出记录",
      callback: () => this.openExportModal(),
    });
    this.addCommand({
      id: "initialize-vault",
      name: "Initialize folders / 初始化文件夹",
      callback: () => this.initializeVault(),
    });

    this.addSettingTab(new ClubHardwareSettingTab(this.app, this));

    this.statusBar = this.addStatusBarItem();
    this.statusBar.addClass("mod-clickable");
    this.registerDomEvent(this.statusBar, "click", () => this.openManager());
    this.registerEvent(
      this.app.metadataCache.on("changed", () => this.onVaultChanged())
    );
    this.registerEvent(this.app.vault.on("create", () => this.onVaultChanged()));
    this.registerEvent(this.app.vault.on("delete", () => this.onVaultChanged()));
    this.app.workspace.onLayoutReady(() => {
      this.updateStatusBar();
      this.registerInterval(
        window.setInterval(() => this.updateStatusBar(), 60 * 1000)
      );
    });
  }

  onunload() {
    this.app.workspace.detachLeavesOfType(VIEW_TYPE);
  }

  L(zh, en) {
    const lang = this.settings?.language || "auto";
    if (lang === "zh") return zh;
    if (lang === "en") return en;
    return detectLanguage() === "zh" ? zh : en;
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, (await this.loadData()) || {});
  }

  async saveSettings() {
    await this.saveData(this.settings);
    this.updateStatusBar();
    this.refreshViews();
  }

  rootPath() {
    return normalizePath(this.settings.rootFolder || "").replace(/^\/+|\/+$/g, "");
  }

  folderPath(sub) {
    return normalizePath([this.rootPath(), sub || ""].filter(Boolean).join("/"));
  }

  assetPath() {
    return this.folderPath(this.settings.assetFolder);
  }

  loanPath() {
    return this.folderPath(this.settings.loanFolder);
  }

  projectPath() {
    return this.folderPath(this.settings.projectFolder);
  }

  exportPath() {
    return this.folderPath(this.settings.exportFolder);
  }

  async openManager() {
    let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      leaf = this.app.workspace.getLeaf(true);
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    this.app.workspace.revealLeaf(leaf);
    return leaf;
  }

  async openAssetModal() {
    new AssetModal(this.app, this, null, () => this.refreshViews()).open();
  }

  async openLoanModal() {
    new LoanModal(this.app, this, () => this.refreshViews()).open();
  }

  async openProjectModal() {
    new ProjectModal(this.app, this, null, () => this.refreshViews()).open();
  }

  async openReturnPicker() {
    new LoanPickerModal(this.app, this, () => this.refreshViews()).open();
  }

  async openExportModal() {
    new ExportModal(this.app, this).open();
  }

  onVaultChanged() {
    this.updateStatusBar();
    this.refreshViews();
    window.setTimeout(() => {
      this.updateStatusBar();
      this.refreshViews();
    }, 250);
  }

  refreshViews() {
    this.app.workspace.getLeavesOfType(VIEW_TYPE).forEach((leaf) => {
      if (leaf.view && typeof leaf.view.render === "function") leaf.view.render();
    });
  }

  getFrontmatter(file) {
    return this.app.metadataCache.getFileCache(file)?.frontmatter || {};
  }

  getFiles(folder) {
    const normalized = normalizePath(folder || "");
    return this.app.vault
      .getMarkdownFiles()
      .filter((file) => {
        if (!normalized) return true;
        return file.path === normalized || file.path.startsWith(normalized + "/");
      });
  }

  getAssets() {
    return this.getFiles(this.assetPath())
      .map((file) => {
        const fm = this.getFrontmatter(file);
        const id = str(fmValue(fm, "编号", "id")).trim();
        if (!id) return null;
        const type = str(fmValue(fm, "类型", "type"));
        if (type && type !== TYPE_ASSET) return null;
        return {
          file,
          fm,
          id,
          name: str(fmValue(fm, "名称", "name")) || file.basename,
          category: str(fmValue(fm, "分类", "category")) || "",
          total: num(fmValue(fm, "总数", "total")),
          unit: str(fmValue(fm, "单位", "unit")) || "个",
          location: str(fmValue(fm, "存放位置", "location")),
          owner: str(fmValue(fm, "负责人", "owner")),
          status: str(fmValue(fm, "状态", "status")) || "正常",
          lendable:
            fmValue(fm, "可外借", "lendable") !== false &&
            str(fmValue(fm, "可外借", "lendable")).toLowerCase() !== "false",
          model: str(fmValue(fm, "品牌型号", "model")),
          serial: str(fmValue(fm, "序列号", "serial")),
          note: str(fmValue(fm, "备注", "note")),
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  getLoans() {
    return this.getFiles(this.loanPath())
      .map((file) => {
        const fm = this.getFrontmatter(file);
        const id = str(fmValue(fm, "记录编号", "loan_id")).trim();
        if (!id) return null;
        const type = str(fmValue(fm, "类型", "type"));
        if (type && type !== TYPE_LOAN) return null;
        const qty = num(fmValue(fm, "数量", "qty"));
        const status = str(fmValue(fm, "状态", "status")) || "借出中";
        const returned =
          status === "已归还"
            ? qty
            : Math.min(qty, Math.max(0, num(fmValue(fm, "已归还数量", "returned"))));
        const outstanding =
          status === "已归还" || status === "已取消"
            ? 0
            : Math.max(0, qty - returned);
        const due = str(fmValue(fm, "应还日期", "due"));
        const overdueDays =
          status === "借出中" && outstanding > 0 && due && due < today()
            ? Math.round(
                (new Date(today() + "T00:00:00") -
                  new Date(due + "T00:00:00")) /
                  86400000
              )
            : 0;
        return {
          file,
          fm,
          id,
          itemId: str(fmValue(fm, "物品编号", "item_id")),
          itemName: str(fmValue(fm, "物品名称", "item_name")) || "",
          qty,
          returned,
          outstanding,
          borrower: str(fmValue(fm, "借用人", "borrower")) || "",
          contact: str(fmValue(fm, "联系方式", "contact")),
          lent: str(fmValue(fm, "借出日期", "lent")),
          due,
          back: str(fmValue(fm, "归还日期", "returned_at")),
          status,
          condition: str(fmValue(fm, "归还情况", "condition")),
          purpose: str(fmValue(fm, "用途", "purpose")),
          handler: str(fmValue(fm, "经办人", "handler")),
          projectId: str(fmValue(fm, "项目编号", "project_id")),
          project: str(fmValue(fm, "项目", "project")),
          note: str(fmValue(fm, "备注", "note")),
          overdueDays,
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.id.localeCompare(a.id));
  }

  getProjects() {
    return this.getFiles(this.projectPath())
      .map((file) => {
        const fm = this.getFrontmatter(file);
        const id = str(fmValue(fm, "作品编号", "project_id")).trim();
        if (!id) return null;
        const type = str(fmValue(fm, "类型", "type"));
        if (type && type !== TYPE_PROJECT) return null;
        return {
          file,
          fm,
          id,
          name: str(fmValue(fm, "名称", "name")) || file.basename,
          status: str(fmValue(fm, "状态", "status")) || "构思",
          owner: str(fmValue(fm, "负责人", "owner")),
          members: str(fmValue(fm, "成员", "members")),
          start: str(fmValue(fm, "开始日期", "start")),
          done: str(fmValue(fm, "完成日期", "done")),
          desc: str(fmValue(fm, "简介", "description")),
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  derivedAssets() {
    const loans = this.getLoans();
    const onLoan = {};
    for (const loan of loans) {
      if (loan.status !== "借出中" || loan.outstanding <= 0) continue;
      onLoan[loan.itemId] = (onLoan[loan.itemId] || 0) + loan.outstanding;
    }
    return this.getAssets().map((asset) => {
      const on = onLoan[asset.id] || 0;
      const available =
        asset.status === "正常" && asset.lendable
          ? Math.max(0, asset.total - on)
          : 0;
      return { ...asset, on, available };
    });
  }

  nextAssetId() {
    let max = 0;
    for (const asset of this.getAssets()) {
      const m = /^ZC-(\d+)$/.exec(asset.id);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    }
    return "ZC-" + String(max + 1).padStart(3, "0");
  }

  nextProjectId() {
    let max = 0;
    for (const project of this.getProjects()) {
      const m = /^ZP-(\d+)$/.exec(project.id);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    }
    return "ZP-" + String(max + 1).padStart(3, "0");
  }

  nextLoanId() {
    const prefix = "JY-" + (obsidian.moment || window.moment)().format("YYYYMMDD") + "-";
    let max = 0;
    for (const loan of this.getLoans()) {
      if (!loan.id.startsWith(prefix)) continue;
      const n = parseInt(loan.id.slice(prefix.length), 10);
      if (Number.isFinite(n)) max = Math.max(max, n);
    }
    return prefix + String(max + 1).padStart(3, "0");
  }

  async ensureFolder(path) {
    const normalized = normalizePath(path || "");
    if (!normalized) return;
    const parts = normalized.split("/");
    let current = "";
    for (const part of parts) {
      current = current ? current + "/" + part : part;
      if (!this.app.vault.getAbstractFileByPath(current)) {
        try {
          await this.app.vault.createFolder(current);
        } catch (error) {
          if (!this.app.vault.getAbstractFileByPath(current)) throw error;
        }
      }
    }
  }

  async ensureRoot() {
    await this.ensureFolder(this.rootPath());
    await this.ensureFolder(this.assetPath());
    await this.ensureFolder(this.loanPath());
    await this.ensureFolder(this.projectPath());
    await this.ensureFolder(this.exportPath());
  }

  async createIfMissing(path, content) {
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing) return false;
    await this.ensureFolder(path.split("/").slice(0, -1).join("/"));
    await this.app.vault.create(path, content);
    return true;
  }

  async initializeVault() {
    await this.ensureRoot();
    const readme = this.buildReadme();
    await this.createIfMissing(normalizePath(this.rootPath() + "/README.md"), readme);
    await this.createIfMissing(
      normalizePath(this.rootPath() + "/Dashboard.md"),
      this.buildDashboard()
    );
    new Notice(this.L("文件夹已初始化。", "Folder structure initialized."));
    this.refreshViews();
  }

  buildReadme() {
    return [
      "# Club Hardware Manager / 社团硬件管理",
      "",
      this.L(
        "这个文件夹由 Obsidian 插件 **Club Hardware Manager** 管理。打开命令面板，运行 `Open manager / 打开硬件管理`。",
        "This folder is managed by the Obsidian plugin **Club Hardware Manager**. Open the command palette and run `Open manager / 打开硬件管理`."
      ),
      "",
      "## Folders / 文件夹",
      "",
      "- `" + this.settings.assetFolder + "` — " + this.L("资产", "Assets"),
      "- `" + this.settings.loanFolder + "` — " + this.L("借还记录", "Loans"),
      "- `" + this.settings.projectFolder + "` — " + this.L("作品", "Projects"),
      "- `" + this.settings.exportFolder + "` — " + this.L("导出", "Exports"),
      "",
      "## Data model / 数据模型",
      "",
      this.L(
        "资产用 `类型: 硬件` + `编号: ZC-xxx`；借还用 `类型: 借还` + `记录编号: JY-...`；作品用 `类型: 作品` + `作品编号: ZP-xxx`。",
        "Assets use `类型: 硬件` + `编号: ZC-xxx`; loans use `类型: 借还` + `记录编号: JY-...`; projects use `类型: 作品` + `作品编号: ZP-xxx`."
      ),
      "",
      "> Version / 版本: 0.1.0",
      "",
    ].join("\n");
  }

  buildDashboard() {
    return [
      "# Dashboard / 总览",
      "",
      "> " + this.L(
        "如果安装了 Dataview，下面的表会自动更新；不装 Dataview 也可以用插件视图。",
        "If Dataview is installed these tables refresh automatically; the plugin view works without Dataview."
      ),
      "",
      "## Assets / 资产",
      "",
      "```dataview",
      "TABLE WITHOUT ID 编号, 名称, 总数, 存放位置, 状态",
      "FROM #硬件/资产",
      "SORT 编号 ASC",
      "```",
      "",
      "## Active loans / 当前借出",
      "",
      "```dataview",
      "TABLE WITHOUT ID 记录编号, 物品名称, 借用人, 数量, 应还日期, 状态",
      "FROM #硬件/借还",
      "WHERE 状态 = \"借出中\"",
      "SORT 应还日期 ASC",
      "```",
      "",
      "## Projects / 作品",
      "",
      "```dataview",
      "TABLE WITHOUT ID 作品编号, 名称, 状态, 负责人",
      "FROM #硬件/作品",
      "SORT 作品编号 ASC",
      "```",
      "",
    ].join("\n");
  }

  buildAssetContent(data) {
    return [
      "---",
      "类型: 硬件",
      "编号: " + data.id,
      "名称: " + yamlStr(data.name),
      "分类: " + yamlStr(data.category),
      "品牌型号: " + yamlStr(data.model),
      "序列号: " + yamlStr(data.serial),
      "总数: " + data.total,
      "单位: " + yamlStr(data.unit),
      "存放位置: " + yamlStr(data.location),
      "负责人: " + yamlStr(data.owner),
      "状态: " + yamlStr(data.status || "正常"),
      "可外借: " + (data.lendable ? "true" : "false"),
      "购入日期: \"\"",
      "单价: ",
      "上次盘点: " + yamlStr(today()),
      "备注: " + yamlStr(data.note),
      "tags: [硬件/资产]",
      "---",
      "",
      "# " + data.name,
      "",
      "> " + this.L("资产编号", "Asset ID") + " `" + data.id + "` ｜ " + this.L("存放位置", "Location") + "：" + data.location,
      "",
      "## " + this.L("保管信息", "Details"),
      "",
      "| " + this.L("项目", "Item") + " | " + this.L("内容", "Value") + " |",
      "| --- | --- |",
      "| " + this.L("总数", "Total") + " | " + data.total + " " + data.unit + " |",
      "| " + this.L("负责人", "Owner") + " | " + data.owner + " |",
      "| " + this.L("品牌型号", "Model") + " | " + data.model + " |",
      "| " + this.L("可外借", "Lendable") + " | " + (data.lendable ? this.L("是", "Yes") : this.L("否", "No")) + " |",
      "",
      "## " + this.L("借还流水", "Loan history"),
      "",
      "```dataview",
      "TABLE WITHOUT ID 记录编号 AS 记录, 借用人, 项目编号, 项目, 数量, 已归还数量 AS 已还, 借出日期, 应还日期, 状态",
      "FROM #硬件/借还",
      "WHERE 物品编号 = this.编号",
      "SORT 借出日期 DESC",
      "```",
      "",
    ].join("\n");
  }

  buildLoanContent(data) {
    return [
      "---",
      "类型: 借还",
      "记录编号: " + data.id,
      "批次号: " + (data.batchId || data.id),
      "物品编号: " + data.assetId,
      "物品名称: " + yamlStr(data.assetName),
      "物品: " + yamlStr("[[" + data.assetBasename + "]]"),
      "项目编号: " + data.projectId,
      "项目: " + yamlStr(data.projectLink),
      "数量: " + data.qty,
      "已归还数量: 0",
      "借用人: " + yamlStr(data.borrower),
      "联系方式: " + yamlStr(data.contact),
      "借出日期: " + yamlStr(data.lent),
      "应还日期: " + yamlStr(data.due),
      "归还日期: \"\"",
      "状态: 借出中",
      "归还情况: \"\"",
      "用途: " + yamlStr(data.purpose),
      "经办人: " + yamlStr(data.handler),
      "备注: " + yamlStr(data.note),
      "tags: [硬件/借还]",
      "---",
      "",
      "# " + this.L("借还记录", "Loan") + "：" + data.borrower + " → " + data.assetName,
      "",
      "> " + this.L("记录编号", "Record") + " `" + data.id + "` ｜ " + this.L("应还", "Due") + "：" + data.due,
      "",
      "## " + this.L("物品", "Item"),
      "",
      "| " + this.L("项目", "Item") + " | " + this.L("内容", "Value") + " |",
      "| --- | --- |",
      "| " + this.L("物品", "Item") + " | [[" + data.assetBasename + "]] |",
      "| " + this.L("物品编号", "Asset ID") + " | " + data.assetId + " |",
      "| " + this.L("批次号", "Batch") + " | " + (data.batchId || data.id) + " |",
      "| " + this.L("借出数量", "Quantity") + " | " + data.qty + " |",
      "| " + this.L("借出日期", "Lent") + " | " + data.lent + " |",
      "| " + this.L("应还日期", "Due") + " | " + data.due + " |",
      "| " + this.L("用途", "Purpose") + " | " + data.purpose + " |",
      "",
      "## " + this.L("归还登记", "Return log"),
      "",
      "| " + this.L("日期", "Date") + " | " + this.L("数量", "Qty") + " | " + this.L("情况", "Condition") + " | " + this.L("经办人", "Handler") + " | " + this.L("备注", "Note") + " |",
      "| --- | --- | --- | --- | --- |",
      "|  |  |  |  |  |",
      "",
      "## " + this.L("操作记录", "Operation log"),
      "",
      "- " + today() + " " + this.L("由插件登记借出。", "Loan created from the plugin."),
      "",
    ].join("\n");
  }

  buildProjectContent(data) {
    return [
      "---",
      "类型: 作品",
      "作品编号: " + data.id,
      "名称: " + yamlStr(data.name),
      "状态: " + yamlStr(data.status),
      "负责人: " + yamlStr(data.owner),
      "成员: " + yamlStr(data.members),
      "开始日期: " + yamlStr(data.start),
      "完成日期: \"\"",
      "简介: " + yamlStr(data.desc),
      "tags: [硬件/作品]",
      "---",
      "",
      "# " + data.name,
      "",
      "> 作品编号 `" + data.id + "` ｜ " + this.L("状态", "Status") + "：" + data.status,
      "",
      "## " + this.L("作品简介", "About"),
      "",
      data.desc,
      "",
      "## " + this.L("硬件清单", "Hardware list"),
      "",
      "| " + this.L("资产", "Asset") + " | " + this.L("编号", "ID") + " | " + this.L("数量", "Qty") + " | " + this.L("用途", "Use") + " | " + this.L("状态", "Status") + " |",
      "| --- | --- | --- | --- | --- |",
      "|  |  |  |  |  |",
      "",
      "## " + this.L("关联借还", "Related loans"),
      "",
      "```dataview",
      "TABLE WITHOUT ID 记录编号 AS 记录, 借用人, 物品名称, 数量, 已归还数量 AS 已还, 借出日期, 应还日期, 状态",
      "FROM #硬件/借还",
      "WHERE 项目编号 = this.作品编号",
      "SORT 借出日期 DESC",
      "```",
      "",
    ].join("\n");
  }

  async saveAsset(data, existing) {
    await this.ensureRoot();
    if (existing) {
      await this.app.fileManager.processFrontMatter(existing.file, (fm) => {
        fm["名称"] = data.name;
        fm["分类"] = data.category;
        fm["品牌型号"] = data.model;
        fm["序列号"] = data.serial;
        fm["总数"] = data.total;
        fm["单位"] = data.unit;
        fm["存放位置"] = data.location;
        fm["负责人"] = data.owner;
        fm["状态"] = data.status;
        fm["可外借"] = data.lendable;
        fm["备注"] = data.note;
        fm["上次盘点"] = today();
      });
      new Notice(this.L("资产已更新。", "Asset updated."));
      return existing.file;
    }
    const id = this.nextAssetId();
    const path = normalizePath(this.assetPath() + "/" + id + " " + safeName(data.name) + ".md");
    const file = await this.app.vault.create(
      path,
      this.buildAssetContent({ ...data, id })
    );
    new Notice(this.L("资产已创建：" + id, "Asset created: " + id));
    return file;
  }

  async createLoanBatch(items, data) {
    await this.ensureRoot();
    const prefix = "JY-" + (obsidian.moment || window.moment)().format("YYYYMMDD") + "-";
    let max = this._reservedLoanSeq || 0;
    for (const loan of this.getLoans()) {
      if (!loan.id.startsWith(prefix)) continue;
      const n = parseInt(loan.id.slice(prefix.length), 10);
      if (Number.isFinite(n)) max = Math.max(max, n);
    }
    const start = max + 1;
    this._reservedLoanSeq = start + items.length - 1;
    const batchId = prefix + String(start).padStart(3, "0");
    const files = [];
    let seq = start;
    for (const item of items) {
      const id = prefix + String(seq).padStart(3, "0");
      seq += 1;
      const path = normalizePath(
        this.loanPath() + "/" + id + " " + safeName(data.borrower + " " + item.asset.name) + ".md"
      );
      const file = await this.app.vault.create(
        path,
        this.buildLoanContent({
          ...data,
          id,
          batchId,
          assetId: item.asset.id,
          assetName: item.asset.name,
          assetBasename: item.asset.file.basename,
          qty: item.qty,
        })
      );
      files.push(file);
    }
    new Notice(
      this.L(
        "已创建 " + items.length + " 条借还记录（批次 " + batchId + "）。",
        "Created " + items.length + " loan record(s), batch " + batchId + "."
      )
    );
    return files;
  }

  async createProject(data) {
    await this.ensureRoot();
    const id = this.nextProjectId();
    const path = normalizePath(this.projectPath() + "/" + id + " " + safeName(data.name) + ".md");
    const file = await this.app.vault.create(path, this.buildProjectContent({ ...data, id }));
    new Notice(this.L("作品已创建：" + id, "Project created: " + id));
    return { file, id };
  }

  async returnLoan(loan, qty, condition, handler, note) {
    const total = loan.qty;
    const already = Math.max(0, loan.returned);
    const actual = Math.min(Math.max(0, qty), Math.max(0, total - already));
    if (actual <= 0) return;
    const newReturned = Math.min(total, already + actual);
    const full = newReturned >= total;
    await this.app.fileManager.processFrontMatter(loan.file, (fm) => {
      fm["已归还数量"] = newReturned;
      fm["状态"] = full ? "已归还" : "借出中";
      fm["归还日期"] = full ? today() : "";
      fm["归还情况"] = condition;
    });
    await this.app.vault.append(
      loan.file,
      "\n- " + today() + " " + this.L("归还", "Returned") + " " + actual + " " + this.L("件", "item(s)") + "（" + condition + "）" + (handler ? "，" + handler : "") + (note ? "：" + note : "") + "\n"
    );
    new Notice(
      full
        ? this.L("已全部归还。", "Loan fully returned.")
        : this.L("已部分归还，剩余 " + (total - newReturned) + " 件。", "Partial return saved; " + (total - newReturned) + " remaining.")
    );
  }

  recordRows(scope) {
    if (scope === "assets") {
      return this.derivedAssets().map((a) => ({
        id: a.id,
        name: a.name,
        total: a.total,
        onLoan: a.on,
        available: a.available,
        location: a.location,
        status: a.status,
        owner: a.owner,
      }));
    }
    if (scope === "loans") {
      return this.getLoans().map((l) => ({
        id: l.id,
        item: l.itemName,
        borrower: l.borrower,
        qty: l.qty,
        returned: l.returned,
        outstanding: l.outstanding,
        lent: l.lent,
        due: l.due,
        status: l.status,
        project: l.projectId,
      }));
    }
    return this.getProjects().map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      owner: p.owner,
      members: p.members,
      start: p.start,
      done: p.done,
    }));
  }

  async exportRecords(scope, format) {
    const rows = this.recordRows(scope);
    let headers = [];
    if (scope === "assets") headers = ["id", "name", "total", "onLoan", "available", "location", "status", "owner"];
    if (scope === "loans") headers = ["id", "item", "borrower", "qty", "returned", "outstanding", "lent", "due", "status", "project"];
    if (scope === "projects") headers = ["id", "name", "status", "owner", "members", "start", "done"];

    let content;
    let extension;
    if (format === "csv") {
      extension = "csv";
      const esc = (v) => '"' + String(v === null || v === undefined ? "" : v).replace(/"/g, '""') + '"';
      content =
        "\uFEFF" +
        [headers.map(esc).join(",")]
          .concat(rows.map((row) => headers.map((h) => esc(row[h])).join(",")))
          .join("\r\n") +
        "\r\n";
    } else {
      extension = "md";
      const lines = [
        "# " + this.L("硬件记录导出", "Hardware export"),
        "",
        "> " + new Date().toISOString().slice(0, 10) + " · " + rows.length + " " + this.L("条", "rows"),
        "",
        "| " + headers.join(" | ") + " |",
        "| " + headers.map(() => "---").join(" | ") + " |",
        ...rows.map((row) => "| " + headers.map((h) => String(row[h] ?? "").replace(/\|/g, "\\|")).join(" | ") + " |"),
        "",
      ];
      content = lines.join("\n");
    }

    await this.ensureFolder(this.exportPath());
    const stamp = (obsidian.moment || window.moment)().format("YYYYMMDD-HHmmss");
    const path = normalizePath(this.exportPath() + "/" + scope + "-" + stamp + "." + extension);
    await this.app.vault.create(path, content);
    new Notice(this.L("已导出：" + path, "Exported: " + path));
    return path;
  }

  updateStatusBar() {
    if (!this.statusBar) return;
    try {
      const loans = this.getLoans();
      const active = loans.filter((l) => l.outstanding > 0);
      const overdue = active.filter((l) => l.overdueDays > 0);
      const text =
        "CHM " +
        active.length +
        (overdue.length ? " ⚠ " + overdue.length : "") +
        (this.isZh() ? " 在借" : " active");
      this.statusBar.setText(text);
      this.statusBar.setAttribute(
        "aria-label",
        this.L("社团硬件管理：点击打开", "Club Hardware Manager: click to open")
      );
    } catch (error) {
      this.statusBar.setText("CHM");
    }
  }

  isZh() {
    return this.L("zh", "en") === "zh";
  }
}

class HardwareManagerView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.tab = "assets";
    this.query = "";
    this.loanFilter = "active";
    this.renderTimer = null;
  }

  getViewType() {
    return VIEW_TYPE;
  }

  getDisplayText() {
    return this.plugin.L("社团硬件管理", "Club Hardware Manager");
  }

  getIcon() {
    return "boxes";
  }

  async onOpen() {
    this.render();
    this.registerEvent(
      this.app.metadataCache.on("changed", () => this.scheduleRender())
    );
    this.registerEvent(this.app.vault.on("create", () => this.scheduleRender()));
    this.registerEvent(this.app.vault.on("delete", () => this.scheduleRender()));
  }

  async onClose() {
    if (this.renderTimer) window.clearTimeout(this.renderTimer);
  }

  scheduleRender() {
    if (this.renderTimer) window.clearTimeout(this.renderTimer);
    this.renderTimer = window.setTimeout(() => this.render(), 120);
  }

  render() {
    const L = (zh, en) => this.plugin.L(zh, en);
    const root = this.contentEl;
    root.empty();
    root.addClass("chm-view");

    const header = root.createDiv({ cls: "chm-header" });
    header.createEl("h2", { text: L("社团硬件管理", "Club Hardware Manager") });
    header.createEl("div", {
      cls: "chm-subtitle",
      text: L("资产、借还、作品，全部存成 Markdown", "Assets, loans and projects, all stored as Markdown"),
    });

    const actions = root.createDiv({ cls: "chm-actions" });
    const addButton = (text, cls, onClick) => {
      const b = actions.createEl("button", { text, cls: "chm-btn " + (cls || "") });
      b.addEventListener("click", onClick);
      return b;
    };
    addButton(L("新建资产", "New asset"), "mod-cta", () => new AssetModal(this.app, this.plugin, null, () => this.render()).open());
    addButton(L("借出", "Lend"), "", () => new LoanModal(this.app, this.plugin, () => this.render()).open());
    addButton(L("归还", "Return"), "", () => new LoanPickerModal(this.app, this.plugin, () => this.render()).open());
    addButton(L("新建作品", "New project"), "", () => new ProjectModal(this.app, this.plugin, null, () => this.render()).open());
    addButton(L("导出", "Export"), "", () => new ExportModal(this.app, this.plugin).open());

    const tabs = root.createDiv({ cls: "chm-tabs" });
    const tabDefs = [
      ["assets", L("资产", "Assets")],
      ["loans", L("借还", "Loans")],
      ["projects", L("作品", "Projects")],
      ["tools", L("工具", "Tools")],
    ];
    for (const [key, label] of tabDefs) {
      const btn = tabs.createEl("button", {
        text: label,
        cls: "chm-tab" + (this.tab === key ? " is-active" : ""),
      });
      btn.addEventListener("click", () => {
        this.tab = key;
        this.query = "";
        this.render();
      });
    }

    const content = root.createDiv({ cls: "chm-content" });
    if (this.tab === "assets") this.renderAssets(content);
    if (this.tab === "loans") this.renderLoans(content);
    if (this.tab === "projects") this.renderProjects(content);
    if (this.tab === "tools") this.renderTools(content);
  }

  renderSearch(content, placeholder) {
    const L = (zh, en) => this.plugin.L(zh, en);
    const bar = content.createDiv({ cls: "chm-searchbar" });
    const input = bar.createEl("input", {
      type: "search",
      cls: "chm-search",
      placeholder,
      value: this.query,
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        this.query = input.value.trim();
        this.render();
      }
    });
    const btn = bar.createEl("button", { text: L("搜索", "Search"), cls: "chm-btn" });
    btn.addEventListener("click", () => {
      this.query = input.value.trim();
      this.render();
    });
    if (this.query) {
      const clear = bar.createEl("button", { text: L("清除", "Clear"), cls: "chm-btn" });
      clear.addEventListener("click", () => {
        this.query = "";
        this.render();
      });
    }
  }

  matches(record, fields) {
    if (!this.query) return true;
    const hay = fields
      .map((key) => String(record[key] === null || record[key] === undefined ? "" : record[key]))
      .join(" ")
      .toLowerCase();
    return hay.includes(this.query.toLowerCase());
  }

  renderAssets(content) {
    const L = (zh, en) => this.plugin.L(zh, en);
    this.renderSearch(content, L("搜索编号、名称、位置、负责人…", "Search ID, name, location, owner…"));
    const rows = this.plugin
      .derivedAssets()
      .filter((a) => this.matches(a, ["id", "name", "category", "location", "owner", "status", "note"]));
    if (!rows.length) {
      this.emptyState(content, L("还没有资产，或没有匹配项。", "No assets yet, or no matches."), () => new AssetModal(this.app, this.plugin, null, () => this.render()).open());
      return;
    }
    const table = content.createEl("table", { cls: "chm-table" });
    const head = table.createTHead().insertRow();
    [L("编号", "ID"), L("名称", "Name"), L("总数", "Total"), L("在借", "On loan"), L("可借", "Available"), L("位置", "Location"), L("状态", "Status"), ""].forEach((h) => {
      const th = document.createElement("th");
      th.setText(h);
      head.appendChild(th);
    });
    const body = table.createTBody();
    for (const a of rows) {
      const tr = body.insertRow();
      this.cell(tr, a.id, "chm-mono");
      this.cell(tr, a.name);
      this.cell(tr, String(a.total));
      this.cell(tr, String(a.on));
      this.cell(tr, String(a.available), a.available === 0 ? "chm-muted" : "chm-ok");
      this.cell(tr, a.location);
      this.cell(tr, a.status);
      const act = tr.insertCell();
      this.rowButton(act, L("编辑", "Edit"), () => new AssetModal(this.app, this.plugin, a, () => this.render()).open());
      this.rowButton(act, L("借出", "Lend"), () => new LoanModal(this.app, this.plugin, () => this.render(), a.id).open());
      this.rowButton(act, L("打开", "Open"), () => this.openFile(a.file));
    }
  }

  renderLoans(content) {
    const L = (zh, en) => this.plugin.L(zh, en);
    this.renderSearch(content, L("搜索记录、物品、借用人、作品…", "Search record, item, borrower, project…"));
    const filter = content.createDiv({ cls: "chm-filter" });
    const select = filter.createEl("select", { cls: "dropdown" });
    [
      ["active", L("未归还", "Active")],
      ["overdue", L("逾期", "Overdue")],
      ["all", L("全部", "All")],
    ].forEach(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.text = label;
      option.selected = this.loanFilter === value;
      select.appendChild(option);
    });
    select.addEventListener("change", () => {
      this.loanFilter = select.value;
      this.render();
    });

    let rows = this.plugin.getLoans();
    if (this.loanFilter === "active") rows = rows.filter((l) => l.outstanding > 0);
    if (this.loanFilter === "overdue") rows = rows.filter((l) => l.overdueDays > 0);
    rows = rows.filter((l) => this.matches(l, ["id", "itemName", "borrower", "projectId", "purpose", "status", "note"]));
    if (!rows.length) {
      this.emptyState(content, L("没有匹配的借还记录。", "No matching loan records."), () => new LoanModal(this.app, this.plugin, () => this.render()).open());
      return;
    }
    const table = content.createEl("table", { cls: "chm-table" });
    const head = table.createTHead().insertRow();
    [L("记录", "Record"), L("物品", "Item"), L("借用人", "Borrower"), L("未还", "Out"), L("应还", "Due"), L("状态", "Status"), ""].forEach((h) => {
      const th = document.createElement("th");
      th.setText(h);
      head.appendChild(th);
    });
    const body = table.createTBody();
    for (const l of rows) {
      const tr = body.insertRow();
      this.cell(tr, l.id, "chm-mono");
      this.cell(tr, l.itemName);
      this.cell(tr, l.borrower);
      this.cell(tr, String(l.outstanding));
      this.cell(tr, l.due || "—", l.overdueDays > 0 ? "chm-danger" : "");
      this.cell(tr, l.overdueDays > 0 ? L("逾期 " + l.overdueDays + " 天", "Overdue " + l.overdueDays + "d") : l.status);
      const act = tr.insertCell();
      if (l.outstanding > 0) {
        this.rowButton(act, L("归还", "Return"), () => new ReturnModal(this.app, this.plugin, l, () => this.render()).open());
      }
      this.rowButton(act, L("打开", "Open"), () => this.openFile(l.file));
    }
  }

  renderProjects(content) {
    const L = (zh, en) => this.plugin.L(zh, en);
    this.renderSearch(content, L("搜索作品编号、名称、负责人、成员…", "Search project ID, name, owner, members…"));
    const rows = this.plugin
      .getProjects()
      .filter((p) => this.matches(p, ["id", "name", "status", "owner", "members", "desc"]));
    if (!rows.length) {
      this.emptyState(content, L("还没有作品，或没有匹配项。", "No projects yet, or no matches."), () => new ProjectModal(this.app, this.plugin, null, () => this.render()).open());
      return;
    }
    const table = content.createEl("table", { cls: "chm-table" });
    const head = table.createTHead().insertRow();
    [L("编号", "ID"), L("名称", "Name"), L("状态", "Status"), L("负责人", "Owner"), L("成员", "Members"), ""].forEach((h) => {
      const th = document.createElement("th");
      th.setText(h);
      head.appendChild(th);
    });
    const body = table.createTBody();
    for (const p of rows) {
      const tr = body.insertRow();
      this.cell(tr, p.id, "chm-mono");
      this.cell(tr, p.name);
      this.cell(tr, p.status);
      this.cell(tr, p.owner);
      this.cell(tr, p.members);
      const act = tr.insertCell();
      this.rowButton(act, L("编辑", "Edit"), () => new ProjectModal(this.app, this.plugin, p, () => this.render()).open());
      this.rowButton(act, L("打开", "Open"), () => this.openFile(p.file));
    }
  }

  renderTools(content) {
    const L = (zh, en) => this.plugin.L(zh, en);
    const box = content.createDiv({ cls: "chm-tools" });
    box.createEl("h3", { text: L("工具", "Tools") });
    const p = box.createEl("p", {
      text: L(
        "初始化文件夹会创建资产/借还/作品/导出目录和 README；不会覆盖已有文件。",
        "Initialize creates asset/loan/project/export folders and a README; existing files are never overwritten."
      ),
    });
    const init = box.createEl("button", { text: L("初始化文件夹", "Initialize folders"), cls: "chm-btn mod-cta" });
    init.addEventListener("click", () => this.plugin.initializeVault());
    const exportCsv = box.createEl("button", { text: L("导出资产为 CSV", "Export assets as CSV"), cls: "chm-btn" });
    exportCsv.addEventListener("click", () => new ExportModal(this.app, this.plugin, "assets").open());
    const settings = box.createEl("button", { text: L("打开插件设置", "Open settings"), cls: "chm-btn" });
    settings.addEventListener("click", () => {
      this.app.setting.open();
      this.app.setting.openTabById(this.plugin.manifest.id);
    });
    box.createEl("p", {
      cls: "chm-muted",
      text: L("数据只写入 Markdown；删除/重命名请在 Obsidian 文件列表操作。", "Data is written only to Markdown; delete or rename from the file explorer."),
    });
  }

  emptyState(content, text, onClick) {
    const L = (zh, en) => this.plugin.L(zh, en);
    const empty = content.createDiv({ cls: "chm-empty" });
    empty.createEl("p", { text });
    const btn = empty.createEl("button", { text: L("新建", "Create"), cls: "chm-btn mod-cta" });
    btn.addEventListener("click", onClick);
  }

  cell(tr, text, cls) {
    const td = tr.insertCell();
    td.setText(text === null || text === undefined || text === "" ? "—" : String(text));
    if (cls) td.addClass(cls);
    return td;
  }

  rowButton(td, text, onClick) {
    const btn = td.createEl("button", { text, cls: "chm-row-btn" });
    btn.addEventListener("click", onClick);
  }

  openFile(file) {
    this.app.workspace.getLeaf(false).openFile(file);
  }
}

class AssetModal extends Modal {
  constructor(app, plugin, asset, onDone) {
    super(app);
    this.plugin = plugin;
    this.asset = asset;
    this.onDone = onDone;
    this.data = {
      name: asset?.name || "",
      category: asset?.category || "",
      total: asset?.total ?? 1,
      unit: asset?.unit || "个",
      location: asset?.location || plugin.settings.defaultLocation,
      owner: asset?.owner || "",
      model: asset?.model || "",
      serial: asset?.serial || "",
      note: asset?.note || "",
      status: asset?.status || "正常",
      lendable: asset?.lendable ?? true,
    };
  }

  onOpen() {
    const L = (zh, en) => this.plugin.L(zh, en);
    this.titleEl.setText(this.asset ? L("编辑资产", "Edit asset") : L("新建资产", "New asset"));
    const c = this.contentEl;
    const text = (name, key, placeholder) =>
      new Setting(c).setName(name).addText((t) => {
        if (key === "total") t.inputEl.type = "number";
        t.setPlaceholder(placeholder || "")
          .setValue(String(this.data[key] ?? ""))
          .onChange((v) => (this.data[key] = key === "total" ? Math.max(0, Number(v) || 0) : v));
      });
    text(L("名称", "Name"), "name", L("例如：树莓派 4B", "e.g. Raspberry Pi 4B"));
    text(L("分类", "Category"), "category", L("传感器 / 主控板 / 工具…", "Sensor / board / tool…"));
    text(L("总数", "Total"), "total");
    text(L("单位", "Unit"), "unit");
    text(L("存放位置", "Location"), "location");
    text(L("负责人", "Owner"), "owner");
    text(L("品牌型号", "Model"), "model");
    text(L("备注", "Note"), "note");
    new Setting(c)
      .setName(L("可外借", "Lendable"))
      .addToggle((t) => t.setValue(Boolean(this.data.lendable)).onChange((v) => (this.data.lendable = v)));
    new Setting(c)
      .setName(L("状态", "Status"))
      .addDropdown((d) => {
        ["正常", "维修中", "停用", "报废"].forEach((s) => d.addOption(s, s));
        d.setValue(this.data.status);
        d.onChange((v) => (this.data.status = v));
      });
    new Setting(c)
      .addButton((b) =>
        b.setButtonText(L("保存", "Save")).setCta().onClick(async () => {
          if (!this.data.name.trim()) {
            new Notice(L("名称不能为空。", "Name is required."));
            return;
          }
          try {
            await this.plugin.saveAsset(this.data, this.asset);
            this.close();
            this.onDone?.();
          } catch (e) {
            new Notice(String(e.message || e));
          }
        })
      )
      .addButton((b) => b.setButtonText(L("取消", "Cancel")).onClick(() => this.close()));
  }

  onClose() {
    this.contentEl.empty();
  }
}

class LoanModal extends Modal {
  constructor(app, plugin, onDone, preselectId) {
    super(app);
    this.plugin = plugin;
    this.onDone = onDone;
    this.assets = plugin.derivedAssets();
    this.assetMap = new Map(this.assets.map((a) => [a.id, a]));
    this.projects = plugin.getProjects();
    this.projectSelect = null;
    this.assetSelect = null;
    this.selectedBox = null;
    this.selected = new Map();
    if (preselectId) this.selected.set(preselectId, 1);
    this.data = {
      borrower: "",
      contact: "",
      lent: today(),
      due: today(plugin.settings.defaultLoanDays || 7),
      purpose: "",
      projectId: "",
      handler: "",
      note: "",
    };
  }

  onOpen() {
    const L = (zh, en) => this.plugin.L(zh, en);
    this.titleEl.setText(L("借出登记", "New loan"));
    const c = this.contentEl;
    if (!this.assets.length) {
      c.createEl("p", { text: L("还没有资产，请先新建资产。", "No assets yet. Create an asset first.") });
      new Setting(c).addButton((b) => b.setButtonText(L("关闭", "Close")).onClick(() => this.close()));
      return;
    }
    const assetMap = this.assetMap;
    new Setting(c)
      .setName(L("资产（可多选）", "Assets (multi-select)"))
      .setDesc(
        L(
          "按住 Ctrl / Cmd 可多选，不限制数量；每项数量在下方单独设置。",
          "Hold Ctrl / Cmd to select multiple assets; no selection limit. Set each quantity below."
        )
      );
    const assetSelect = c.createEl("select", { cls: "chm-multiselect" });
    assetSelect.multiple = true;
    assetSelect.size = Math.min(12, Math.max(5, this.assets.length));
    this.assetSelect = assetSelect;
    for (const a of this.assets) {
      const option = document.createElement("option");
      option.value = a.id;
      option.text = a.id + " · " + a.name + " (" + L("可借", "available") + " " + a.available + ")";
      option.selected = this.selected.has(a.id);
      assetSelect.appendChild(option);
    }
    assetSelect.addEventListener("change", () => {
      const ids = Array.from(assetSelect.selectedOptions).map((o) => o.value);
      const next = new Map();
      for (const id of ids) next.set(id, this.selected.get(id) || 1);
      this.selected = next;
      this.renderSelectedItems();
    });
    this.selectedBox = c.createDiv({ cls: "chm-selected-list" });
    this.renderSelectedItems();
    new Setting(c).setName(L("借用人", "Borrower")).addText((t) => t.onChange((v) => (this.data.borrower = v)));
    new Setting(c).setName(L("联系方式", "Contact")).addText((t) => t.onChange((v) => (this.data.contact = v)));
    new Setting(c)
      .setName(L("借出日期", "Lent"))
      .addText((t) => t.setValue(this.data.lent).onChange((v) => (this.data.lent = v)));
    new Setting(c)
      .setName(L("应还日期", "Due"))
      .addText((t) => t.setValue(this.data.due).onChange((v) => (this.data.due = v)));
    new Setting(c).setName(L("用途", "Purpose")).addText((t) => t.onChange((v) => (this.data.purpose = v)));
    new Setting(c)
      .setName(L("关联作品", "Project"))
      .setDesc(
        this.projects.length
          ? L("可以选择已有作品，也可以直接新建。", "Pick an existing project or create one here.")
          : L("当前还没有作品；点右侧「新建作品」创建。", "No projects yet. Use “New project” on the right.")
      )
      .addDropdown((d) => {
        this.projectSelect = d;
        d.addOption("", L("不关联", "None"));
        for (const p of this.projects) d.addOption(p.id, p.id + " · " + p.name);
        d.setValue("");
        d.onChange((v) => (this.data.projectId = v));
      })
      .addButton((b) =>
        b.setButtonText(L("新建作品", "New project")).onClick(() => {
          new ProjectModal(this.app, this.plugin, null, (created) => {
            this.refreshProjectOptions(created?.id || "", created);
          }).open();
        })
      );
    new Setting(c).setName(L("经办人", "Handler")).addText((t) => t.onChange((v) => (this.data.handler = v)));
    new Setting(c).setName(L("备注", "Note")).addText((t) => t.onChange((v) => (this.data.note = v)));
    new Setting(c)
      .addButton((b) =>
        b.setButtonText(L("保存", "Save")).setCta().onClick(async () => {
          if (!this.data.borrower.trim()) {
            new Notice(L("借用人不能为空。", "Borrower is required."));
            return;
          }
          const items = [];
          for (const [id, qty] of this.selected) {
            const asset = assetMap.get(id);
            if (asset) items.push({ asset, qty: Math.max(1, Number(qty) || 1) });
          }
          if (!items.length) {
            new Notice(L("请至少选择一项资产。", "Choose at least one asset."));
            return;
          }
          const project = this.projects.find((p) => p.id === this.data.projectId);
          try {
            await this.plugin.createLoanBatch(items, {
              borrower: this.data.borrower,
              contact: this.data.contact,
              lent: this.data.lent,
              due: this.data.due,
              purpose: this.data.purpose,
              projectId: project ? project.id : "",
              projectLink: project ? "[[" + project.file.basename + "]]" : "",
              handler: this.data.handler,
              note: this.data.note,
            });
            this.close();
            this.onDone?.();
          } catch (e) {
            new Notice(String(e.message || e));
          }
        })
      )
      .addButton((b) => b.setButtonText(L("取消", "Cancel")).onClick(() => this.close()));
  }

  renderSelectedItems() {
    if (!this.selectedBox) return;
    const L = (zh, en) => this.plugin.L(zh, en);
    this.selectedBox.empty();
    if (!this.selected.size) {
      this.selectedBox.createEl("p", {
        cls: "chm-muted",
        text: L("尚未选择资产。按住 Ctrl / Cmd 可多选。", "No assets selected yet. Hold Ctrl / Cmd to select multiple."),
      });
      return;
    }
    for (const [id, qty] of this.selected) {
      const asset = this.assetMap.get(id);
      if (!asset) continue;
      const row = this.selectedBox.createDiv({ cls: "chm-selected-row" });
      row.createSpan({
        cls: "chm-selected-name",
        text: asset.id + " · " + asset.name + " (" + L("可借", "available") + " " + asset.available + ")",
      });
      const input = row.createEl("input", { cls: "chm-qty", type: "number" });
      input.min = "1";
      input.value = String(qty);
      input.addEventListener("change", () => {
        const value = Math.max(1, Number(input.value) || 1);
        this.selected.set(id, value);
        input.value = String(value);
      });
      const remove = row.createEl("button", { text: L("移除", "Remove"), cls: "chm-row-btn" });
      remove.addEventListener("click", () => {
        const option = Array.from(this.assetSelect.options).find((o) => o.value === id);
        if (option) option.selected = false;
        const ids = Array.from(this.assetSelect.selectedOptions).map((o) => o.value);
        const next = new Map();
        for (const selectedId of ids) next.set(selectedId, this.selected.get(selectedId) || 1);
        this.selected = next;
        this.renderSelectedItems();
      });
    }
  }

  refreshProjectOptions(selected, created) {
    if (!this.projectSelect) return;
    const L = (zh, en) => this.plugin.L(zh, en);
    this.projects = this.plugin.getProjects();
    if (selected && created?.file && !this.projects.some((p) => p.id === selected)) {
      this.projects.push({ id: selected, name: created.name || selected, file: created.file });
    }
    const selectEl = this.projectSelect.selectEl;
    while (selectEl.firstChild) selectEl.removeChild(selectEl.firstChild);
    this.projectSelect.addOption("", L("不关联", "None"));
    for (const p of this.projects) {
      this.projectSelect.addOption(p.id, p.id + " · " + p.name);
    }
    const valid = selected && this.projects.some((p) => p.id === selected);
    this.projectSelect.setValue(valid ? selected : "");
    this.data.projectId = valid ? selected : "";
  }

  onClose() {
    this.contentEl.empty();
  }
}

class ReturnModal extends Modal {
  constructor(app, plugin, loan, onDone) {
    super(app);
    this.plugin = plugin;
    this.loan = loan;
    this.onDone = onDone;
    this.qty = loan.outstanding;
    this.condition = "完好";
    this.handler = "";
    this.note = "";
  }

  onOpen() {
    const L = (zh, en) => this.plugin.L(zh, en);
    this.titleEl.setText(L("归还登记", "Return loan"));
    const c = this.contentEl;
    c.createEl("p", {
      text: this.loan.id + " · " + this.loan.itemName + " · " + this.loan.borrower + " · " + L("未还", "out") + " " + this.loan.outstanding,
    });
    new Setting(c)
      .setName(L("归还数量", "Quantity"))
      .addText((t) => {
        t.inputEl.type = "number";
        t.setValue(String(this.qty));
        t.onChange((v) => (this.qty = Math.max(1, Number(v) || 1)));
      });
    new Setting(c)
      .setName(L("归还情况", "Condition"))
      .addDropdown((d) => {
        ["完好", "损坏", "丢失", "部分损坏"].forEach((v) => d.addOption(v, v));
        d.setValue(this.condition);
        d.onChange((v) => (this.condition = v));
      });
    new Setting(c).setName(L("经办人", "Handler")).addText((t) => t.onChange((v) => (this.handler = v)));
    new Setting(c).setName(L("备注", "Note")).addText((t) => t.onChange((v) => (this.note = v)));
    new Setting(c)
      .addButton((b) =>
        b.setButtonText(L("确认归还", "Return")).setCta().onClick(async () => {
          try {
            await this.plugin.returnLoan(this.loan, this.qty, this.condition, this.handler, this.note);
            this.close();
            this.onDone?.();
          } catch (e) {
            new Notice(String(e.message || e));
          }
        })
      )
      .addButton((b) => b.setButtonText(L("取消", "Cancel")).onClick(() => this.close()));
  }

  onClose() {
    this.contentEl.empty();
  }
}

class LoanPickerModal extends Modal {
  constructor(app, plugin, onDone) {
    super(app);
    this.plugin = plugin;
    this.onDone = onDone;
  }

  onOpen() {
    const L = (zh, en) => this.plugin.L(zh, en);
    this.titleEl.setText(L("选择要归还的记录", "Choose a loan to return"));
    const c = this.contentEl;
    const loans = this.plugin.getLoans().filter((l) => l.outstanding > 0);
    if (!loans.length) {
      c.createEl("p", { text: L("当前没有未归还记录。", "No active loans.") });
      return;
    }
    for (const loan of loans) {
      new Setting(c)
        .setName(loan.id + " · " + loan.itemName)
        .setDesc(loan.borrower + " · " + L("未还", "out") + " " + loan.outstanding + " · " + (loan.due || "—"))
        .addButton((b) =>
          b.setButtonText(L("归还", "Return")).setCta().onClick(() => {
            this.close();
            new ReturnModal(this.app, this.plugin, loan, this.onDone).open();
          })
        );
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

class ProjectModal extends Modal {
  constructor(app, plugin, project, onDone) {
    super(app);
    this.plugin = plugin;
    this.project = project;
    this.onDone = onDone;
    this.data = {
      name: project?.name || "",
      status: project?.status || "构思",
      owner: project?.owner || "",
      members: project?.members || "",
      start: project?.start || today(),
      desc: project?.desc || "",
    };
  }

  onOpen() {
    const L = (zh, en) => this.plugin.L(zh, en);
    this.titleEl.setText(this.project ? L("编辑作品", "Edit project") : L("新建作品", "New project"));
    const c = this.contentEl;
    new Setting(c).setName(L("名称", "Name")).addText((t) => t.setValue(this.data.name).onChange((v) => (this.data.name = v)));
    new Setting(c)
      .setName(L("状态", "Status"))
      .addDropdown((d) => {
        ["构思", "制作中", "已完成", "已归档"].forEach((s) => d.addOption(s, s));
        d.setValue(this.data.status);
        d.onChange((v) => (this.data.status = v));
      });
    new Setting(c).setName(L("负责人", "Owner")).addText((t) => t.setValue(this.data.owner).onChange((v) => (this.data.owner = v)));
    new Setting(c).setName(L("成员", "Members")).addText((t) => t.setValue(this.data.members).onChange((v) => (this.data.members = v)));
    new Setting(c).setName(L("开始日期", "Start")).addText((t) => t.setValue(this.data.start).onChange((v) => (this.data.start = v)));
    new Setting(c).setName(L("简介", "Description")).addTextArea((t) => t.setValue(this.data.desc).onChange((v) => (this.data.desc = v)));
    new Setting(c)
      .addButton((b) =>
        b.setButtonText(L("保存", "Save")).setCta().onClick(async () => {
          if (!this.data.name.trim()) {
            new Notice(L("名称不能为空。", "Name is required."));
            return;
          }
          try {
            let result;
            if (this.project) {
              await this.app.fileManager.processFrontMatter(this.project.file, (fm) => {
                fm["名称"] = this.data.name;
                fm["状态"] = this.data.status;
                fm["负责人"] = this.data.owner;
                fm["成员"] = this.data.members;
                fm["开始日期"] = this.data.start;
                fm["简介"] = this.data.desc;
              });
              new Notice(L("作品已更新。", "Project updated."));
              result = { file: this.project.file, id: this.project.id, name: this.data.name };
            } else {
              result = await this.plugin.createProject(this.data);
              result.name = this.data.name;
            }
            this.close();
            this.onDone?.(result);
          } catch (e) {
            new Notice(String(e.message || e));
          }
        })
      )
      .addButton((b) => b.setButtonText(L("取消", "Cancel")).onClick(() => this.close()));
  }

  onClose() {
    this.contentEl.empty();
  }
}

class ExportModal extends Modal {
  constructor(app, plugin, defaultScope) {
    super(app);
    this.plugin = plugin;
    this.scope = defaultScope || "assets";
    this.format = "csv";
  }

  onOpen() {
    const L = (zh, en) => this.plugin.L(zh, en);
    this.titleEl.setText(L("导出记录", "Export records"));
    const c = this.contentEl;
    new Setting(c)
      .setName(L("内容", "Content"))
      .addDropdown((d) => {
        d.addOption("assets", L("资产", "Assets"));
        d.addOption("loans", L("借还", "Loans"));
        d.addOption("projects", L("作品", "Projects"));
        d.setValue(this.scope);
        d.onChange((v) => (this.scope = v));
      });
    new Setting(c)
      .setName(L("格式", "Format"))
      .addDropdown((d) => {
        d.addOption("csv", "CSV");
        d.addOption("md", "Markdown");
        d.setValue(this.format);
        d.onChange((v) => (this.format = v));
      });
    new Setting(c)
      .addButton((b) =>
        b.setButtonText(L("导出", "Export")).setCta().onClick(async () => {
          try {
            await this.plugin.exportRecords(this.scope, this.format);
            this.close();
          } catch (e) {
            new Notice(String(e.message || e));
          }
        })
      )
      .addButton((b) => b.setButtonText(L("取消", "Cancel")).onClick(() => this.close()));
  }

  onClose() {
    this.contentEl.empty();
  }
}

class ClubHardwareSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const L = (zh, en) => this.plugin.L(zh, en);
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: L("社团硬件管理设置", "Club Hardware Manager settings") });
    containerEl.createEl("p", {
      text: L(
        "路径相对于库根目录。已有系统可以把根目录指向现有文件夹，并把子目录改成 资产 / 借还 / 作品 / 导出。",
        "Paths are relative to the vault root. To use an existing system, point the root folder at it and set the subfolders to assets / loans / projects / exports."
      ),
    });

    const textSetting = (name, desc, key) => {
      new Setting(containerEl)
        .setName(name)
        .setDesc(desc)
        .addText((t) =>
          t.setValue(this.plugin.settings[key] || "").onChange(async (v) => {
            this.plugin.settings[key] = v.trim();
            await this.plugin.saveSettings();
          })
        );
    };

    textSetting(L("根目录", "Root folder"), L("例如：Club Hardware Manager", "e.g. Club Hardware Manager"), "rootFolder");
    textSetting(L("资产子目录", "Assets subfolder"), L("默认 assets", "default assets"), "assetFolder");
    textSetting(L("借还子目录", "Loans subfolder"), L("默认 loans", "default loans"), "loanFolder");
    textSetting(L("作品子目录", "Projects subfolder"), L("默认 projects", "default projects"), "projectFolder");
    textSetting(L("导出子目录", "Exports subfolder"), L("默认 exports", "default exports"), "exportFolder");

    new Setting(containerEl)
      .setName(L("语言", "Language"))
      .setDesc(L("自动跟随 Obsidian，或强制中文/英文。", "Follow Obsidian, or force Chinese/English."))
      .addDropdown((d) => {
        d.addOption("auto", L("自动", "Auto"));
        d.addOption("zh", "中文");
        d.addOption("en", "English");
        d.setValue(this.plugin.settings.language);
        d.onChange(async (v) => {
          this.plugin.settings.language = v;
          await this.plugin.saveSettings();
          this.display();
        });
      });

    new Setting(containerEl)
      .setName(L("默认存放位置", "Default location"))
      .addText((t) =>
        t.setValue(this.plugin.settings.defaultLocation).onChange(async (v) => {
          this.plugin.settings.defaultLocation = v.trim();
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName(L("默认借期（天）", "Default loan days"))
      .addText((t) => {
        t.inputEl.type = "number";
        t.setValue(String(this.plugin.settings.defaultLoanDays));
        t.onChange(async (v) => {
          this.plugin.settings.defaultLoanDays = Math.max(1, Number(v) || 7);
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .addButton((b) =>
        b.setButtonText(L("初始化文件夹", "Initialize folders")).setCta().onClick(async () => {
          await this.plugin.initializeVault();
        })
      )
      .addButton((b) =>
        b.setButtonText(L("打开管理台", "Open manager")).onClick(() => this.plugin.openManager())
      );
  }
}

module.exports = ClubHardwareManagerPlugin;
