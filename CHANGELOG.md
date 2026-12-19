# Changelog

## 0.1.2 — 2026-12-19

- A single loan can now include **multiple assets** (multi-select, no selection limit).
- Each selected asset has its own quantity and gets its own loan record.
- Records created together share a `批次号` (batch ID) for grouping.
- Existing single-item loan flow and dashboards remain compatible.

## 0.1.1 — 2026-12-19

- Loan dialog: add a **New project** button next to the project dropdown.
- After creating a project from the loan dialog, it is selected automatically.
- Project dropdown now shows a helpful hint when no projects exist yet.

## 0.1.0 — 2026-12-05

Initial public release.

- Bilingual (English / 中文) manager view with tabs for assets, loans and projects.
- Create and edit assets; lend and return items, including partial returns.
- Link loans to projects.
- Search and filter records.
- Export assets, loans and projects to CSV or Markdown.
- Ribbon icon, command palette commands, status bar summary and settings tab.
- Plain Markdown storage compatible with the original Chinese field schema.
- Mobile-friendly, no build step, no Dataview/Templater dependency for the manager.
