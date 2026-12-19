# Community tools (human-gated PRs)

This directory is the target for tool PRs opened by the teamlead `tool_pr` playbook. A PR adds exactly three files for a slug `<id>`:

- `src/host/community-tools/<id>.ts` — a DSH tool module: `export default function register(ctx, service)` that calls `ctx.tools.register(defineTool({ name, description, parameters, output, execute }))`.
- `test/community-tool-<id>.test.ts` — `node:test` test.
- `docs/tools/<id>.md` — user/security docs.

The orchestrator only **opens** the pull request; it never merges it. A human reviews the diff, waits for `pnpm verify` to be green, and merges. After merge and the next build/release, `src/host/community-tools.ts` dynamically imports every module in this directory (compiled to `lib/host/community-tools/`) and calls its default registrar at plugin startup.

Rules enforced before a PR is opened: read-only/bounded tool, only OrchestratorService public read methods, no network/process/filesystem/dynamic execution/env/secrets/suppressions. See `src/core/tool-pr.ts` for the exact validator.
