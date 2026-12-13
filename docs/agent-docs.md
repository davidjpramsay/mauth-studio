# Mauth Local Agent Bridge

Mauth exposes a local bridge for Codex, Claude Code, Claude Desktop, and other stdio MCP clients. The standalone app supplies the FastAPI sidecar, editor renderer, multi-document session, and self-contained connector. For current handoff context, read `docs/current-state.md`; for process and state boundaries, read `docs/architecture.md`.

## Start

```bash
open ~/Applications/Mauth\ Studio.app
```

The app owns its dynamic local port and sidecar. No Terminal windows need to remain open. For source development use `pnpm macos:dev`; lower-level browser runtimes remain diagnostic paths.

Choose **Help > Set Up Codex or Claude...** and follow the step for your assistant. The `mauth://connection/editor` resource checks the live editor without reading a document. No source checkout or Node installation is required. Source developers can run:

```bash
pnpm agent:doctor
```

The bundled connector and repository doctor discover the packaged runtime URL and per-launch bridge token from `~/Library/Application Support/Mauth Studio/runtime.json`. If a manual Vite runtime uses another URL, pass it explicitly:

```bash
MAUTH_WEB_URL=http://127.0.0.1:5174 pnpm agent:doctor
```

## HTTP Contract

`/api/agent/*` requests require the bearer token from the private runtime manifest. The supplied doctor, MCP wrapper, and smoke tooling attach it automatically. Do not copy the token into a persistent Claude/Codex configuration; it changes every time Mauth starts. Development APIs fail closed if their token is absent.

```text
GET  /api/agent/current/connection
GET  /api/agent/current/snapshot?documentId=optional-open-document-id
GET  /api/agent/current/documents?folderPath=optional&recursive=true
POST /api/agent/current/documents/create
POST /api/agent/current/documents/open
POST /api/agent/current/documents/close
POST /api/agent/current/actions/preview
POST /api/agent/current/actions/apply
POST /api/agent/current/pdf/export
POST /api/agent/current/pdf/read
POST /api/agent/current/validation/run
POST /api/agent/current/presence
GET  /api/agent/current/events?after=0
GET  /api/agent/current/comments
POST /api/agent/current/comments
POST /api/agent/current/comments/{id}/resolve
GET  /api/agent/current/suggestions
POST /api/agent/current/suggestions
POST /api/agent/current/suggestions/{id}/accept
POST /api/agent/current/suggestions/{id}/reject
GET  /.well-known/mauth-agent.json
GET  /agent-docs
```

`actions.apply`, `documents/create`, `documents/close`, and `pdf/export` require an `Idempotency-Key`. `actions.apply` also requires:

- `baseSnapshotId`
- `Idempotency-Key`
- `actions: MauthDocumentAction[]`

Snapshots include `activeDocumentId` and `openDocuments`. The snapshot query and preview/apply/validation JSON bodies accept an optional `documentId`; when supplied, Mauth visibly activates that open tab before handling the operation. Omit it to use the currently selected tab.

Successful applies go through the live React action layer, editor history, autosave, and project-file save logic when a file is open. The bridge must not write `storage/projects` directly.

## MCP Tools

The installed app exposes these through its bundled connector. Repository development can start the same source entry point with:

```bash
pnpm agent:mcp
```

Tools:

- `mauth_documents_list`
- `mauth_document_create`
- `mauth_document_open`
- `mauth_document_close`
- `mauth_pdf_export`
- `mauth_pdf_read`
- `mauth_snapshot`
- `mauth_actions_preview`
- `mauth_actions_apply`
- `mauth_validation_run`
- `mauth_presence_set`
- `mauth_events_read`
- `mauth_comments_read`
- `mauth_comment_create`
- `mauth_comment_resolve`
- `mauth_suggestions_read`
- `mauth_suggestion_create`
- `mauth_suggestion_mark`

`mauth_snapshot`, `mauth_actions_preview`, `mauth_actions_apply`, and `mauth_validation_run` accept an optional `documentId`. Read it from `openDocuments`; do not infer tab identity from title text or DOM order.

Use `mauth_documents_list` to obtain stable relative file paths. `mauth_document_create` creates and revision-saves a blank template document before opening its tab. `mauth_document_open` opens or activates a saved path. `mauth_document_close` defaults to `require-clean`; use `save` or `discard` only when that outcome is explicit. The connector returns validated structured output and marks HTTP failures as MCP errors without throwing away Mauth's error code or recovery details.

## Agent Loop

```text
read snapshot
dry-run action batch
inspect preview and validation
apply same batch with baseSnapshotId
run validation
verify in browser
```

If the snapshot is stale, read a fresh snapshot and rebuild the batch. Do not retry a changed apply payload with the same idempotency key.

Comments and suggestions are review state only. Creating a suggestion does not mutate the document; use `mauth_actions_preview` and `mauth_actions_apply` for actual edits.

## PDFs Through MCP Only

Call `mauth_pdf_export` with `copy: "student"` or `"solutions"` and optional open `documentId`, `baseSnapshotId` and stable retry `idempotencyKey`. Use `"teacher"` for an investigation rubric. The app captures the live tab, waits for print readiness and exports the same canonical print layout without a dialog. It preserves selected tab, copy mode, history, unsaved work and saved revisions. Browser-only runtimes return `DESKTOP_REQUIRED`.

The result contains a private immutable local PDF and its id, resource URI, byte SHA-256, prepared page count and source snapshot/revision/dirty state. Use `mauth_pdf_read({id})` to get an embedded PDF resource, or MCP resources/read with the returned URI. No browser, native print automation, direct file access or shell export is needed. Exports remain in the app-data exports folder until removed locally; maximum 32 MiB. Rendering does not certify question content. Inspect both copies after changes. See `docs/agent-bridge.md` for errors and provenance. Reconnect an existing MCP connector once after upgrading to discover newly added tools.
