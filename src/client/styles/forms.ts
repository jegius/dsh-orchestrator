/**
 * Orchestrator canvas styles — Form primitives.
 *
 * Part of the injected ORCHESTRATOR_CSS bundle; order is fixed by src/client/styles.ts.
 */
export const FORMS_CSS = `
/* Form primitives */
.orch-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.orch-label {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--orch-ink-2);
  letter-spacing: 0.01em;
}
.orch-label .orch-optional {
  font-weight: 500;
  color: var(--orch-ink-3);
  font-size: 9.5px;
}
.orch-input,
.orch-select,
.orch-textarea {
  width: 100%;
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  color: var(--orch-ink);
  background: var(--orch-input-bg);
  border: 1px solid var(--orch-line-strong);
  border-radius: 8px;
  padding: 7px 9px;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.orch-input::placeholder,
.orch-textarea::placeholder {
  color: var(--orch-ink-3);
  opacity: 0.78;
}
.orch-input:hover,
.orch-textarea:hover {
  border-color: color-mix(in srgb, var(--orch-ink-3) 60%, transparent);
}
.orch-input:focus-visible,
.orch-select:focus-visible,
.orch-textarea:focus-visible {
  outline: none;
  border-color: var(--orch-accent);
  box-shadow: 0 0 0 3px var(--orch-accent-soft);
}
.orch-input[aria-invalid="true"],
.orch-textarea[aria-invalid="true"] {
  border-color: var(--orch-danger);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--orch-danger) 14%, transparent);
}
.orch-input:disabled,
.orch-select:disabled,
.orch-textarea:disabled {
  opacity: 0.68;
  cursor: not-allowed;
  background: var(--orch-surface-2);
}
.orch-textarea {
  resize: vertical;
  min-height: 80px;
}
.orch-textarea.orch-code-input {
  font-family: var(--orch-mono);
  font-size: 11px;
  line-height: 1.55;
  min-height: 300px;
  tab-size: 2;
}
.orch-textarea.orch-textarea-sm {
  min-height: 64px;
}
.orch-select {
  appearance: none;
  -webkit-appearance: none;
  background-image: linear-gradient(45deg, transparent 50%, var(--orch-ink-3) 50%), linear-gradient(135deg, var(--orch-ink-3) 50%, transparent 50%);
  background-position: calc(100% - 14px) calc(50% - 1px), calc(100% - 9px) calc(50% - 1px);
  background-size: 5px 5px, 5px 5px;
  background-repeat: no-repeat;
  padding-right: 28px;
  cursor: pointer;
}
.orch-hint {
  font-size: 10px;
  line-height: 1.42;
  color: var(--orch-ink-3);
}
.orch-error-text {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  font-size: 10.5px;
  line-height: 1.4;
  color: var(--orch-danger);
}
.orch-error-text .orch-icon {
  margin-top: 1px;
  flex: none;
}
.orch-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 9px;
  align-items: start;
}
.orch-form-grid-4 {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 9px;
  align-items: start;
}
.orch-form-grid-tight {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.orch-form-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
  align-items: start;
}
.orch-span-2 {
  grid-column: 1 / -1;
}
.orch-seg {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 9px;
  border: 1px solid var(--orch-line);
  background: var(--orch-surface-2);
  flex-wrap: wrap;
}
.orch-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font: inherit;
  font-size: 11px;
  font-weight: 650;
  color: var(--orch-ink-2);
  background: transparent;
  border: 1px solid transparent;
  border-radius: 7px;
  padding: 5px 9px;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
}
.orch-seg-btn:hover {
  color: var(--orch-ink);
}
.orch-seg-btn[aria-pressed="true"],
.orch-seg-btn[aria-checked="true"] {
  background: var(--orch-surface);
  color: var(--orch-ink);
  border-color: var(--orch-line);
  box-shadow: var(--orch-tab-shadow);
}
.orch-seg-btn:focus-visible {
  outline: 2px solid var(--orch-focus);
  outline-offset: 1px;
}
.orch-switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  color: var(--orch-ink-2);
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
}
.orch-switch input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
  pointer-events: none;
}
.orch-switch-track {
  position: relative;
  width: 28px;
  height: 16px;
  border-radius: 999px;
  background: var(--orch-surface-3);
  border: 1px solid var(--orch-line-strong);
  transition: background 0.16s ease, border-color 0.16s ease;
  flex: none;
}
.orch-switch-thumb {
  position: absolute;
  top: 1px;
  left: 1px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--orch-surface);
  border: 1px solid var(--orch-line-strong);
  box-shadow: 0 1px 2px rgba(16, 24, 40, 0.2);
  transition: transform 0.16s ease, background 0.16s ease;
}
.orch-switch input:checked + .orch-switch-track {
  background: var(--orch-accent);
  border-color: var(--orch-accent);
}
.orch-switch input:checked + .orch-switch-track .orch-switch-thumb {
  transform: translateX(12px);
  background: var(--orch-btn-ink);
  border-color: transparent;
}
.orch-switch input:focus-visible + .orch-switch-track {
  outline: 2px solid var(--orch-focus);
  outline-offset: 2px;
}
.orch-switch input:disabled + .orch-switch-track {
  opacity: 0.55;
}
`
