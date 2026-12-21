# Standalone canvas preview

The preview runs the exact same `src/client/App.tsx` used inside the DSH Web GUI,
with a mock `OrchestratorClient` (no host, no network, no DSH).

## Run

```bash
node scripts/build-preview.mjs   # esbuild -> preview/dist/app.js + index.html (React bundled)
node scripts/serve-preview.mjs   # http://127.0.0.1:4173
```

Query parameters:

| Param | Effect |
|---|---|
| `?lang=ru` / `?lang=en` | Force the UI language (otherwise `navigator.language`; RU default for ru, EN otherwise). |
| `?theme=dark` / `?theme=light` | Initial theme; the header has a theme toggle (persisted in localStorage). |
| `?empty=1` | Start with no runs to inspect the empty state and the "Start demo run" CTA. |

## Mock behaviour

- The default fixture is a fullstack CSV-export run mid-flight with tasks in
  every board column, multi-round reviews, findings with evidence and required
  fixes, checks, criteria traces, artifacts, event history, roles, skills
  (including quarantined imports), playbooks, settings, and Jev status.
- A second, completed bugfix run is Jev-routed and shows the final gate.
- A third, verbose final-gate escalation run (`run-verbose-final-5e2a`) demonstrates the compact <=500-char plaque and the scrollable details modal.
- A fourth, simple LeetCode-style function run (`run-simple-code-2060`) demonstrates the artifact viewer code-output mode (solution.js highlighted by default) vs the project hierarchy mode of the bugfix run.
- Mutations are real against the in-memory state: role/skill/settings edits,
  skill import into quarantine, retry, manual accept with a reason, cancel run.
- New demo runs advance one step per poll (1s while active), including one
  revise → rework → pass loop, so the board visibly moves.
- Jev test simulates a probe: local URLs (`127.0.0.1` / `localhost`) are
  reported reachable, other URLs fall back; no real network request is made.
- The header carries a "Preview · mock data" badge. Nothing here claims to be a
  live DSH run.

## Screenshots

`scripts/artifact-view-check.mjs` exercises the artifact Markdown/code/project views and writes `artifact-*.png`.

`preview/screenshot.mjs` captures the board, task detail, team, skills,
settings, empty state, mobile board, and RU/dark variants into
`docs/assets/canvas-preview*.png` using Playwright when it is available locally.
It also asserts that the inspector does not auto-open, that card click opens it
and Escape closes it, and that the required tabs and states render:

```bash
node scripts/serve-preview.mjs &
node preview/screenshot.mjs
```

| File | View |
|---|---|
| `docs/assets/canvas-preview.png` | EN board, light, full preview width |
| `docs/assets/canvas-preview-detail.png` | Blocked task inspector (findings, actions) |
| `docs/assets/canvas-preview-team.png` | Team tab |
| `docs/assets/canvas-preview-skills.png` | Skills tab with a quarantined import |
| `docs/assets/canvas-preview-settings.png` | Settings after a Jev connection test |
| `docs/assets/canvas-preview-ru.png` | RU board |
| `docs/assets/canvas-preview-dark.png` | Dark theme board |
| `docs/assets/canvas-preview-empty.png` | Empty state with demo CTA |
| `docs/assets/canvas-preview-mobile.png` | Mobile board (horizontal scroll) |
| `docs/assets/final-gate-compact-ru.png` | Compact final-gate plaque with a <=500-char plain brief (verbose run, RU) |
| `docs/assets/final-gate-modal-ru.png` | Final-gate details modal: full verdict, findings, criteria, human actions (scrollable) |
| `docs/assets/final-gate-board-scroll-ru.png` | Whole-board scroll with the inspector opened after scrolling |
| `docs/assets/final-gate-modal-mobile-ru.png` | Mobile final-gate modal (internally scrollable) |
| `docs/assets/artifact-viewer-simple-code-ru.png` | Artifact viewer, simple function task: solution code output by default |
| `docs/assets/artifact-viewer-project-ru.png` | Artifact viewer, project task: file hierarchy + highlighted code |
| `docs/assets/artifact-viewer-markdown-ru.png` | Artifact viewer, README rendered by the Markdown viewer |
| `docs/assets/artifact-modal-simple-code-ru.png` | Artifacts modal, simple task: code output + Markdown docs |
| `docs/assets/artifact-modal-project-ru.png` | Artifacts modal, project task: project tree, code and docs |

Screenshots copied from other verification runs (`canvas-board-*.png`,
`canvas-detail.png`, `team.png`, `skills.png`, `settings.png`,
`dsh-real-canvas.png`) are kept alongside these.
