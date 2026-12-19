# DSH 0.2.2-rc.3 plugin contract — verified hello-plugin recipe

**Status:** verified end-to-end on 2026-12-19 against the installed DSH **0.2.2-rc.3** runtime.
**Spike package:** `spikes/hello-plugin` — package name `dsh-orchestrator-hello` (a Kanban board service + authenticated HTTP/SSE routes + `sidebar.panellist` / `main` UI).
**Purpose:** the contract the final `dsh-orchestrator` product package should follow. Everything below marked **verified** was executed; unverified items are listed explicitly in Section 11.

**TL;DR recipe**

1. Ship **one npm package** that is both a bundle and a client-module package: `dsh.bundle.patch` + `dsh.client` + `exports["./client"]` + host entry `lib/index.js` + browser bundle `lib/client.js`.
2. `cordis.patch.yml` inserts one host row whose `name` **equals the package name**; that same name is the browser bundle factory id and the graph entry id.
3. Host half: function plugin (`name`/`inject`/`apply`). Provide services with `ctx.provide(name, value)`; register HTTP routes inside `ctx.inject(['connection'], scope => …)` using `scope.connection.fetch.register({ path: '/api/<endpoint>', methods, requestBody, fetch })`. **The path must include the `/api` prefix.** Only `GET`, `HEAD` and `POST` are accepted; **PUT/PATCH/DELETE are not supported**.
4. Browser half: esbuild bundles `src/client/index.tsx` into a CJS closure factory `window.__ModuleLoader__.load({ id: "<package>", factory: (require) => { … return module.exports } })`; only the 0.2.2-rc.3 platform seeds (plus React) may stay `require`-able.
5. Client `inject = ['slots', 'layout']`; register `main` (keyed, `key = id`) and `sidebar.panellist` (list, `id = same id`). The sidebar calls `ctx.layout.selectPanel(id)` itself; use `ctx.layout.selectPanel(null)` to return to the conversation. Inline styles are sufficient (no CSS module toolchain).
6. Browser data path: same-origin relative `fetch('api/…')` (resolved against `document.baseURI`) carries Connection's HttpOnly browser cookie automatically. JSON request/response + SSE by reading `response.body` with `AbortController`; no token handling in plugin code.
7. Build: host `tsc` → `lib/*.js` + `lib/types`; client `tsc --noEmit` typecheck + esbuild closure factory → `lib/client.js`. Install into a scratch profile with `DSH_HOME=<scratch> dsh plugin --profile web add <absolute path>`; verify with `--dump-config`, then boot a scratch Web host and run the browser E2E.

---

## 1. Target environment and evidence

| Item | Value |
|---|---|
| Installed Desktop | 0.2.2-rc.3; profile `~/.dsh/profiles/desktop` uses bundles `@deepseek-ai/dsh-base` + `@deepseek-ai/dsh-web-app` |
| Runtime used for verification | extracted installed runtime: `/tmp/dsh-extract/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js` (`--version` → `0.2.2-rc.3`) |
| Docs inspected | `/tmp/dsh-extract/dsh/node_modules/@deepseek-ai/dsh/docs` (client-modules, slots, web-client, web-server, plugin publish/develop), package `src` + `lib` in the extracted runtime |
| Reference plugin | `/tmp/dsh-agent-teams` (mature 0.2.x third-party plugin; its patterns were cross-checked, not copied wholesale) |
| Node / pnpm / TS | Node `v22.21.1`, pnpm `10.33.2`, TypeScript `5.9.3`, esbuild `0.25.12`, React `18.3.1` |
| npm registry | `@deepseek-ai/*@0.2.2-rc.3` and `@deepseek-ai/cordis@4.1.0` are available; spike devDependencies were installed from npm |
| Scratch profile | `DSH_HOME=/tmp/dsh-orchestrator-spike-home`, profile `web`, port `38765`; the real desktop profile was **not** modified |

> Do not use the interrupted npx cache in this environment as the verification runtime: an earlier `npx -p @deepseek-ai/dsh@0.2.2-rc.3` install was killed by a 120 s tool timeout and left missing `zod` files, so booting from `~/.npm/_npx/27d62a46ca90c6e5` failed on unrelated packages. The extracted installed runtime is complete and was used for all integration evidence. If you prefer npm, do a clean non-interrupted install of `@deepseek-ai/dsh@0.2.2-rc.3`.

---

## 2. What a runnable plugin is in 0.2.2-rc.3

A plugin is an npm package that can play two roles at once:

- **Host half** — Node ESM entry resolved from the Loader row in the bundle patch (`"main": "lib/index.js"`). It runs in the Cordis host composition.
- **Client half** — a browser bundle at `exports["./client"]`. `@deepseek-ai/dsh-client-modules` scans live Loader entries, reads each owning package's `package.json`, and for every declaration with `dsh.client.platform === "web"` composes a `window.__DSH_BOOT__` graph row and serves `/plugins/??<package>/client.js&rev=<rev>`.

There is **no separate registry install step** for the client half: installing the bundle into a profile and mounting its host row puts both halves in the same composition.

Verified boot graph row for the spike (`window.__DSH_BOOT__` in the authenticated index HTML, 76 entries):

```json
{
  "id": "dsh-orchestrator-hello",
  "url": "plugins/??dsh-orchestrator-hello/client.js&rev=1a6f1d3604c1",
  "rev": "1a6f1d3604c1",
  "inject": [
    "@deepseek-ai/dsh-client-ui-layout",
    "@deepseek-ai/dsh-client-ui-renderer",
    "@deepseek-ai/dsh-client-ui-sidebar"
  ]
}
```

The `url` is **document-relative** (no leading `/`); the page resolves it to `http://127.0.0.1:38765/plugins/??…`. The release anchor was `{"version":"0.2.2-rc.3","commit":"6b729fe"}`.

---

## 3. Package manifest (exact working config)

File: `../spikes/hello-plugin/package.json`

```json
{
  "name": "dsh-orchestrator-hello",
  "version": "0.0.1",
  "description": "Verified minimal DSH 0.2.2-rc.3 host+client bundle spike: Kanban board service with authenticated HTTP/SSE routes and sidebar/main panels.",
  "private": true,
  "type": "module",
  "main": "lib/index.js",
  "types": "lib/types/index.d.ts",
  "exports": {
    ".": {
      "types": "./lib/types/index.d.ts",
      "default": "./lib/index.js"
    },
    "./client": {
      "default": "./lib/client.js"
    },
    "./cordis.patch.yml": "./cordis.patch.yml",
    "./package.json": "./package.json"
  },
  "files": ["lib", "cordis.patch.yml"],
  "engines": {
    "node": ">=22.19.0 || >=24",
    "dsh": ">=0.2.2-rc.3 <0.3.0-0"
  },
  "dsh": {
    "manifestVersion": 1,
    "bundle": { "patch": "./cordis.patch.yml" },
    "client": {
      "platform": "web",
      "inject": [
        "@deepseek-ai/dsh-client-ui-layout",
        "@deepseek-ai/dsh-client-ui-renderer",
        "@deepseek-ai/dsh-client-ui-sidebar"
      ]
    }
  },
  "peerDependencies": {
    "@deepseek-ai/cordis": "~4.1.0",
    "@deepseek-ai/dsh-client-connection": ">=0.2.2-rc.3 <0.3.0-0",
    "@deepseek-ai/dsh-client-ui-layout": ">=0.2.2-rc.3 <0.3.0-0",
    "@deepseek-ai/dsh-client-ui-renderer": ">=0.2.2-rc.3 <0.3.0-0",
    "@deepseek-ai/dsh-client-ui-sidebar": ">=0.2.2-rc.3 <0.3.0-0",
    "@deepseek-ai/dsh-client-ui-slots": ">=0.2.2-rc.3 <0.3.0-0",
    "react": "^18.2.0 || ^19.0.0"
  },
  "devDependencies": {
    "@deepseek-ai/cordis": "4.1.0",
    "@deepseek-ai/dsh-client-connection": "0.2.2-rc.3",
    "@deepseek-ai/dsh-client-ui-layout": "0.2.2-rc.3",
    "@deepseek-ai/dsh-client-ui-renderer": "0.2.2-rc.3",
    "@deepseek-ai/dsh-client-ui-sidebar": "0.2.2-rc.3",
    "@deepseek-ai/dsh-client-ui-slots": "0.2.2-rc.3",
    "@types/node": "^24.13.3",
    "@types/react": "~18.3.1",
    "@types/react-dom": "^18.3.7",
    "esbuild": "^0.25.0",
    "react": "18.3.1",
    "react-dom": "18.3.1",
    "semver": "^7.7.2",
    "typescript": "^5.9.3"
  }
}
```

Field notes:

- **`dsh.bundle.patch`** — required for the package to be recognized as a bundle layer by `dsh plugin add` / boot. `files` must include `cordis.patch.yml` and `lib`.
- **`dsh.client.platform`** — must be `"web"`. A non-web/missing declaration means the package is never scanned into the browser roster.
- **`dsh.client.inject`** — *informational package-name dependencies, not Cordis service injection* (JSDoc in `dsh-package-manifest/src/types.ts`). It makes those package rows arrive before ours and feeds graph composition. It is **not** how `ctx.slots` / `ctx.layout` are awaited; service injection is the client plugin's `export const inject`. Listing `ui-layout` + `ui-sidebar` (+ `ui-renderer`, the provider of `ctx.slots`) is enough for this UI.
- **`exports["./client"]`** — hard requirement for scanning. `client-modules` accepts a string or an object with a string `default`; `types` is ignored at runtime. Missing export or missing bundle throws during composition.
- **`exports["."]`** — host entry. `main` matches.
- **`engines.dsh`** — enforced by app-boot `evaluatePluginCompatibility()` (for profiles/plugin manager). It is declared **alone** when present: DSH peers are ignored for compatibility checks. See the prerelease trap below.
- **`peerDependencies`** — these are *not* installed into the profile because the shipped profile's `pnpm-workspace.yaml` sets `autoInstallPeers: false`. They document shared runtime packages and let DSH resolve runtime instances. The spike host has **zero runtime `@deepseek-ai/*` imports** (types only), and the client bundle requires only `react` + `react/jsx-runtime` seeds, so peer resolution cannot break the spike.
- **Seed-only modules** `@deepseek-ai/dsh-client-store`, `@deepseek-ai/dsh-client-ui-slots`, `@deepseek-ai/dsh-client-ui-primitives`, `@deepseek-ai/dsh-client-ui-dockkit` are **not present on disk** in the installed runtime (`/tmp/dsh-extract/dsh/node_modules/@deepseek-ai` does not contain them); they are bundled into the shell and exposed through the browser module table. The npm packages exist for types, so declare them as peers/devDeps if you import their types, but never runtime-import them from another plugin bundle.
- **`devDependencies`** are for typecheck/build only. `files` excludes them; a linked checkout keeps its own `node_modules`. Pin the DSH packages to `0.2.2-rc.3` and `@deepseek-ai/cordis` to `4.1.0` (the runtime version; npm also has newer 4.2.x — don't float it).
- `dsh.manifestVersion: 1` is accepted by install/boot and is optional/unenforced in 0.2.2-rc.3.

### 3.1 `engines.dsh` prerelease trap (verified with the same `semver` options DSH uses)

DSH checks `semver.satisfies(runtimeVersion, range, { includePrerelease: true })` (`dsh-app-boot/src/plugin-compatibility.ts`). With `includePrerelease: true`, a range ending at `<0.3.0` **includes `0.3.0-rc.4`** because `0.3.0-rc.4 < 0.3.0`:

| Runtime version | `>=0.2.2-rc.3 <0.3.0` | `>=0.2.2-rc.3 <0.3.0-0` |
|---|---|---|
| `0.2.2-rc.3` (installed) | pass | pass |
| `0.2.2-rc.4` | pass | pass |
| `0.2.3-alpha.1` | pass | pass |
| `0.3.0-rc.4` | **pass (probably unintended)** | **reject** |

**Recommendation:** use `">=0.2.2-rc.3 <0.3.0-0"`. The product root currently has `">=0.2.2-rc.3 <0.3.0"` (and DSH peers with `<0.3.0`) — since `engines.dsh` decides compatibility alone, only the `engines.dsh` range gates installation, but align both for clarity.

---

## 4. `cordis.patch.yml`, profile install and `--dump-config`

File: `../spikes/hello-plugin/cordis.patch.yml`

```yaml
- insert:
    - id: orchestrator-hello
      name: dsh-orchestrator-hello
```

- `name` **must equal the npm package name**: `dsh-client-modules` resolves the package manifest through the Loader row's module specifier; the factory id and graph row id are the package name too. A mismatch fails only later (host may load; browser bundle never registers/loads).
- The row id is global; pick something stable (product `cordis.patch.yml` uses `orchestrator`).
- A bundle patch is a top-level YAML array; `insert` appends rows. Later layers (profile `cordis.patch.yml`, home layer, `--patch`) override rows by `id`, replacing the **whole** `config`. Keep `dsh.bundle.patch` pointing at the patch file; `patch` may also be a list.
- `insert`ing a row after `dsh-web-app` means the new row is created after the shipped client rows; Cordis service injection and `ctx.slots.inject` handle declaration/activation ordering.

### 4.1 Creating the scratch profile and installing

Verified commands (scratch home only; never the real desktop profile):

```sh
export DSH_HOME=/tmp/dsh-orchestrator-spike-home
DSH=/tmp/dsh-extract/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js

# 1) Create the profile from the shipped 'web' template (dsh-base + dsh-web-app).
node "$DSH" web --help >/dev/null

# 2) Install the local checkout as a bundle. This runs pnpm in the profile and
#    appends the package to dsh.profile.bundles.
node "$DSH" plugin --profile web add /Users/alfa/IdeaProjects/dsh-orchestrator/spikes/hello-plugin

# 3) Offline composition check.
node "$DSH" --profile web --dump-config | grep -A4 'dsh-orchestrator-hello'
```

Observed:

- `plugin add` output: `+ dsh-orchestrator-hello link:/Users/alfa/IdeaProjects/dsh-orchestrator/spikes/hello-plugin`.
- Profile `package.json` afterwards:
  ```json
  {
    "name": "dsh-profile-web",
    "private": true,
    "dependencies": {
      "dsh-orchestrator-hello": "link:/Users/alfa/IdeaProjects/dsh-orchestrator/spikes/hello-plugin"
    },
    "dsh": {
      "profile": {
        "bundles": [
          "@deepseek-ai/dsh-base",
          "@deepseek-ai/dsh-web-app",
          "dsh-orchestrator-hello"
        ]
      }
    }
  }
  ```
- `--dump-config` contains the bundle layer and row:
  ```yaml
  # == dsh-orchestrator-hello
  - id: orchestrator-hello
    name: dsh-orchestrator-hello
  ```
- The profile gets `node_modules/dsh-orchestrator-hello -> <spike path>` (a link) and keeps its generated `pnpm-workspace.yaml` (`nodeLinker: hoisted`, `autoInstallPeers: false`).
- **Profile template caveat:** `dsh plugin --profile <new-name> add …` on a *nonexistent* profile initializes a **base-backed** profile (only `@deepseek-ai/dsh-base`), so the Web client rows and `ctx.connection` are absent and nothing renders. Always create/boot the profile from the shipped web template first (as above), or use `--from-default-profile web`; or add `@deepseek-ai/dsh-web-app` to `dsh.profile.bundles`.
- **Restart required:** package manifests / `dsh.client` declarations are cached by the host's Loader/client-modules scan. After `plugin add`, restart that profile. (Client bundle content changes alone can enter the client HMR path, not verified here.)

---

## 5. Host half contract

### 5.1 Function plugin, service, lazy route registration

File: `../spikes/hello-plugin/src/index.ts`

```ts
import type { Context } from '@deepseek-ai/cordis'
// Type-only: merges connection into Context and brings ConnectionFetchRoute.
import type {} from '@deepseek-ai/dsh-client-connection'
import { HelloBoard } from './board.ts'
import { registerBoardRoutes } from './routes.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** In-memory Kanban board owned by the orchestrator-hello host plugin. */
    helloBoard: HelloBoard
  }
}

export const name = 'orchestrator-hello'
export const inject: string[] = []

export function apply(ctx: Context): void {
  const board = new HelloBoard()
  ctx.provide('helloBoard', board)          // registers ctx.helloBoard; auto-disposed with this fiber
  ctx.inject(['connection'], (scope) => {   // routes only when the Web carrier / Connection is present
    registerBoardRoutes(scope, board)
  })
}
```

- `ctx.provide(name, value)` is the Cordis service registry; it is **auto-unregistered when the plugin fiber unloads** and does not require subclassing `Service`. Subclassing `Service` would need a runtime import of `@deepseek-ai/cordis`; the plain-object + `ctx.provide` approach avoids any runtime `@deepseek-ai/*` import in the host half (robust peer resolution in an out-of-tree bundle). The host entry is pure ESM with only relative imports + `node:crypto`.
- `declare module '@deepseek-ai/cordis'` gives other plugins typed `ctx.helloBoard`; consumers add `import type {} from 'dsh-orchestrator'` (type-only) and `inject = ['helloBoard']`.
- Top-level `inject = []` (no required services) means the service still loads in profiles without Connection (headless/TUI). The nested `ctx.inject(['connection'], …)` waits for Connection, and reruns if it is replaced. If the board only makes sense in Web, you could put `'connection'` in top-level `inject` instead; then the plugin is pending in non-Web profiles.
- Cordis `Context` service access outside `inject` is guarded; the nested `scope` has been granted `connection`, which is why `scope.connection.fetch` is legal there.
- Spike wiring is covered by offline checks: `apply()` calls `ctx.provide('helloBoard', …)` and registers four routes once `connection` exists (`PASS 22 checks`).

### 5.2 Authenticated exact Fetch routes: `connection.fetch.register`

Files: `../spikes/hello-plugin/src/routes.ts`, `../spikes/hello-plugin/src/shared.ts`.

```ts
const BOARD_PATH = '/api/orchestrator-hello/board'
const BOARD_EVENTS_PATH = `${BOARD_PATH}/events`
const BOARD_CARDS_PATH = `${BOARD_PATH}/cards`
const BOARD_MOVE_PATH = `${BOARD_PATH}/move`

export function createBoardRoutes(board: HelloBoard): ConnectionFetchRoute[] {
  return [
    { path: BOARD_PATH,        methods: ['GET'],  requestBody: 'buffered', fetch: () => handleGetBoard(board) },
    { path: BOARD_EVENTS_PATH, methods: ['GET'],  requestBody: 'buffered', fetch: request => Promise.resolve(handleBoardEvents(board, request)) },
    { path: BOARD_CARDS_PATH,  methods: ['POST'], requestBody: 'buffered', fetch: request => handleAddCard(board, request) },
    { path: BOARD_MOVE_PATH,   methods: ['POST'], requestBody: 'buffered', fetch: request => handleMoveCard(board, request) },
  ]
}

export function registerBoardRoutes(scope: Context, board: HelloBoard): void {
  for (const route of createBoardRoutes(board)) {
    scope.effect(() => scope.connection.fetch.register(route), `orchestrator-hello: ${route.path}`)
  }
}
```

Contract details (from `@deepseek-ai/dsh-client-connection/src/rpc.ts` + `rpc-host.ts`, verified at runtime):

- **Path:** `ConnectionFetchRoute.path` is an **absolute path below `/api`, including the `/api` prefix** (e.g. `/api/plugin-manager/detail-file`, `/api/present.host`, `/api/session/uploadFileBinary` in shipped packages). `registerFetchRoute` validates with `endpointFromPath('/api', path)`, so `/api/orchestrator-hello/board` is valid and `/orchestrator-hello/board` throws `connection: invalid exact Fetch route`.
- **Segments:** every path segment below `/api/` must match `[A-Za-z0-9_$.-]+`; empty, `.`, `..`, `@`, spaces etc. are invalid. Use a simple product segment (e.g. `/api/orchestrator/board`); do not put the scoped npm name (`@scope/pkg`) into the route.
- **Methods:** `ConnectionFetchMethod = 'GET' | 'HEAD' | 'POST'`. **PUT (and PATCH/DELETE) cannot be registered on exact routes.** Use POST for mutations. `HEAD` must be declared explicitly; our GET-only routes do not answer HEAD. (Source-verified; PUT was not runtime-tested because it cannot type-check/register.)
- **`requestBody`:** `'buffered'` (default JSON cap, `maxRequestBodyBytes` 300 MiB for the shared channel) or `'streaming'` (backpressured, no aggregate cap; used by file upload). SSE needs only a buffered GET request; the **response** stream is independent of this field.
- **Lookup:** routes are keyed by exact pathname; query strings remain available on `request.url`. A method not in the route's `methods` falls through to the shared channel dispatch; the offline tests check the route table and handlers.
- **Auth:** Connection mounts the `/api` prefix route itself, runs the Host/Origin trust fence and the signed browser-cookie authentication, then bridges to the shared Fetch handler. Exact routes bypass Gateway method access checks but are restricted to **owner peers**; a non-owner Peer gets 403. Unauthenticated requests get **401**; cross-site `Origin` gets **403** (verified).
- **Return/disposal:** `register` returns an async disposer; wrapping in `scope.effect(…, label)` matches shipped packages and removes the route when the plugin unloads. Route handlers receive a WHATWG `Request` and return `Response`; streaming `Response` bodies are written to `node:http` with backpressure by the bridge.
- **Verified route behavior** (curl against the scratch host):
  - `GET /api/orchestrator-hello/board` without cookie → `401 unauthorized`.
  - With cookie → `200 application/json; charset=utf-8`, `cache-control: no-store`, snapshot JSON.
  - `POST …/cards {"title":"curl card"}` (with cookie + same-origin `Origin`) → `201` + `{card, snapshot}`.
  - `POST …/move {"id":…,"column":"done"}` → `200`; bad JSON/column → `400`; unknown card → `404`.
  - `POST` with `Origin: http://evil.example` → `403`.
  - `GET …/events` → `200 text/event-stream; charset=utf-8`; initial `event: snapshot` arrives immediately.
- **Errors:** handlers own validation; throw yields connection/webserver error handling (avoid leaking internals). Our spike validates JSON, title length 1..200, column membership and card id.

### 5.3 SSE pattern (verified through the real Web host incl. gzip config)

`../spikes/hello-plugin/src/routes.ts:87` — `handleBoardEvents`:

- Sends `event: snapshot\n\ndata: <JSON>\n\n` immediately on connect, then on every board mutation; sends `: keep-alive\n\n` comments every 15 s (timer `unref()`ed).
- Headers: `content-type: text/event-stream; charset=utf-8`, `cache-control: no-cache, no-transform`, `x-accel-buffering: no`. The shipped Web server enables `compression: gzip` but explicitly excludes SSE; verified end-to-end.
- **Critical lifecycle detail:** the Connection `http-bridge` aborts the Fetch `Request` on client disconnect but then keeps iterating `response.body` until it ends (`bridge()` skips writing after abort). A stream handler that ignores `request.signal` would leave the subscriber/heartbeat alive until the next event. Our handler listens to `request.signal` (`once`), closes the controller, clears the heartbeat and unsubscribes; verified: after `abort()` the reader gets `{done: true}`, `listenerCount` is `0`, and a pre-aborted signal closes immediately.
- Client side (`../spikes/hello-plugin/src/client/board-api.ts:139`): `fetch(url, { headers: { accept: 'text/event-stream' }, signal, cache: 'no-store' })` + `response.body.getReader()` + line buffering; only `snapshot` events with a shape-validated payload reach React. Reconnect after 1.5 s; aborts on unmount.
- Verified in browser: two tabs in the same Chromium context; a card created in tab 2 appeared in tab 1 over SSE; the header "Live" indicator was shown; page console/pageerror was empty.

### 5.4 Alternative: raw `ctx.webServer.register` (why not used)

In 0.2.2-rc.3 `WebRoute` is `{ kind: 'exact' | 'prefix', path, handler(req: IncomingMessage, res: ServerResponse) }` — there is no `auth` field and no admitted peer argument (`dsh-host-webserver/src/index.ts`). It is *not* authenticated by itself. The mature reference plugin (`/tmp/dsh-agent-teams/src/web-routes.ts`) exposes `/plugins/<pkg>/…` routes and gates each handler manually by calling `ctx.connection.requestRejection(req)` / `admit(req)` (it also supports 0.2.3+, where WebServer adds `auth` and passes the admitted peer as the third handler argument). The shipped 0.2.2-rc.3 plugins use `connection.fetch.register` for authenticated feature endpoints (`plugin-manager`, `file-upload`, `ui-deliverables`, `session-log-export`, `deepseek-chat-import`).

Use `connection.fetch.register` for the product's board API. Only consider raw `webServer` routes for public static assets or non-GET/HEAD/POST methods; if you do, inject `connection` and gate with `requestRejection/admit` yourself, and remember the 0.2.3 auth-model drift.

---

## 6. Client half contract

### 6.1 Loader envelope and platform seeds

DSH serves `lib/client.js` as a classic script at `/plugins/??<package>/client.js&rev=<rev>`. The host appends a `sourceMappingURL`; no `.map` file is required (the host synthesized an identity map with `sourcesContent = bundle` in our test; `GET …client.js.map&rev=…` returned 200 JSON).

Verified envelope (built by `../spikes/hello-plugin/scripts/build-client.mjs`):

```js
window.__ModuleLoader__.load({
  id: "dsh-orchestrator-hello",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    /* esbuild CJS body; require("react") / require("react/jsx-runtime") only */
    return module.exports;
  },
});
```

- `id` must be the **package name** (or `<package>/client`, which the loader strips). The factory returns module exports; the client Cordis entry then activates `apply`/`inject` from those exports.
- **`window.__ModuleLoader__.load`** is the only registration API; `chunk` is optional, used for package-local dynamic chunks. `meta` is a newer (post-0.2.2) feature; do not send it here.
- **0.2.2-rc.3 browser module-table seeds** (extracted from the frontend shell's `qJ()`; also `PLATFORM_MODULES` in DSH 0.3 source):
  ```
  react, react/jsx-runtime, react-dom, react-dom/client,
  @deepseek-ai/cordis, zod, @tanstack/react-virtual,
  @deepseek-ai/dsh-client-store, @deepseek-ai/dsh-client-ui-slots,
  @deepseek-ai/dsh-client-ui-primitives, @deepseek-ai/dsh-client-ui-dockkit
  ```
  Our bundle requires only `react` and `react/jsx-runtime` (verified offline and by browser boot). Externalize all seeds; bundle everything else.
- **Purity:** do not runtime-import another feature plugin's `@deepseek-ai/*` modules (non-seed) in the client bundle: the module table will not answer the specifier, or you duplicate a runtime instance. Use `import type` for declarations and collaborate through Cordis services/slots. Our bundle has zero non-seed `require`s; the offline verifier asserts the exact require set and the E2E boot proves the graph/loader accepts it.
- Client exports: `export function apply(ctx)` + `export const inject = ['slots', 'layout']`. No `name` export is needed for client entries (entry name comes from the graph row); `ui-layout`/`ui-renderer` follow the same convention.

### 6.2 Slot registration: `sidebar.panellist` + `main`

File: `../spikes/hello-plugin/src/client/index.tsx`

```tsx
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'   // SlotMap 'main' + ctx.layout
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client' // ctx.slots
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'  // SlotMap 'sidebar.panellist'
import { PANEL_ID, PANEL_LABEL } from '../shared.ts'
import { BoardIcon } from './BoardIcon.tsx'
import { BoardPanel, type BoardPanelInjected } from './BoardPanel.tsx'

const BOARD_PANEL_ID = PANEL_ID as MainPanelId // 'orchestrator-board'

export const inject = ['slots', 'layout']

export function apply(ctx: ClientContext): void {
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: BOARD_PANEL_ID,
    inject: (): BoardPanelInjected => ({
      openBoard: () => { ctx.layout.selectPanel(BOARD_PANEL_ID) },
      showConversation: () => { ctx.layout.selectPanel(null) },
    }),
  }, BoardPanel))

  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: BOARD_PANEL_ID,
    order: 60,
    label: PANEL_LABEL, // string or () => string (locale-aware thunk)
  }, BoardIcon))
}
```

Verified slot contract details:

- **`sidebar.panellist`** is a root-scoped `list` declared by `@deepseek-ai/dsh-client-ui-sidebar`. Options: required `id`, optional `order`, `label` (string or thunk), `priority`. Component receives `PropsRuntime<'sidebar.panellist'>` = `{ size: number; active: boolean }` + standard root props. The sidebar owns the row button, label/tooltip, unpin/More behavior and selected state; it calls `ctx.layout.selectPanel(id)` on click. **Do not put interactive elements in the icon.**
- **`main`** is a root-scoped `keyed` slot declared by `@deepseek-ai/dsh-client-ui-layout`. Options: `key: MainPanelId`. The sidebar row `id` must equal this `key`; selecting a missing `main` key throws without changing selection (`LayoutController.selectPanel`). `'conversation'` is reserved for the conversation; other keys get no Session binding.
- **`ctx.layout.selectPanel(id | null)`**: `null` returns to the conversation; `selectPanel(PANEL_ID)` focuses the board. In the E2E: clicking the sidebar row set `aria-current="page"` on the row and rendered the board; `selectPanel(null)` from the "← Conversation" button restored the conversation composer; clicking the sidebar row again reopened the board with state intact; the in-panel "Board" button called `selectPanel('orchestrator-board')` without error.
- **Ordering/declarations:** both registrations are wrapped in `ctx.slots.inject(slotKey, callback)`, which waits for the slot declaration lifetime and re-runs if the owner remounts; the callback returns the `ctx.slots.register(…)` disposer. The sidebar slot declaration may arrive after our plugin's `apply`; `ctx.slots.inject` handles that (verified: our bundle row appears after the shipped rows, and the sidebar row rendered).
- **Services:** `inject = ['slots', 'layout']` is real Cordis service injection: `slots` from `ui-renderer`, `layout` from `ui-layout`. `dsh.client.inject` only orders module factories. Standard root hooks such as `usePanelInfo`, `useSessions` are available to `main` components if needed (`PropsRuntime<'main'>`).
- **Label:** literal string verified; product should use `() => t('panel')` + a locale namespace for i18n (same pattern as `ui-schedule` / `ui-plugin-manager`).
- **Inline styles:** no CSS module toolchain needed. Spike uses React 18 function components with `style={…}` objects only; the bundle has no CSS and no style injection. Product can later add CSS modules or a `shell.overlay` launcher if needed; both are outside this spike's verified scope.

### 6.3 Browser API + button pattern

Files: `../spikes/hello-plugin/src/client/board-api.ts`, `../spikes/hello-plugin/src/client/BoardPanel.tsx`.

- **Relative URLs:** `new URL('api/orchestrator-hello/board' + suffix, document.baseURI)`. Works at the root origin (`http://127.0.0.1:38765/`), behind a prefix-stripping mount proxy, and in the Desktop shell (whose page origin may differ from the Host). Do **not** hardcode `'/api/…'`; the host's boot graph itself uses document-relative URLs.
- **Auth:** same-origin `fetch` includes Connection's HttpOnly signed cookie automatically. No token is read/stored in plugin code. The initial page login is the host's job: `GET /?token=…` → observed **303 See Other**, `location: ./`, `Set-Cookie: dsh-auth-<hash>=…; Max-Age=2592000; Path=/; HttpOnly; SameSite=Strict` (no `Secure` over HTTP). Package code should use `cache: 'no-store'` for API responses.
- **JSON:** GET snapshot → `200` bare snapshot; POST card → `201 {card, snapshot}`; POST move → `200 {card, snapshot}`; errors `{ error: code }` with `400/404`.
- **UI behavior verified:** Add card (input + submit), move card (Start/Finish/Reopen), live indicator (Connecting/Live/Reconnecting), error banner with Retry when no snapshot, `aria-live` status, disabled states while busy.
- **E2E evidence:** `../docs/research/hello-plugin-board.png` and `../docs/research/hello-plugin-sidebar.png`. The sidebar entry sits between Automation tasks and More (`order: 60`; Plugins 0, Automation tasks 10).

---

## 7. Build and typecheck recipe

Files: `../spikes/hello-plugin/tsconfig.json`, `../spikes/hello-plugin/tsconfig.client.json`, `../spikes/hello-plugin/scripts/build-client.mjs`.

### 7.1 Two TypeScript programs (host vs client)

Host `tsconfig.json`: `module/moduleResolution: NodeNext`, `lib: ["ES2022"]`, `strict`, `declaration: true` + `declarationDir: "lib/types"` + `outDir: "lib"`, `rootDir: "src"`, `allowImportingTsExtensions: true` + `rewriteRelativeImportExtensions: true`, `types: ["node"]`, `include: ["src/**/*.ts"]`, `exclude: ["src/client", "node_modules", "lib"]`.

Client `tsconfig.client.json` (`extends` host): `lib: ["ES2022","DOM","DOM.Iterable"]`, `jsx: "react-jsx"`, `types: []`, `noEmit: true`, `include: ["src/client/**/*.ts","src/client/**/*.tsx","src/shared.ts"]`.

Why split: host packages augment `Context` with host-only members (e.g. `sessions`) while client packages augment the same `Context` with browser types; compiling both in one program creates conflicting declaration merges. The shared file `src/shared.ts` is **zero-import** so the client program never pulls host declarations. Keep it that way.

**TS5069 pitfall:** `declaration: false` + inherited `declarationDir: "lib/types"` fails with `TS5069: Option 'declarationDir' cannot be specified without specifying option 'declaration' or option 'composite'` (seen in this spike). Fix either `"declarationDir": null` in the client tsconfig (what the product root now does) or keep `declaration: true` with `noEmit: true` (what the spike does now). Root `tsconfig.client.json` already contains `"declarationDir": null`.

Other TS notes:

- JSX only parses in `.tsx`; the client entry must be `src/client/index.tsx`.
- Relative imports may use `.ts`/`.tsx` extensions because both flags above rewrite/emit correctly; the host emits `.js` imports. Requires TypeScript ≥ 5.7 (we use 5.9.3).
- `src/client/index.tsx` imports `../shared.ts` (type/constant only) and local client files; esbuild resolves `.ts` imports natively.
- Module resolution for types comes from spike `node_modules` (npm `0.2.2-rc.3` packages include `lib/types/*.d.ts` and `src`; the extracted app runtime does not ship `d.ts`). `skipLibCheck: true` matches product root.

### 7.2 Client bundle build (esbuild, verified)

`../spikes/hello-plugin/scripts/build-client.mjs` builds `src/client/index.tsx` directly:

```js
const PLATFORM_MODULES = [
  'react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', '@deepseek-ai/cordis',
  'zod', '@tanstack/react-virtual',
  '@deepseek-ai/dsh-client-store', '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-primitives', '@deepseek-ai/dsh-client-ui-dockkit',
]

await build({
  entryPoints: [resolve(root, 'src/client/index.tsx')],
  outfile: resolve(root, 'lib/client.js'),
  bundle: true, format: 'cjs', platform: 'browser', target: ['es2022'], jsx: 'automatic',
  external: PLATFORM_MODULES,
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  banner: { js: [
    'window.__ModuleLoader__.load({',
    `  id: ${JSON.stringify(pkg.name)},`,
    '  factory: (require) => {',
    '    var module = { exports: {} };',
    '    var exports = module.exports;',
  ].join('\n') },
  footer: { js: ['    return module.exports;', '  },', '});'].join('\n') },
  sourcemap: false, minify: false, legalComments: 'none', logLevel: 'info',
})
```

- Output: `lib/client.js` (~20 KB unminified, 19.9 kb esbuild report). It begins with the `window.__ModuleLoader__.load` wrapper and contains only `require("react")` and `require("react/jsx-runtime")` (verified by scanning the artifact and by evaluating it in Node with a fake `window.__ModuleLoader__` / fake `require`).
- The wrapper prefix must be **before** esbuild's CJS body and `module/exports` must exist before it; putting `var module/exports` in `banner` after the factory opening works. **esbuild has no `intro`/`outro` option** (`Invalid option in build() call: "intro"` with esbuild 0.25.12). This matters for the product root — see Section 9.
- `sourcemap: false` is fine: the host appends a `sourceMappingURL` and synthesizes an identity source map when no `.map` exists.
- **tsdown alternative (reference, not verified in this spike):** the mature reference plugin builds the same protocol with `tsdown@0.22.2` (`/tmp/dsh-agent-teams/tsdown.config.ts`), taking tsc-emitted `lib/client/index.js` as entry, `format: 'cjs', platform: 'browser'`, externals matching the platform list, and `outputOptions.banner/footer/intro`. That config also carries a custom CSS-modules plugin and a purity gate. For the product, the esbuild path is preferred because the product root already depends on esbuild, supports inline styles, and has no CSS-module need; if the team later wants tsdown, reuse the reference's banner/footer/intro shape and add a purity assertion on `require()` specifiers.

### 7.3 Commands

```sh
cd /Users/alfa/IdeaProjects/dsh-orchestrator/spikes/hello-plugin
pnpm install        # devDeps only; esbuild's postinstall script is ignored by pnpm 10 but its binary works
pnpm typecheck      # tsc host --noEmit && tsc client --noEmit
pnpm build          # clean -> tsc host -> esbuild client
node scripts/verify.mjs   # offline: 22 checks
```

Observed: `pnpm typecheck` exit 0; `pnpm build` emits `lib/index.js`, `lib/board.js`, `lib/routes.js`, `lib/shared.js`, `lib/types/*.d.ts`, `lib/client.js`; `node scripts/verify.mjs` → `PASS 22 checks` (manifest/exports/engines, client envelope + require set, host wiring with fake ctx, board service, route handlers, SSE abort cleanup).

---

## 8. Integration verification: install, boot, browser E2E

### 8.1 Boot a scratch Web host

```sh
export DSH_HOME=/tmp/dsh-orchestrator-spike-home
DSH=/tmp/dsh-extract/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js
node "$DSH" --profile web --no-open --port 38765
# dsh web: http://127.0.0.1:38765/?token=<43-char token>
```

- Use a scratch `DSH_HOME`. Never install into or boot the real desktop profile for this verification.
- The token URL sets the browser cookie and redirects to the clean origin. `--port 0` asks for an OS-assigned port; parse the printed URL if scripting. Stop the process when done (no background servers left running).
- Boot log was clean (only the `dsh web:` line); no plugin errors or client-module warnings.
- First-run UI in a fresh scratch home shows a "Get started" dialog (Add API Key / Sign in); this is unrelated to the plugin. The E2E closes it (`button[aria-label="Close"]`) before clicking the sidebar.

### 8.2 Auth + API checks (curl)

```sh
BASE=http://127.0.0.1:38765; TOKEN=<from log>; JAR=/tmp/cookies.txt
curl -sS -o /dev/null -w '%{http_code}\n' "$BASE/api/orchestrator-hello/board"          # 401
curl -sS -c "$JAR" -D - -o /dev/null "$BASE/?token=$TOKEN"                              # 303, location ./, Set-Cookie dsh-auth-...; HttpOnly; SameSite=Strict
curl -sS -b "$JAR" "$BASE/api/orchestrator-hello/board"                                 # 200 snapshot
curl -sS -b "$JAR" -X POST -H 'content-type: application/json' -H "origin: $BASE" \
  -d '{"title":"curl card"}' "$BASE/api/orchestrator-hello/board/cards"                 # 201 {card,snapshot}
curl -sS -b "$JAR" -X POST -H 'content-type: application/json' -H "origin: $BASE" \
  -d '{"id":"<id>","column":"done"}' "$BASE/api/orchestrator-hello/board/move"          # 200
curl -sS -N -b "$JAR" --max-time 3 "$BASE/api/orchestrator-hello/board/events"          # event: snapshot ...
curl -sS -b "$JAR" -X POST -H 'content-type: application/json' -H 'origin: http://evil.example' \
  -d '{"title":"x"}' "$BASE/api/orchestrator-hello/board/cards"                         # 403
```

Boot graph + bundle checks (authenticated index):

- `grep -o 'dsh-orchestrator-hello[^"}]*' index.html` → our entry URL is present.
- Parse `window.__DSH_BOOT__` (JSON inside the index script) → entry as shown in Section 2.
- `curl "$BASE/plugins/??dsh-orchestrator-hello/client.js&rev=…"` → `200 text/javascript; charset=utf-8`, 20,409 bytes (19.9 KB), envelope present; **same body with or without the auth cookie** (plugin bundles are public; `/api` is authenticated). `…client.js.map&rev=…` → `200 application/json`.

### 8.3 Browser E2E (Playwright, verified)

Script: `../spikes/hello-plugin/scripts/e2e-browser.cjs` (Playwright is not a spike dependency; pass `PLAYWRIGHT_MODULE`). In this environment, Playwright 1.49.0 with cached Chromium 1148 works (`/Users/alfa/.npm/_npx/bbb8a2c4738e2b0c/node_modules/playwright`); the newer cached Playwright 1.66 alpha expects an uncached browser revision.

```sh
DSH_LOG_FILE=/tmp/dsh-orchestrator-web.log \
PLAYWRIGHT_MODULE=/Users/alfa/.npm/_npx/bbb8a2c4738e2b0c/node_modules/playwright \
SCREENSHOT_DIR=/Users/alfa/IdeaProjects/dsh-orchestrator/docs/research \
node spikes/hello-plugin/scripts/e2e-browser.cjs
```

Observed output (fresh scratch host restarted from the same profile; board resets to seeded cards):

```
1. app loaded; sidebar row "Orchestrator" visible at http://127.0.0.1:38765/
   dismissed dialog via Close
2. main panel rendered: heading "Orchestrator board"; sidebar row aria-current="page"
3. three Kanban columns, seeded cards and SSE "Live" indicator visible
4. POST /api/orchestrator-hello/board/cards created card: Playwright card 1797700797635
5. POST /api/orchestrator-hello/board/move moved card to In progress
6. SSE cross-tab: card added in tab 2 appeared in tab 1: SSE cross-tab 1797700800609
7. ← Conversation called ctx.layout.selectPanel(null) and restored the conversation
8. sidebar row reopened the board; state persisted across panel navigation
9. in-panel Board button called ctx.layout.selectPanel("orchestrator-board") without error
page errors: none
E2E PASS
```

Screenshots: `../docs/research/hello-plugin-sidebar.png` (sidebar entry in the real shell), `../docs/research/hello-plugin-board.png` (board rendered in `main` with live indicator and cards).

---

## 9. Findings for the product scaffold (as of this spike)

Checked read-only while the product was being scaffolded at the repo root (`/Users/alfa/IdeaProjects/dsh-orchestrator`):

1. **Blocker — `scripts/build-client.mjs` uses `intro`, which esbuild rejects.** Running esbuild 0.25.12 with `intro: { js: 'var module = { exports: {} }; var exports = module.exports;' }` throws `Invalid option in build() call: "intro"` (verified in an isolated build). The script will fail when `pnpm build` reaches it. Fix: fold those two lines into `banner.js` after the factory opening (exact pattern in `../spikes/hello-plugin/scripts/build-client.mjs`), or otherwise ensure `module`/`exports` are declared inside the factory before esbuild's CJS body. The rest of the product build script (platform externals, banner/footer, `format: 'cjs'`, `jsx: 'automatic'`) matches the verified spike.
2. **`engines.dsh` range:** `>=0.2.2-rc.3 <0.3.0` accepts `0.3.0-rc.4` under DSH's `includePrerelease: true` check. Use `>=0.2.2-rc.3 <0.3.0-0` (and align peer ranges, though `engines.dsh` decides compatibility alone). The spike uses `<0.3.0-0` and its verifier asserts `0.3.0-rc.4` is rejected.
3. **`tsconfig.client.json`:** already has `"declarationDir": null` — keep it; without it, TS 5.9 throws TS5069 (Section 7.1). Product client typecheck currently reports unrelated in-progress source errors (`src/client/api.ts`, `src/client/model.ts`); no config error.
4. **`scripts/verify.mjs`** was missing when first checked; it has since been added by the product work. Make sure it covers the envelope/require-set and host-wiring checks the same way the spike's `scripts/verify.mjs` does (manifest, envelope, fake-ctx wiring, route/SSE checks) — it is the fast pre-install gate.
5. **Packaging choice:** root-level package (`dsh-orchestrator`) matches the spike's recommended single-package layout; the root `cordis.patch.yml` row (`id: orchestrator`, `name: dsh-orchestrator`) matches the package name; `dsh.client.inject` already lists layout/renderer/sidebar (same as spike). Keep the package name, patch row name, and browser factory id identical.
6. **Product host can avoid runtime `@deepseek-ai/*` imports** like the spike (all host types are type-only; services via `ctx.provide`; routes via `ctx.connection`), which makes peer resolution robust. If the product's `Config` uses `@deepseek-ai/schemastery` at runtime (root has it as a dependency; fine), that is a normal dependency, not a peer-shared instance.
7. Root `.gitignore` already ignores `spikes/hello-plugin/node_modules/` and `spikes/hello-plugin/lib/` (the spike build artifacts are local; source + lockfile are the tracked content).

---

## 10. Recommended final package layout

Single npm package, host + client together (matches the root scaffold; simplest installation and no cross-package id drift):

```
dsh-orchestrator/                 # package root (or packages/plugin if the repo becomes a workspace)
├── package.json                  # name dsh-orchestrator; dsh.bundle + dsh.client + exports + engines.dsh
├── cordis.patch.yml              # insert row id: orchestrator, name: dsh-orchestrator (name == package name)
├── tsconfig.json                 # host program (emits lib/*.js + lib/types)
├── tsconfig.client.json          # client program (noEmit; declarationDir: null; jsx react-jsx)
├── scripts/
│   ├── build-client.mjs          # esbuild closure-factory wrapper (verified pattern)
│   ├── verify.mjs                # offline manifest/envelope/route/SSE checks
│   └── e2e-browser.cjs           # optional Playwright E2E against a scratch profile
├── src/
│   ├── index.ts                  # host apply: provide services; ctx.inject(['connection'], …)
│   ├── core/…                    # host services/state/routes/SSE (product code)
│   ├── shared.ts                 # zero-import shared contract (types/constants)
│   └── client/
│       ├── index.tsx             # apply/inject; main + sidebar.panellist (+ optional trailing/overlay)
│       ├── …                     # React components + API helper; inline styles or CSS modules
├── lib/                          # built: index.js, client.js, types/ (gitignored)
├── docs/, locale/, skills/       # product docs, locale JSON, bundled skills
└── scripts/… (see above)
```

Recommendations:

- **Keep one package.** `dsh.bundle.patch`, `dsh.client` and `exports["./client"]` must resolve from the same package manifest that owns the Loader row. Splitting client into a separate package would require a second Loader row/package or a package that exports both; the extra complexity buys nothing at this size.
- **Manifest:** copy the spike's `package.json` shape; change `name`/`description`; set `dsh.client.inject = [layout, renderer, sidebar]`; set `engines.dsh = ">=0.2.2-rc.3 <0.3.0-0"`; `files` must include `lib` and `cordis.patch.yml` (plus `locale`/`skills`/`README` as applicable); `exports["./client"]` must resolve to the built `lib/client.js`.
- **Host API:** prefer `connection.fetch.register` under `/api/orchestrator/…` with exact endpoint-safe segments; mutations via `POST` (PUT unsupported); SSE via `GET` streaming Response with abort cleanup and heartbeats. Provide the board/state service via `ctx.provide('orchestrator', …)` (augment `Context` in the host package); keep the service alive in profiles without Web by registering routes inside `ctx.inject(['connection'], …)`.
- **Board data:** host-owned state (in-memory in the spike; product should persist under `$DSH_HOME/orchestrator` or the workspace with serialized read-modify-write and/or durable events). SSE should send a full snapshot on connect (self-healing after reconnect), as the spike does. The browser should never assume it can read host files directly.
- **Client API:** keep the spike's relative URL resolution (`new URL('api/orchestrator/…', document.baseURI)`), no-store fetches, shape validation, reconnect/abort handling, and inline styles. Add locale thunks and `sidebar.panellist.trailing` counts only after the core board is verified.
- **Keep the scratch-profile verification loop:** `pnpm build` → `node scripts/verify.mjs` → install into a fresh temp `DSH_HOME` web profile → `--dump-config` → boot on a free port → curl auth/API/SSE + browser E2E. Never install into the real desktop profile without the lead/user's explicit decision.
- **Version discipline:** pin devDeps to `0.2.2-rc.3` / `@deepseek-ai/cordis@4.1.0` / React `18.3.1`. A 0.3.x upgrade changes the client boot (e.g. `platform.ts` owns the seed list; the client web kernel/`boot-client.ts` is reorganized; WebServer route auth gained `auth`/peer in 0.2.3+; the desktop page origin handling changed). Re-run this spike's verification before widening `engines.dsh`.

---

## 11. Verified vs. unverified

### Verified (evidence in this doc / spike)

- Build/typecheck/offline verify: `pnpm typecheck`, `pnpm build`, `node scripts/verify.mjs` → PASS 22 checks.
- Manifest + bundle installation: local `link:` install into a scratch web profile via `dsh plugin --profile web add`; profile `bundles` updated; `--dump-config` shows `# == dsh-orchestrator-hello` + row.
- Boot of the installed 0.2.2-rc.3 runtime with the plugin: clean boot log; host service provided; no activation errors.
- Client graph: `window.__DSH_BOOT__` contains our entry with the expected id, document-relative combo URL, rev, and inject edges; `/plugins/??…` serves our bundle (200, correct envelope, public; map URL 200).
- Host routes through Connection auth: 401 unauth; 303 token→cookie (HttpOnly, SameSite=Strict, Path=/); GET/POST/POST move; 400/404 validation; 403 cross-site Origin; SSE initial snapshot + keep-alive framing; abort cleanup (offline + real host).
- Browser UI in the real shell: sidebar row, selected state (aria-current=page), main panel, three columns, seeded cards, add/move cards, live SSE cross-tab push, `selectPanel(null)` return to conversation, reopen, `selectPanel(PANEL_ID)`; zero page errors; screenshots.
- Client bundle externals: only `react` + `react/jsx-runtime`; no non-seed `@deepseek-ai/*` requires.
- Host runtime imports: no `@deepseek-ai/*` runtime imports in built host files; routes and service wiring tested with a fake ctx and in the real host.
- TS pitfalls: TS5069 (`declarationDir`/`noEmit`) reproduced and resolved; `.tsx` entry; `rewriteRelativeImportExtensions`; esbuild `intro` rejection reproduced.

### Unverified / not exercised (be explicit before claiming)

1. **Real Desktop Electron process with the plugin in the real desktop profile.** We deliberately did not modify `~/.dsh/profiles/desktop`. Integration used the *same installed 0.2.2-rc.3 runtime* (extracted from the app) with a scratch `web` profile. The Electron shell's page origin/credential forwarding (e.g. `dsh-app://app` / IPC vs `http://127.0.0.1:<port>`) was not exercised. Relative `api/…` URLs are used specifically so both work; confirm on a scratch desktop-like run before relying on it.
2. **Installing from a tarball / npm / git** (`pnpm pack`, `dsh plugin add ./x.tgz`, `github:`). Only local `link:` path install verified. `files`/`exports`/`prepare` behavior for those paths is per docs, not tested.
3. **Client HMR reload after rebuilding `lib/client.js`** (`dsh-client-hmr` / `pnpm run dev:web`). A host restart was the verified refresh path.
4. **Persistence across host restart.** The spike board is in-memory by design; restart resets to seeded cards (observed). Product persistence design (file/SQLite, locking, atomic writes) is untested.
5. **Multi-peer / remote access:** `trustedHosts`, API peers (`/connect`, `interactions`), TLS/`Secure` cookie, reverse proxies with mount prefixes. Only the single owner browser on loopback was tested.
6. **SSE reconnect behavior** under host restart/network drop (the 1.5 s reconnect loop and "Reconnecting" state exist but were not fault-injected). `EventSource`-based clients were not tested; we used fetch + stream reader.
7. **`sidebar.panellist.trailing`, locale thunks, pin/unpin/More menu behavior, `shell.overlay` launchers, CSS modules/theme tokens.** The spike uses a literal label, a single list entry, no trailing content, and inline styles.
8. **Other platforms/browsers:** Windows/Linux, Safari/Firefox, React 19, DSH 0.3.x. 0.3.0 changes the client seed/platform module ownership and adds `WebRoute.auth`/peer; do not assume compatibility.
9. **Raw `ctx.webServer.register` authenticated route pattern on 0.2.2-rc.3** (manual `requestRejection/admit` gating). Source and the reference plugin were reviewed, but this spike only ran `connection.fetch.register`.
10. **Runtime consumption of `ctx.helloBoard` by a second real plugin** (only fake-ctx wiring + the fact that the plugin's own routes use the same instance; Cordis `ctx.provide` semantics are well-defined but a second-plugin consumer was not loaded).
11. **`Config` schema (`@deepseek-ai/schemastery`) and `config` in `cordis.patch.yml`.** The spike has no `Config`; the product root already passes `config` and has schemastery as a dependency — verify when the product's `Config` is wired.
12. **PUT/PATCH/DELETE:** source-verified as unsupported in `ConnectionFetchMethod`; not runtime-tested (cannot be registered).
13. **`dsh plugin --profile <name> --from-default-profile web` / profile reset paths; free-port `--port 0` parsing.** Only the `web --help` → `plugin add` → explicit port flow was run.
14. **Client bundle minification / source maps authored in the bundle.** Sourcemap identity synthesis was observed; no authored map was tested.

---

## 12. Pitfall checklist (0.2.2-rc.3 specific)

1. **Row `name` ≠ package name** → client-modules resolves no package / bundle never loads. Keep host row `name`, npm `name`, bundle `id` consistent (and keep `PANEL_ID` obvious).
2. **`exports["./client"]` missing/stale, or `platform` not `"web"`** → composition throws at host boot or the row never appears in `__DSH_BOOT__`. Rebuild before installing; restart after manifest changes.
3. **`connection.fetch.register` path missing `/api` or using invalid segments** → `connection: invalid exact Fetch route` at plugin load; path segments need `[A-Za-z0-9_$.-]+`.
4. **PUT/PATCH/DELETE on exact routes** → unsupported; use POST. HEAD must be declared explicitly.
5. **SSE handler that doesn't watch `request.signal`** → bridge keeps draining a body after client disconnect; subscriber/heartbeat leak. Close on abort, clear timers, unsubscribe, `unref` heartbeat.
6. **`ctx.layout.selectPanel(id)` before `main` is registered (or mismatched key)** → throws; sidebar click does nothing/throws. Use the same `MainPanelId` for sidebar `id` and `main` `key`; wait for declarations with `ctx.slots.inject`.
7. **Importing non-seed `@deepseek-ai/*` values in the client bundle** → `require("…") missed the module table`; duplicate instances or boot failure. Use type-only imports; keep only platform seeds external.
8. **`window.__ModuleLoader__.load` id mismatch** → script executes but registers a factory under another id; boot reports "loaded without registering <id>". Read `id` from `package.json` at build time.
9. **esbuild `intro` / `outro`** → invalid option in esbuild 0.25; declare `module`/`exports` in `banner` after the factory opening.
10. **TS `declarationDir` with `noEmit` + `declaration: false`** → TS5069; set `"declarationDir": null` or keep `declaration: true`.
11. **JSX in a `.ts` file** → TS1005 cascade; use `.tsx`.
12. **`engines.dsh` `<0.3.0` with `includePrerelease`** → accepts `0.3.0-rc.*`; use `<0.3.0-0`.
13. **Absolute `'/api/...'` fetch in client code** → breaks under mount-prefix proxies / Desktop origins; resolve relative to `document.baseURI` (as the boot graph itself does).
14. **Putting auth tokens in plugin client code or `localStorage`** → unnecessary and unsafe; the same-origin HttpOnly cookie is the mechanism. API/CLI peers use `/connect?token=…`, not the browser cookie; don't invent a third scheme.
15. **`dsh plugin add` on a bare new profile** → base-only profile, no Web rows; create from the web template first.
16. **`dsh plugin add` into the real desktop profile** → reserved; use scratch `DSH_HOME` and a free port; stop the server afterwards.
17. **Seed-only packages are absent from runtime `node_modules`** → don't rely on them resolving on disk for runtime imports; they are browser-seed/frontend-bundled. Types come from npm devDeps.
18. **`dsh.client.inject` is not service injection** → you still need `export const inject = ['slots', 'layout']` (and `ctx.inject` on the host for `connection`).
19. **First-run "Get started"/Preview dialogs in scratch profiles** → close them in automation; unrelated to the plugin, and they can intercept pointer events if your E2E clicks too early.
20. **Product scaffold build script `intro` bug and `engines` range** → see Section 9; fix before the product build/install is relied upon.

---

## 13. Spike file map

| Path | Role |
|---|---|
| `../spikes/hello-plugin/package.json` | Manifest: bundle + client + exports + engines + peer/dev deps |
| `../spikes/hello-plugin/cordis.patch.yml` | Bundle patch inserting the host row |
| `../spikes/hello-plugin/tsconfig.json` / `tsconfig.client.json` | Host/client TS programs (Section 7.1) |
| `../spikes/hello-plugin/scripts/build-client.mjs` | esbuild closure-factory client build (Section 7.2) |
| `../spikes/hello-plugin/scripts/verify.mjs` | Offline verification: 22 checks (manifest, envelope, host wiring, service, routes, SSE) |
| `../spikes/hello-plugin/scripts/e2e-browser.cjs` | Playwright E2E against a scratch host (Section 8.3) |
| `../spikes/hello-plugin/src/shared.ts` | Zero-import shared contract (paths, types, column helpers) |
| `../spikes/hello-plugin/src/board.ts` | In-memory Kanban service (`HelloBoard`, `BoardError`, subscribers) |
| `../spikes/hello-plugin/src/routes.ts` | Exact Fetch routes + SSE handler + registration |
| `../spikes/hello-plugin/src/index.ts` | Host plugin entry (service + lazy Connection route registration) |
| `../spikes/hello-plugin/src/client/index.tsx` | Client entry: `main` + `sidebar.panellist` registrations |
| `../spikes/hello-plugin/src/client/BoardPanel.tsx` | Kanban main panel (inline styles, fetch/SSE, add/move) |
| `../spikes/hello-plugin/src/client/BoardIcon.tsx` | Sidebar glyph (inline SVG) |
| `../spikes/hello-plugin/src/client/board-api.ts` | Relative-URL fetch, SSE parsing, shape validation, error messages |
| `../docs/research/hello-plugin-sidebar.png` | E2E screenshot: sidebar entry in the real shell |
| `../docs/research/hello-plugin-board.png` | E2E screenshot: board in `main` with live SSE + cards |

**Bottom line:** the verified path is single-package host+client, `cordis.patch.yml` row name = package name, `connection.fetch.register` exact routes under `/api` (GET/POST, SSE) with cookie auth handled by Connection, `main` keyed + `sidebar.panellist` list registrations, esbuild closure-factory bundle with React externals, and a scratch web-profile E2E. Fix the product build script's `intro` option and `engines.dsh` range before treating the product build as verified.

