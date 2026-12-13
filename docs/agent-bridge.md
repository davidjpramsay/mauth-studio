# Local Agent Bridge

Mauth runs locally with an implemented agent bridge for assessment authoring. Normal agent work uses that bridge instead of direct project-file edits or an in-app provider chat panel.

The bridge is a machine-facing contract around the existing editor state, Mauth action layer, validators, project-file API, and browser preview. Codex, Claude Code, Cursor, or a local MCP/App tool should use this contract for authoring work while the human keeps using the web app as the review and preview surface.

## Product Shape

```text
Repo and source files
  App development, tests, schemas, docs, CI, and durable fixtures.

Local Mauth API and web app
  Assessment authoring state, project files, autosave, validation, preview, and browser review.

Local agent bridge
  Document lifecycle, snapshot, dry-run, apply, validate, comments, suggestions, presence, and events for external agents.
```

This is still a local-first workflow. The app does not need hosted collaboration before the bridge is useful. If Mauth becomes hosted later, the same contract can become the hosted collaboration/API boundary.

## Authoring Loop

Agents should use this loop for document authoring:

1. Read the current Mauth snapshot.
2. Build a structured Mauth action batch.
3. Dry-run the batch.
4. Inspect preview summary, validation output, changed ids, and warnings.
5. Apply the same batch with the current revision and an idempotency key.
6. Verify the rendered result in the browser.

Before building a diagram action, call the read-only `mauth_diagram_tools` with its mathematical purpose. It returns native tool ids, engines, use cases, a recommendation, and renderer-specific `exampleGraphConfig` starting points. Pass `renderer` to inspect a particular tool, or omit intent to list all nine tools and examples. `coordinateFidelity: true` selects fixed JSXGraph geometry for a geometry source whose exact placement must be preserved. This static guide also works when the app is offline and is published as the MCP resource `mauth://authoring/diagram-tools/v1`.

Circle-theorem, tangent, and chord constructions normally use `geometricConstruction` (Penrose); coordinate-circle equations use `graph2d` (JSXGraph). `geometry2d` is fixed plane geometry, not a synonym for Penrose. Snapshot modules expose `diagramTool`, `recommendedDiagramTool` with a reason, and `diagramWarnings`. Wording is inherited from the nearest owning subpart/part/question, including column-nested diagrams. Mismatches also appear in snapshot-level `warnings`, including the proposed snapshot returned by action preview. These warnings are advisory and do not convert existing diagrams or bypass revision protection. The root `diagramTools` catalog remains readable by an already-connected older MCP process; discovering the new tool requires reconnecting that client after an app update.

Diagram choice must assess explicit purpose, mathematical relationships (native constraints or fixed-coordinate geometry), exact positioning/source fidelity, teacher controls, label dragging and solution annotations through `mauth_diagram_tools.requirements`. Review capability failures, alternatives and uncertainty; unsupported/unknown requirements must remain unresolved. Penrose geometry and network tools support draggable labels, including Advanced Substance constructions. Geometry retains automatic constraint layout; network node names and edge weights move independently of the node/link layout. Saved label offsets are applied after solving and do not move geometry. Advanced constructions still use the Advanced editor and paired solution diagrams; native set-diagram labels remain static. After an edit, `mauth_diagrams_inspect` reports native schema/semantic checks, requested capability support and available current-preview label/readiness measurements. Missing renders are reported explicitly; current-preview measurements and schema validity do not certify a general mathematical proof or both printed copies. Validate the geometry independently and inspect fresh Student and Solutions renders.

If the bridge is unavailable in a given runtime, agents should prefer the closest existing equivalent: Mauth actions in code/tests, the project-file API, the visible Files drawer, and browser verification. Direct edits under the selected documents folder, its `.mauth` metadata, `~/Library/Application Support/Mauth Studio/storage`, or legacy `storage/projects` are a recovery fallback, not the normal authoring path.

## Local Endpoints

The implemented bridge surface is local and deterministic:

```text
GET  /api/agent/current/connection
GET  /api/agent/current/snapshot?documentId=optional-open-document-id
GET  /api/agent/current/documents?folderPath=optional&recursive=true
POST /api/agent/current/documents/create
POST /api/agent/current/documents/open
POST /api/agent/current/documents/close
POST /api/agent/current/actions/preview
POST /api/agent/current/actions/apply
POST /api/agent/current/validation/run
POST /api/agent/current/browser/register
POST /api/agent/current/browser/unregister
GET  /api/agent/current/browser/requests?sessionId=...
POST /api/agent/current/browser/respond
GET  /api/agent/current/events?after=...
POST /api/agent/current/presence
GET  /api/agent/current/comments
POST /api/agent/current/comments
POST /api/agent/current/comments/{id}/resolve
GET  /api/agent/current/suggestions
POST /api/agent/current/suggestions
POST /api/agent/current/suggestions/{id}/accept
POST /api/agent/current/suggestions/{id}/reject
GET  /api/system/status
GET  /.well-known/mauth-agent.json
GET  /agent-docs
```

`/api/system/status` is the process and bridge-health check for local tools. It reports the API build/version state, runtime kind, active documents folder, default project, browser bridge session count, authentication requirement, and route names. The standalone app publishes its dynamic URL and random per-launch bridge token in the mode-`0600` file `~/Library/Application Support/Mauth Studio/runtime.json`; the bundled connector, `pnpm agent:doctor`, `pnpm agent:mcp`, and bridge smoke tooling discover them automatically before checking status.

Private API routes require `Authorization: Bearer <token>`. Electron injects that header into its own `/api/*` traffic without exposing the token to document state or renderer JavaScript. Codex and Claude wrappers read it from the runtime manifest, and the manifest is removed when the owning app quits. Health, discovery, and system-status routes stay readable for diagnostics, but they never return the token. Fixed-port API requests fail closed if `MAUTH_AGENT_TOKEN` is missing. The explicit `MAUTH_UNSAFE_ALLOW_UNAUTHENTICATED=1` override is for isolated test fixtures, never real teacher data.

The browser registers after recovery and tab hydration and unregisters on page exit. Unregistering releases its pending requests and wakes a waiting poll. The standalone service also wakes polls when its parent exits. A crashed browser still falls back to the server-side session TTL.

Queued requests that time out before delivery are not dispatched later. A timeout does not undo a request the editor already received. Inspect the target document before retrying a mutation and reuse its idempotency key.

The browser treats a missing registration route or an authentication/permission response as an incompatible runtime and stops that bridge loop, avoiding repeated requests against a stale API. A lost registered session is recoverable and registers again. Temporary network failures retry with bounded exponential backoff. A late browser acknowledgement rejected with `404 BRIDGE_TIMEOUT` means only that the request has expired: the editor continues polling in the same session without replaying its handler or resending its response. Other unknown 404 responses remain fatal.

## Snapshot Shape

The snapshot is compact, stable, and targeted at agent planning. Its contract includes:

- the active document id and compact list of open document tabs, including title, path, revision, dirty state, save state, and active flag
- active project id, file path, saved revision, dirty state, and autosave state
- front matter, formatting config, page format, and selected logo summary
- question, part, subpart, and module ids with labels and text previews
- diagram summaries with renderer type, ids, warnings, and sizing/alignment state
- student/solution visibility markers and response-space summaries
- solution coverage, selected shared choice answers, and text or surface mark ticks where available
- validation warnings and layout/preview warnings
- action links and the preferred mutation precondition

Agents should target ids from this snapshot. They should not infer document identity from DOM order, React component state, browser localStorage, or raw JSON file paths.

Ordinary test, exam, and worksheet stems belong in the structured question, part, or subpart wording fields. Validation reports `redundant-leading-text-stem` when a question has blank Question wording and its first shared text module is acting as that stem. Agents should move the prose to `question.text` and delete the duplicate module; deliberate ordered prose, visibility-specific text, final **End of Test** markers, and Math Notes content remain valid text modules.

Snapshot, action preview, action apply, and validation operations accept an optional `documentId`. The GET snapshot route uses a query parameter; the POST routes use the same field in their JSON body. Mauth activates that open tab through the normal visible tab controller before reading or mutating it. An unknown id returns `404 INVALID_REQUEST`. Omitting the field targets the currently selected tab. This is explicit foreground targeting rather than hidden background editing: only one document drives preview, print, autosave, file synchronization, and the live React action layer at a time.

Layout warnings are measured browser evidence, not speculative action validation. After a Student or Solutions preview has rendered, its page totals and oversized-page results are retained for the current document fingerprint and exposed as `rendered-page-overflow` warnings. Editing or opening another document clears those reports until the new preview is measured. A dry-run or applied-action result snapshot does not reuse warnings measured against the previous rendered document; verify the changed document in the browser to obtain fresh layout evidence.

## Mutation Rules

Action application is safe to retry and safe under stale state:

- require `baseSnapshotId`
- include `documentId` when the action is intended for a non-active open tab
- require `Idempotency-Key` for write routes
- return `409 STALE_SNAPSHOT` with a fresh snapshot when the document changed
- return field-level validation issues for malformed action payloads
- apply batches atomically
- commit through the normal editor history/autosave path
- return changed ids, warnings, validation results, and the next snapshot

File operations should keep using the project-file API and loaded revision checks. The bridge must not create a second hidden save path that bypasses project metadata, version snapshots, autosave alignment, or stale-file protection.

## Document Lifecycle

Agents can work without a teacher first opening every file:

- `documents.list` reads saved `.mauth` files from the selected documents folder and reports relative path, revision, size, update time, and matching open-tab state.
- `document.create` builds a blank document through the same template factory as **New document**, saves it with `baseRevision: null`, records a project-file version, and opens it as a normal tab. It requires an `Idempotency-Key`; `onConflict: "error"` is the default and `"unique"` deliberately chooses a new name.
- `document.open` accepts a relative path returned by the list operation and opens or activates the matching tab through the normal file controller.
- `document.close` requires an `Idempotency-Key` and an explicit policy. `require-clean` is the default and refuses dirty tabs; `save` revision-saves a named file before closing; `discard` deliberately drops unsaved tab changes. An unsaved draft cannot be silently named by close.

Lifecycle responses wait briefly for the activated editor state to settle before the browser acknowledges the bridge request. That wait uses a bounded timer fallback as well as animation frames, so an occluded or background Electron window cannot suspend the acknowledgement indefinitely.

Lifecycle paths are relative to the teacher-selected documents folder. Absolute paths, parent traversal, non-Mauth files, missing files, and collisions are rejected with structured errors. Create requests persist their idempotency key in project-file metadata so an interrupted retry can recover the already-created file rather than duplicate it.

Storage failures retain their original HTTP status and structured reason through lifecycle responses; they are not reduced to a generic action failure or a hidden browser dialog. A cloud-placeholder failure includes `code: "STORAGE_UNAVAILABLE"`, `reason: "PROJECT_INDEX_ONLINE_ONLY"` or `"DOCUMENT_ONLINE_ONLY"`, `action: "MAKE_FOLDER_AVAILABLE_OFFLINE"`, the affected path, and `retryable: true`. Failed opens return `documentOpened: false`, `activeDocumentId`, and `openDocuments` so an agent cannot mistake a still-visible recovered assessment for the requested file. Ask the teacher to make the containing folder available offline and retry after it is downloaded. Do not force a blocking read, reset the folder, or discard another tab to clear this error.

## Comments And Suggestions

Comments and suggestions are review state, not committed document edits.

Use comments for notes such as:

- wording may not match curriculum intent
- diagram label likely overlaps
- solution mark total looks wrong
- source conversion needs teacher judgement

Use suggestions for proposed replacements that a human can accept or reject. A suggestion should target a stable question, part, subpart, module, or text range where possible, include the proposed action payload or replacement text, and record the proposing actor.

Comments and suggestions are local to the active document. The current bridge does not provide multi-user realtime collaboration.

## Presence And Events

Presence and events should make agent work inspectable without exposing prompt internals.

Presence examples:

- `ai:codex` is inspecting layout
- `ai:codex` is dry-running a solution batch
- `ai:codex` is verifying diagrams in the browser

Event examples:

- snapshot read
- action previewed
- validation failed
- action batch applied
- suggestion created
- browser smoke completed

Events should be concise, structured, and safe to show in a future activity panel.

## Non-Goals

The local agent bridge is not:

- a provider-backed chat panel
- a hidden model router
- a replacement for the human editor UI
- a license to mutate raw project JSON directly
- a second autosave or file-save system
- a full realtime collaboration server

Provider calls can be added later as optional tooling only after the local deterministic contract is working.

## Mauth Agent Connector

The signed app includes a self-contained stdio MCP connector under `Contents/Resources/agent`. It is built from the same `scripts/mauth-agent-mcp.mjs` entry point as development tooling, bundles the MCP SDK and validation dependencies, and launches with the Electron runtime already inside the app. Agent users therefore do not need Node, pnpm, a source checkout, or a separate agent-files download.

Choose **Help > Set Up Codex or Claude...** for [assistant detection and setup](agent-local-setup.md). The connector discovers the dynamic URL and token at runtime; the token is never part of client configuration.

The read-only resource `mauth://connection/editor` checks authenticated `GET /api/agent/current/connection`. It requires a live `connection.check` reply from exactly one editor within three seconds, even when no document is open. It returns only a success flag. The launcher's `--doctor` uses that same check. Neither path needs a snapshot, preview, model request or change to a teacher's document.

For source development, run:

```bash
pnpm agent:mcp
```

The MCP server wraps the HTTP bridge and exposes:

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

Every MCP tool declares a JSON output schema and local-only tool annotations. Results are returned both as `structuredContent` and equivalent JSON text for client compatibility; non-2xx bridge responses set the MCP error flag while retaining the structured Mauth error body. This follows the OpenAI MCP guidance for validated tool definitions and structured results: <https://developers.openai.com/api/docs/mcp/>.

The connector also publishes the read-only JSON resource `mauth://authoring/actions/v1`. It contains all supported action names, discriminated input envelopes, examples, and the required snapshot/preview/apply workflow. Tests check parity with the editor's action list. Extensible patches and renderer-specific settings still receive authoritative validation in the live editor; the catalog does not create a second mutation engine.

Document-targeted snapshot, preview, apply, and validation requests wait for the selected tab's editor state to settle before reading its callbacks. If the teacher selects another tab during that handoff, the request returns `409 DOCUMENT_CHANGED` rather than acting on the wrong document. Live snapshots report unsaved recovered drafts as dirty in both the file and tab summaries.

`mauth_snapshot` accepts an optional `questionId` to return just that question's summary. The document-wide `snapshotId`, `mutationBase`, `questionCount`, file state, and open-tab list remain unchanged. `snapshotScope.summaryOnly` identifies this projection; it is not a full-content export. A missing id returns `QUESTION_NOT_FOUND`; storage errors pass through unchanged. This filter does not activate a tab, while an explicit `documentId` retains the normal foreground-targeting behavior.

The action-preview and action-apply tool descriptions reinforce the same authoring contract: use `question.add.question.text` or `question.update.patch.text` for a main stem, and reserve text modules for prose that genuinely needs an ordered block position or special rendering.

Run `pnpm agent:doctor` to check API health, web reachability, MCP dependencies, discovery docs, and active editor presence. Run `pnpm macos:build:agent` followed by `pnpm smoke:agent-connector` to exercise MCP negotiation and a live snapshot through the generated self-contained bundle.

Keep `pnpm test:web-actions`, `pnpm smoke:context-menu-actions`, and `pnpm smoke:file-manager` green while evolving the bridge. Comments and suggestions are intentionally non-mutating review state; applying document edits still goes through preview/apply action batches.

## Native PDF Export

Use `mauth_pdf_export` for assessment exports; the harness needs only MCP. It calls the installed desktop app's canonical React print stage, waits for fonts and diagram readiness, checks oversized question blocks, and invokes Electron `printToPDF` with CSS page size, backgrounds and no Chromium headers/footers. It never opens a print/save dialog. Browser-only editors return `DESKTOP_REQUIRED`.

```json
{
  "copy": "student",
  "documentId": "<open document id>",
  "baseSnapshotId": "<optional current snapshot id>",
  "idempotencyKey": "<stable retry key>"
}
```

Math Notes have one copy, requested with `student`. `copy` defaults to `student`; `solutions` exports test answers, and `teacher` is an investigation rubric copy. The target is an immutable capture of that open tab, including unsaved work and current logo assets. Export does not activate the tab, change copy mode or selection, save the document, add history, or alter its revision. A supplied stale snapshot returns `STALE_SNAPSHOT`. Concurrent print/export returns `PRINT_BUSY`; failed or pending diagram/font readiness returns `PRINT_NOT_READY`, and oversized question blocks return `PRINT_LAYOUT_OVERFLOW`. Successful rendering is not mathematical/content certification.

The response includes `artifact` (`id`, `path`, `filename`, `mimeType`, `bytes`, `pages`, `sha256`, `uri`) and `source` (`documentId`, `snapshotId`, `path`, loaded `revision`, `dirty`, `copy`, `contentSha256`). The content digest covers the captured document and shared logo assets; the PDF digest covers actual output bytes. `pages` counts the prepared print layout. Student and Solutions PDFs should both be inspected after assessment edits.

PDFs are private, uniquely named artifacts under the app-data `exports/<uuid>/` directory, separate from authored files, autosave and version snapshots. Existing PDFs are never overwritten. They remain until removed locally; keep required deliverables elsewhere. Export is limited to 32 MiB. There is no arbitrary output path or generic filesystem read argument.

Call `mauth_pdf_read` with the returned `id` to receive an embedded `application/pdf` resource, or use MCP `resources/read` on `mauth://exports/<id>/pdf`. Retrieval travels through the app's authenticated bridge and narrow preload API; the connector does not read arbitrary local files. The app must be running. This allows a harness to retrieve and review PDF bytes through MCP alone. Read failures return `PDF_NOT_FOUND`.

HTTP equivalents are `POST /api/agent/current/pdf/export` (requires `Idempotency-Key`) and `POST /api/agent/current/pdf/read` with `{ "id": "<export uuid>" }`. Exports use the longer bridge timeout; use a client timeout above 60 seconds for complex papers. Reuse the same idempotency key for an identical retry. A connector already running when the app is upgraded needs reconnection to discover new tool definitions; restarting the teacher's app alone does not replace an existing MCP process.

For source verification, `pnpm smoke:agent-pdf` exports both copies of the active assessment and verifies MCP resource bytes, SHA-256, retry identity and unchanged tabs/snapshot. `--connector <bundled executable>` exercises the installed connector; `--title-contains <text>` selects matching open assessment tabs and `--output <folder>` optionally retains the received PDF bytes and evidence outside teacher storage. No browser or HTTP fallback is used by this smoke.
