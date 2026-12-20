/**
 * Orchestrator canvas styles — Skills panel.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const SKILLS_CSS = `
/* Skills */
.orch-skills-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.orch-import-form {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 420px;
  min-width: 240px;
  flex-wrap: wrap;
}
.orch-import-form .orch-input {
  flex: 1 1 220px;
  min-width: 160px;
}
.orch-import-form .orch-input.orch-import-tags {
  flex: 0 1 130px;
  min-width: 100px;
}
.orch-skills-layout {
  display: grid;
  grid-template-columns: minmax(260px, 340px) minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}
.orch-skill-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px;
  max-height: min(64vh, 620px);
  overflow-y: auto;
}
.orch-skill-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  text-align: left;
  font: inherit;
  padding: 7px 8px;
  border-radius: 9px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--orch-ink);
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
}
.orch-skill-item:hover {
  background: var(--orch-surface-2);
}
.orch-skill-item[aria-current="true"] {
  background: var(--orch-accent-soft);
  border-color: var(--orch-accent-border);
}
.orch-skill-item:focus-visible {
  outline: 2px solid var(--orch-focus);
  outline-offset: -1px;
}
.orch-skill-item-top {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  min-width: 0;
}
.orch-skill-name {
  font-size: 12px;
  font-weight: 680;
  color: var(--orch-ink);
  overflow-wrap: anywhere;
}
.orch-skill-version {
  font-family: var(--orch-mono);
  font-size: 8.5px;
  color: var(--orch-ink-3);
}
.orch-skill-desc {
  font-size: 10.5px;
  line-height: 1.38;
  color: var(--orch-ink-3);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.orch-skill-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  margin-top: 1px;
}
.orch-tag {
  font-size: 9px;
  line-height: 1.2;
  color: var(--orch-ink-3);
  background: var(--orch-surface-3);
  border: 1px solid var(--orch-line);
  padding: 1px 4px;
  border-radius: 4px;
  white-space: nowrap;
}
.orch-skill-list-empty {
  padding: 22px 12px;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--orch-ink-3);
  font-size: 11.5px;
}
.orch-skill-list-count {
  padding: 0 9px 8px;
  font-size: 9.5px;
  color: var(--orch-ink-3);
  letter-spacing: 0.03em;
}
.orch-search-field {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 auto;
  min-width: 150px;
}
.orch-search-field .orch-icon {
  position: absolute;
  left: 9px;
  color: var(--orch-ink-3);
  pointer-events: none;
}
.orch-search-field .orch-input {
  padding-left: 29px;
}
.orch-filter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 7px 10px 8px;
  border-bottom: 1px solid var(--orch-line);
}
.orch-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: inherit;
  font-size: 10px;
  font-weight: 650;
  color: var(--orch-ink-2);
  background: var(--orch-surface);
  border: 1px solid var(--orch-line);
  border-radius: 999px;
  padding: 3px 7px;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}
.orch-filter-chip:hover {
  border-color: var(--orch-line-strong);
  color: var(--orch-ink);
}
.orch-filter-chip[aria-pressed="true"] {
  background: var(--orch-accent-soft);
  border-color: var(--orch-accent-border);
  color: var(--orch-accent-strong);
}
.orch-filter-chip-count {
  font-size: 8.5px;
  font-variant-numeric: tabular-nums;
  opacity: 0.7;
}
.orch-editor-card {
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.orch-editor-empty {
  padding: 42px 18px;
  text-align: center;
  color: var(--orch-ink-3);
  font-size: 12px;
}
.orch-editor-body {
  padding: 12px 13px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.orch-editor-foot {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding: 9px 13px;
  border-top: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  border-radius: 0 0 14px 14px;
  min-height: 48px;
}
.orch-editor-foot-spacer {
  flex: 1 1 auto;
}
.orch-meta-chips {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.orch-role-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.orch-quarantine-banner {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 10px;
  border-radius: 10px;
  border: 1px solid var(--orch-danger-border);
  background: var(--orch-danger-bg);
  color: var(--orch-danger);
  font-size: 11px;
  line-height: 1.45;
}
.orch-quarantine-banner .orch-icon {
  margin-top: 1px;
  flex: none;
}
.orch-quarantine-banner strong {
  display: block;
  font-weight: 750;
  font-size: 11.5px;
  margin-bottom: 1px;
}
.orch-import-result {
  margin: 0 0 2px;
}
`
