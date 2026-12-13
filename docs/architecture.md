# Mauth Studio Architecture

This document describes the current Mauth Studio system from process startup to document editing, persistence, rendering, agent operation, and verification. Read `docs/current-state.md` first for the current worktree checkpoint and immediate next work.

## System Shape

Mauth Studio is a local-first desktop application with a React editor, a local FastAPI sidecar, and an external-agent control plane.

```text
Electron desktop app (macOS distributed today)
  -> packaged Vite/React editor
  -> packaged FastAPI sidecar on a dynamic loopback port
       -> maths and formatting services
       -> file-backed document workspace
       -> local agent bridge coordinator

external agent or MCP client
  -> local agent bridge
  -> active React editor tab
  -> shared Mauth action layer
  -> editor history, validation, autosave, and project-file save
```

The editor renderer is the authoritative live editing surface while it is registered with the bridge. Visible project files and their revisions are the durable source of truth. Autosave is recovery state, not a saved project file.

Generated Penrose SVG is untrusted, including output from Advanced Style. Geometry, networks and sets share a final DOMPurify SVG boundary after label presentation and before active DOM insertion. It removes event handlers, active elements, external references and arbitrary CSS. Vetted inline typography/presentation becomes SVG attributes; local glyph, clip and mask references and label/solution metadata remain available. This does not change the authored construction or label offsets. Uploaded SVG images use the separate image element renderer.

## Runtime And Desktop Shell

Desktop file commands use narrow preload methods for native Open/Save dialogs, recent-document registration, and Finder reveal. The renderer routes selected files through the existing document-open queue and revision-aware persistence controllers. Save As uses a scoped backend destination lookup, without changing other tabs' folder ownership; a content-hash precondition also protects against external edits while the dialog is open. Backup, restore, and version history have separate menu commands. Browser use keeps the Files drawer.

Normal macOS use starts through the installed app:

```bash
open ~/Applications/Mauth\ Studio.app
```

`pnpm macos:build` creates a Hardened Runtime, ad-hoc-signed local bundle and `pnpm macos:install` installs it. `pnpm macos:release` creates the Developer ID signed/notarized artifact set, while `pnpm macos:ship` guards and publishes that set as a GitHub prerelease. The Electron main process:

1. reserves a dynamic `127.0.0.1` port;
2. starts the packaged FastAPI executable as a child process;
3. creates the application window immediately and presents a restrained bundled loading page;
4. polls the minimal `/api/health` route until the sidecar can accept requests;
5. generates a random per-launch bridge token and writes it with the URL in a private runtime manifest under the operating system's application-data directory for Codex/MCP discovery;
6. navigates the same window to the built editor served beside the API on the local origin; and
7. removes the manifest and stops the sidecar when the app quits.

Update-enabled packaged releases use `electron-updater` against the public GitHub alpha channel. A check runs once shortly after launch and is also available from the application menu. Downloads and restart/install actions each require teacher confirmation; source-development and ad-hoc directory builds without `app-update.yml` never check. The updater consumes the signed ZIP and `latest-mac.yml` published beside the signed DMG. The first updater-enabled release after 0.1.0 remains a manual bootstrap install because 0.1.0 did not contain an updater.

Electron owns desktop-only application commands that should not consume editor toolbar space. **View > System Status…**, **View > Toggle Light/Dark Mode**, and **Tools > Check Solutions…** cross the sandboxed preload boundary as narrow command events and invoke the same React status-panel, theme-controller, and solution-validation paths as the browser-development fallback buttons. The active Student/Solutions toggle communicates the authoring layer without a second Layers badge. The renderer never receives Node or unrestricted IPC access.

MCP PDF export captures an immutable open-tab document and logo snapshot into the same print-preview component used by human printing. It does not activate a tab or change editor/history/save state. After shared font/diagram readiness, narrow preload IPC invokes Electron printToPDF and writes an exclusive mode-0600 PDF beneath the platform app-data exports directory. Only the main editor frame can invoke export/retrieval. Authenticated bridge export/read routes return metadata and bounded PDF bytes; MCP exposes a resource link, embedded PDF read tool and resource template. No harness browser/OS print automation, arbitrary output paths or alternative PDF renderer is involved. These exports are separate artifacts, never document caches embedded in .mauth files.

The initial `BrowserWindow` is created hidden only long enough for the local loading page to render, then presented by the first of Electron's `ready-to-show` or main-frame `did-finish-load` signals. This makes the application responsive before Python finishes importing the maths stack without showing a blank or partly rendered editor. The loading page has no external dependencies, honours the system light/dark preference and reduced-motion setting, and is replaced in the same window once health passes. File-open events stay queued until the real editor origin finishes loading, so the transient page cannot consume a document request. Reactivating the app or opening a second instance restores and focuses the existing window rather than leaving a healthy renderer hidden.

Desktop portability is an explicit boundary rather than a claim that every package is already shipped. `desktop/platform-paths.mjs` owns application-data discovery and development/packaged helper names for macOS, Windows, and Linux. The source shell starts Vite through Electron's Node mode instead of a Unix `.bin` shim and selects the correct virtual-environment Python path for the host. Folder selection uses Electron's native directory dialog through narrow preload IPC; the older AppleScript API route remains only a browser-development fallback on macOS. Quick Look, Finder registration, Apple signing/notarization, and `latest-mac.yml` remain macOS adapters. A Windows or Linux release still requires native sidecar builds, installer/update metadata, connector launchers, signing, and real platform QA.

The packaged sidecar includes the Python maths stack as a PyInstaller `--onedir` directory rather than a self-extracting `--onefile` executable. Its nested `sidecars/mauth-api/mauth-api` launcher starts directly against adjacent bundled libraries, avoiding temporary extraction on every app launch. The packaged app verifier requires that executable, checks its architecture, and starts its help path before accepting the bundle. Penrose remains a separate bundled renderer, with Electron supplying its Node runtime. The BrowserWindow uses context isolation, renderer sandboxing, no Node integration, and main-process authorization-header injection for local API traffic. The session hook observes requests without relying on a dynamic-port URL filter, then injects the token only when the request has an `/api/` path and its origin exactly matches the current app or API origin; unrelated loopback and external traffic never receive it. When the desktop token is configured, every `/api/*` route except health and system status requires it; discovery docs remain public. External tools discover the token through the private runtime manifest. Unauthenticated local requests receive `401 AGENT_AUTH_REQUIRED` for bridge routes or `401 API_AUTH_REQUIRED` for other private APIs. Navigation outside the local app origin opens in the system browser.

`/api/health` is the startup readiness contract and deliberately performs no documents-folder or system-status work. `/api/system/status` remains the richer diagnostic route. For an external cloud-backed documents folder it reports configured identity without opening `.mauth/project.json`; unavailable File Provider placeholders return `503 STORAGE_UNAVAILABLE` on normal project routes rather than blocking app startup. The older `dev:launch:desktop` browser stack remains a debugging path. `pnpm macos:dev` runs the Electron shell from source with a watched Uvicorn API and Vite HMR renderer on separate dynamic loopback ports; the private runtime manifest records the API and web URLs independently. Electron main-process and packaging edits still require a development-shell restart. See `docs/agent-local-setup.md`.

## Frontend Composition

The frontend is in `apps/web` and uses React, TypeScript, Vite, Tailwind, MathJax SVG, JSXGraph, Penrose, and Plotly.

`apps/web/src/App.tsx` is the composition shell. It still coordinates too much and is being reduced incrementally. New separable state or workflows should move into:

- `apps/web/src/hooks`: stateful controllers and lifecycle composition;
- `apps/web/src/lib`: pure document, action, validation, persistence, and geometry helpers;
- `apps/web/src/components`: editor, preview, inspector, dialog, solution, and file-manager UI.

The intended frontend dependency direction is:

```text
App composition
  -> focused controllers/hooks
  -> pure helpers and Mauth actions
  -> shared schema

components
  -> callbacks/actions supplied by composition
  -> rendering helpers
  -> shared schema
```

Avoid adding a second mutation path inside a component. Human controls and agent operations should use the same structured Mauth action contract where practical.

The concrete stateless editor runtime is assembled once in `editorApplicationRuntime.ts`. It wires the shared id factory, content-block factories, document normalizers, TOC summaries, block selection, duplication, persistence, version previews, and solution-validation runtime used by the composition shell. `App.tsx` consumes those configured contracts rather than rebuilding them at module scope. Keep React state and lifecycle effects out of this runtime; reusable stateful callback identity lives in the focused `useStableEvent` hook.

Question reorder and question-boundary page-break movement are composed through `useQuestionPageBreakDragController`, with drag state in `useQuestionPageBreakDragState` and pure boundary/no-op/relocation rules in `editorQuestionPageBreakDrag.ts`. Module, part, subpart, and nested editor-page-break movement are composed through `useNestedEditorDragController` and `useNestedEditorDragState`. Pure hierarchy, move-action, keyboard-intent, destination, and atomic page-break rules live in `editorSubsectionDrag.ts` and `editorNestedDragActions.ts`; shared DOM placement and drag-image behavior lives in `editorDragDom.ts`.

Question creation, deletion, question-boundary page-break creation/removal, and their post-action focus changes are composed through `createEditorQuestionLifecycleController`. Pure question factories, fallback-selection rules, destination helpers, and action construction stay in `editorQuestionLifecycle.ts`. Keep those commands on the shared document-action path rather than rebuilding lifecycle behavior inline in `App.tsx`.

Question, part, subpart, and content-module mutation callbacks are built by `createEditorContentMutationActions` in `editorContentMutationActions.ts`. It maps human editor operations to the same structured Mauth actions used by external agents, including selected blocks nested in columns, preview graph edits, module insertion/removal, part/subpart creation, and nested page-break insertion. `App.tsx` supplies current state and navigation callbacks; it should not reintroduce parallel mutation logic.

Question, part, and subpart panel callbacks are assembled by `createEditorPanelRenderers.tsx`. Pure render decisions live in `editorPanelRenderPlans.ts`, which selects solution-visible blocks, hierarchy targets, scope blocks, and anchors before the React adapters render `EditorQuestionPanel`, `EditorNestedPartPanel`, and `EditorScopedContentBlockPanel`. Keep hierarchy and visibility decisions in those plans rather than rebuilding them inline in `App.tsx`.

Editor context commands are composed through `useEditorContextCommandController`. Its `editorContextCommandRuntime.ts` owns selection, duplication, movement capabilities and dispatch, deletion, nested-column behavior, and post-action focus; the hook attaches the global Delete/Backspace listener to the same runtime. Context menus and keyboard commands must not grow separate hierarchy or mutation logic.

Editor/preview navigation is composed through `useEditorNavigationController`. It owns active-question selection, anchor activation, reveal sequencing, containing-panel open signals, queued editor/preview jumps, graph-child preview mirroring, preview click routing, pane toggles, and left-edge editor pinning. Pure activation and reveal decisions live in `editorAnchorActions.ts`; `App.tsx` should supply state setters and renderer anchors rather than rebuilding navigation wrappers.

Workspace presentation state is composed through `useEditorWorkspacePresentationController`. It owns deferred preview document values, current and deferred mark totals, page-format and zoom state, pane visibility, shell/workspace grid styles, document TOC construction, and active preview-anchor projection. Pure visibility, grid-layout, and page-break-anchor rules live in `editorWorkspacePresentation.ts`, while pure preview fit and maximum-zoom calculations live in `previewZoom.ts`. Preview zoom may fill the usable width of whichever Preview pane remains, including beside the Editor or Inspector, while retaining a small horizontal gutter. Keep document mutation, persistence, navigation intent, and rendering behavior outside this presentation boundary.

The open document's editor/inspector/preview layout is rendered by `DocumentEditorWorkspace.tsx`. It owns only presentation composition: active front-matter/page-break/section/question surface selection, conflict-banner placement, inline inspector placement, the preview pane, and synchronising the rendered preview selection after layout changes. In the wide layout, the active editor surface uses the full grid column with one compact edge inset; do not reintroduce an inner maximum-width wrapper that creates unused bands between the document rail, Editor, and Inspector. Opening the Inspector must always reveal its pane and reserve its layout column, even before an inspectable block is selected; `SelectionInspector.tsx` owns the corresponding actionable empty state. `DocumentEditorWorkspaceBindings.tsx` adapts the existing selection, navigation, context-menu, drag, mutation, lifecycle, solution, front-matter, conflict, and preview contracts to that renderer and assembles the established panel renderers. `documentWorkspaceRenderPlan.ts` contains the pure surface precedence and label rules, while `documentWorkspaceBindings.ts` contains only the supported-solution-handler and void async-command binding decisions. Document state, mutations, history, persistence, navigation intent, and preview-edit callbacks remain owned by their existing controllers; do not add a second action or session path inside either workspace component.

The quick document rail and expanded document table of contents are composed by `DocumentNavigationWorkspace.tsx`. It adapts the existing editor-navigation, question lifecycle, section-heading lifecycle, and question/page-break drag controllers to `DocumentNavigatorRail` and `DocumentNavigator`; it does not own their state or actions. `documentNavigationPresentationPlan` supplies expanded-panel visibility, notes-versus-assessment item labels, and the shared `miniToc` context-menu origin. Keep future navigator behavior on those existing controllers rather than adding local movement, selection, or mutation state to the workspace component.

The application header is bound by `AppHeaderWorkspace.tsx` and rendered by `AppHeader.tsx`. The workspace receives the existing pane/navigation, file-status, document-session, file-manager, System status, theme, solution-mode, solution-validation, print, and editor-history contracts by domain. `appHeaderBindings.ts` maps those contracts to the renderer props and owns only the explicit async-close and panel-open callback wrappers. Keep save, close, solution, print, pane, theme, and history decisions in their existing controllers rather than adding header-local state or commands.

Application overlays are bound by `AppOverlayWorkspace.tsx` and rendered by `AppOverlays.tsx`. The workspace adapter receives the existing file, documents-folder, version, backup, file-operation, status, validation, action-proposal, context-menu, dialog, and print contracts by domain; it maps them to the established overlay component props without owning state or creating another action path. `appOverlayPresentation.ts` contains only visibility and proposal-draft presentation rules. Keep file/session decisions in their existing controllers and keep overlay components focused on rendering.

Renderer-specific inspector surfaces should leave `SelectionInspector.tsx` as focused components rather than growing one conditional monolith. `Geometry2DSelectionInspector.tsx` owns the geometry canvas and point, segment, arc, angle, and construction-marker controls. Pure geometry-child anchor parsing, parent-anchor resolution, and inspector-title selection live in `geometry2dInspectorSelection.ts`; both the parent inspector and the geometry component consume that shared selection contract. Keep block updates on the callbacks supplied by `SelectionInspector` so extraction does not create another mutation path.

`Graph2DSelectionInspector.tsx` similarly owns graph canvas, function, feature, grid, size, label, and solution-layer controls. `graph2dInspectorSelection.ts` owns function/feature anchor parsing, readable titles and summaries, sibling-preserving patches, solution-layer clearing, and feature-specific label-mode choices. The parent inspector uses the same selection object for its header and renderer branch, while the extracted component continues to mutate through supplied `onBlockChange` and `updateGraphConfig` callbacks.

`PenroseSelectionInspector.tsx` owns the shared Penrose scale controls plus geometry/network resampling, network visibility, and Venn set-count/notation/count/shading controls. `penroseInspectorSelection.ts` selects the family title and normalized network or set view data. Mutations still use the existing `moduleSettingsPatches` helpers, which return structured data and clear stale custom Substance where required; the component does not duplicate that renderer invariant.

`Vector2DSelectionInspector.tsx` owns vector label style, axes/grid visibility, coordinate bounds, dimensions, equal-scale mode, and major/minor grid intervals. `vector2dInspectorSelection.ts` normalizes its view state and provides the existing visibility and interval patches, including keeping automatic axis-number intervals attached to the corresponding major-grid step. The component keeps mutations on the parent `onBlockChange` and `updateGraphConfig` callbacks; grid interval edits must not resize or reframe the stored vector graph.

`Graph3DSelectionInspector.tsx` owns the rectangular 3D frame dimensions, saved camera values, and camera reset. The controls are labelled **Frame width** and **Frame height** because they allocate page-layout space; they do not change the renderer's 1:1 horizontal/vertical screen scale. `graph3dInspectorSelection.ts` normalizes frame dimensions and camera state, while `graph3dViewPatch` and `graph3dResetViewPatch` remain the metadata-preserving mutation rules. The component receives the parent block/config callbacks; camera edits must not resize the diagram or bypass the shared document update path.

`StatsChartSelectionInspector.tsx` owns Plotly chart type, dimensions, grid/fill visibility, fill colour, and fill opacity. Blank-axes Content shows only its plotted series; it hides the unrelated raw-observation input because the renderer ignores `data.values` for this chart type. Stored data remains available for deliberate type changes. `statsChartInspectorSelection.ts` normalizes data/options and supplies sibling-preserving data/options patches plus the existing zero-to-one opacity clamp. Options dimensions remain mirrored onto the shared graph config, and the component continues to mutate through the parent block/config callbacks rather than creating a Plotly-only state path.

`ImageSelectionInspector.tsx` owns image name, alternative text, and display dimensions. `imageInspectorSelection.ts` normalizes image metadata and keeps the existing `420` by `260` dimension fallbacks. Metadata edits continue through `imageDataPatch`, which preserves the embedded source, MIME type, and natural dimensions while clearing graph-only content; display-size edits use the parent block/config callbacks and do not create an upload or image-storage path.

`BasicBlockSelectionInspector.tsx` owns the non-diagram columns, choices, table, and answer-space controls. `basicBlockInspectorSelection.ts` normalizes the selected view state, while column/table mutations continue through the existing limits and patches in `moduleSettingsPatches.ts`. `DiagramSelectionInspector.tsx` owns diagram type/alignment controls and dispatches to the focused renderer inspectors; `diagramInspectorRouting.ts` keeps base controls hidden while a function, graph feature, or geometry primitive is selected. `SelectionInspector.tsx` is now the small header, solution-control, and surface-routing shell rather than a block-kind or renderer implementation.

3D preview label and camera changes use focused callbacks against the complete authored config. Student filtering must not disable interaction, and solution display colours must not be written back as source styles. Label identities are resolved before filtering, screen offsets account for preview scaling, and the renderer exposes a shared label role for inspection.

## Renderer Loading And Print Safety

`PreviewDiagram` loads JSXGraph, 3D, vector, statistical, and Penrose-backed components on demand. Measurement placeholders preserve frame dimensions without loading an engine. Suspense placeholders and renderer failures participate in print readiness; a failed diagram cannot silently become a blank printed area. `functionGraphExpressions.ts` owns expression conversion and implicit-relation snapping shared by Content and rendering, so editing a blank document no longer imports JSXGraph through a helper.

Compiled Penrose geometry/network scaling retains paper-size line weights, dash spacing and point-dot radii alongside fixed-size labels; the solved coordinates and geometric radii remain unchanged.

Compiled Penrose crops retain 14 solver units of outer clearance around the native bounds. Native Venn diagrams trim six units of empty canvas from each outer edge without moving their circles, names, counts or universe rectangle. JSXGraph coordinate/vector boards use a 30 px axis-content reserve, with smaller base edge padding; geometry boards use 32 px before equal-scale fitting. Plotly margins are four pixels tighter on each side, with extra top clearance when a horizontal y-axis label accompanies a title. The 3D viewport retains 82% of its square board extent and a 9% margin per side: smaller margins clipped the lower outline of a tall cylinder in render verification. Images already add no renderer padding. These defaults preserve authored dimensions, camera state, mathematical ranges and saved label offsets; cropped Penrose/Venn frames become slightly smaller at the same scale.

Default equal-length tick strokes are 25% shorter: the school Penrose style uses a 5.25-unit half-length and JSXGraph geometry uses a 12 px full length. Tick counts, spacing, custom Penrose styles and explicit teacher-set geometry sizes remain authoritative.

The compiled Penrose renderer validates active solver constraints after optimization, because `EPConverged` can still contain substantial constraint violations. It requires finite coordinates and residuals, with positive residuals at most 0.001 in solver units. Up to eight deterministic candidates reuse the compiled graph and label cache; retry seeds derive from the requested variation without changing the saved construction. Accepted responses expose `metadata.constraintValidation` with tolerance, maximum violation, checked count, requested/resolved variation and attempt count. Only built-in school-preset label `disjoint`/`onCanvas` preferences are reported as separate label-layout warnings: fixed automatic offsets can make those clearances infeasible even for exact geometry. Mathematical and custom Style constraints remain required. Exhausted retries return an actionable render error with no SVG; preview and print readiness reject it. This is numerical validation of active solver constraints, not a proof of unstated mathematics or visual label clearance. The native fixed Venn renderer does not use this solver path.

Penrose responses and imported images expose loading/ready/error states beyond component loading. A changed Penrose request cannot reuse a previous request's readiness, aborted responses cannot replace current geometry, and an empty SVG response is an error. Image load failures and missing image sources also block printing.

Penrose core is pinned by the lockfile to 3.3.1. Standard network rendering adds soft edge-length objectives without treating weights as lengths. It ranks up to eight constraint-valid deterministic candidates by crossings, node/edge obstruction, label collision, clipping and ambiguous weight attachment. After solving, a bounded deterministic label-placement pass uses actual MathJax dimensions, chooses nearby positions on either side of an edge or around its node, and checks other labels, lines, nodes and loops. These automatic translations live inside the separate manual label-offset wrapper, so dragging does not rerun layout or move geometry. Advanced Substance is supported; explicit directional point-label hints and custom Style/domain remain authoritative. `metadata.networkLayout` describes automatic placement only; teacher offsets can intentionally override it and current-preview inspection remains necessary. Candidate ranking is a heuristic, not a promise of planar or optimal layouts.

Resample clears manual Penrose geometry/network label offsets while retaining authored construction, style and hidden answers. The shared action and human control each create one history entry, so Undo restores both the old variation and manual positions. Reset label positions leaves the variation unchanged. Graphviz is a development comparison dependency only, accessed by `pnpm compare:network-layouts`; it is not bundled as an alternative production renderer.

Penrose rendering shares identical in-flight requests and retains at most 32 successful full-spec results in an in-memory LRU cache. At most two renderer children run concurrently, with a bounded queue and a 30-second child deadline; no generated output is written into teacher documents. Timeouts kill/reap the child and return a structured 504, while a full or expired queue returns 503. Failures and empty output are never cached. The web request retries transport/502/503/504 failures once after a cancellable delay, preserving the exact construction. Remaining failures expose Retry diagram; this reruns the same request without resampling or editing label offsets. Changed requests and unmounts cancel automatic recovery. Constraint failures remain explicit and are not automatically retried; all pending/error states still block printing under the existing print deadline.

The Print button and Command/Ctrl-P share a bounded preflight. Diagram readiness, fonts, and two settled layout ticks share one deadline, with timer fallbacks for background windows. Errors or timeout show Retry/Cancel instead of opening Print. Retry remounts the print surface. Document edits, tab changes, and copy changes invalidate pending work; cancellation restores the window title. Browser-native print commands outside this app-controlled path cannot be cancelled by `beforeprint`.

`pnpm test:visual` compares representative Student and Solutions print pages, exports actual PDFs, and checks compact print failure/retry and blank-document lazy loading. Run `pnpm build:web` first. `pnpm benchmark:web` records non-gating first-graph, copy-switch, and editing timings and resource sizes for a 30-question fixture; first-graph timing is not full-document completion. Both use mocked API traffic and disposable browser storage, never the teacher's active folder. Baselines are platform-specific; review every changed image before deliberately updating them with Playwright's `--update-snapshots` option.

`MAUTH_DESKTOP_USER_DATA` optionally selects an absolute diagnostic profile, including isolated recovery, runtime manifest, and instance lock. Pair it with `MAUTH_DOCUMENTS_ROOT` for disposable native QA. Normal launches retain the platform's conventional application-data directory. `pnpm smoke:packaged-opening` exercises the built bundle and bundled connector with an isolated profile; it never changes the normal installed profile. `MAUTH_PACKAGED_APP` can target another local bundle. Native quit confirmation is stubbed only inside this test process; real cloud hydration and signed in-app updates require separate verification.

Penrose geometry and network labels are tagged by stable Substance-name/shape ids in the native SVG. Network node names, edge weights and self-loop weights share this path. Relationship aliases are assigned before solution filtering so earlier hidden links do not retarget shared weights. Shared presentation helpers apply saved viewBox-unit offsets after optimization, and the preview's pointer/keyboard adapter commits only a focused label-position patch against the complete authored config. Label-only edits exclude those offsets from the renderer request key, so they reuse the solved SVG; React updates, copy filtering, history, saved documents and print all use the same offsets. Pointer cancellation or unmount restores the in-flight visual state without a document mutation. Labels stay within the existing drawing frame, leaving page allocation unchanged. Resample preserves relative overrides; Settings can restore all automatic positions.

Every draggable label uses the same transient `data-mauth-label-dragging` presentation state: a blue one-pixel dashed outline with a three-pixel gap during pointer dragging. `diagramLabelFeedback.ts` draws that rectangle in screen space outside the SVG viewBox and zoomed preview page, following the label's live screen bounds. Stroke, dash spacing and gap therefore stay consistent across diagram scales and renderers. The Penrose geometry/network, shared JSXGraph HTML-label (functions, coordinates, geometry and vectors), and projected 3D adapters start and stop this feedback in their existing drag lifecycle. Release, cancellation, lost pointer capture and unmount remove it; print CSS hides it even during an active drag. Penrose keyboard focus uses the same overlay, without relying on browser focus-visible heuristics for pointer feedback or leaving a pointer outline after re-rendering. This state belongs only to the UI DOM and never to saved diagram data or renderer SVG exports. Static labels do not acquire drag behaviour from the styling.

## Document State And Actions

The shared document schema lives in `packages/shared/src/index.ts`. A document contains front matter, section headings and flow, questions, parts, subparts, content modules, formatting configuration, solution visibility, and diagram configuration.

The main action engine is `apps/web/src/lib/mauthActions.ts`. Related validation and settings patches live beside it. The action contract supports dry runs before a batch is committed.

The normal mutation flow is:

```text
current editor snapshot
  -> action validation
  -> action dry run and preview summary
  -> atomic apply against the expected snapshot
  -> one editor-history update
  -> validation refresh
  -> autosave
  -> revision-aware project-file save when required
```

Direct edits to saved JSON are reserved for recovery or migration because they can bypass editor history, active revisions, autosave, and version snapshots.

## Document Lifecycle

Document open, close, save, discard, autosave, conflict recovery, and active-file synchronization are composed through focused hooks under `apps/web/src/hooks`, particularly `useDocumentSessionController` and the project-file controllers. Recovery-copy and confirmed reload conflict actions are created inside `useDocumentSessionController` after persistence and open controllers are available, rather than being separately wired by `App.tsx`.

`useEditorDocumentTabsController` composes several document sessions inside that one editor window. A tab captures the structured document, independent undo/redo stacks, selection/navigation anchors, folder/project identity, active path and loaded revision, save fingerprints, conflict/status state, and dirty flag. Switching captures the outgoing tab before restoring the target; an unavailable external folder does not erase the restored tab's cached contents. If the active recovery draft is newer but its project lookup failed, merge the folder identity from its matching session tab without replacing the newer draft. Opening a saved file activates an existing identity-matched tab or creates one, while New Document creates a draft tab. Closing a clean background tab leaves the active document unchanged. A dirty background tab is activated for its save/discard/cancel guard. Closing the active tab restores its neighbor. The desktop File menu sends Command-W through the narrow preload bridge to this same guarded active-tab close path; after every document has closed, Command-W may close the empty window, while Command-Shift-W remains the explicit window-close shortcut. The active tab alone owns preview, print, file sync, and the live React bridge state.

`useEditorProjectPersistenceController` is the composition boundary for active-file path/revision refs, the last durable save fingerprint, current document fingerprints, browser and disk draft autosave, derived file/header status, and the before-unload guard. It delegates those behaviors to the existing focused hooks and does not open, save, close, reload, or synchronize project files itself. Those mutations remain exclusively on `useDocumentSessionController` and the project-file controllers so extraction from `App.tsx` cannot create a second lifecycle path.

Startup stale-file reconciliation is implemented in the tested `projectAutosaveResolution.ts` runtime. Clean stale autosaves advance to the current disk revision; dirty or unverifiable stale autosaves retain their local snapshot and expose a revision conflict. Recovery-copy and destructive reload orchestration is implemented in `projectFileConflictWorkflow.ts`, with the React hook supplying the Mauth confirmation dialog and persistence callbacks.

While a saved document is open, `useActiveProjectFileSyncController` polls a targeted file-summary endpoint through an explicit active-file outcome contract. Requests carry the owning folder identity, and pending reads must recheck tab id, path, revision, and fingerprint before applying anything. Storage/network failures are absorbed as `unavailable`; a missing file and a newer dirty file remain distinct. Mauth reports reconnection only when the active file is confirmed current or safely reloaded. Save completion updates only its originating tab's file metadata and save baseline, never another tab's document or subsequent edits.

Opening another document preserves the current tab rather than invoking a replacement transition. Finder requests wait for recovery hydration and other file operations, then use an ordered queue and the atomic `open-document` endpoint. That endpoint validates the requested file and project index before selecting its folder. Unavailable cloud indexes produce a named, retryable error dialog; the requested file is never confused with a still-visible recovered draft. A successful open creates or activates a tab, preserving an already-open dirty copy.

Folder switches and active-file version restores still use `projectFileBeforeOpenWorkflow.ts`: save, save a recovery copy, deliberately continue without saving, or cancel. Cancellation and recovery-copy failure block the requested replacement. `projectFileVersionRestoreWorkflow.ts` enforces this guard before invoking the disk restore; inactive-file restores do not disturb the current document. Draft and tab-session backups are independently serialized and automatically retried, without depending on access to cloud project metadata.

Startup disk/browser hydration and revision reconciliation are composed through `useEditorStorageHydrationController`. Reusable logo state and persistence are owned by `useLogoLibraryController`; document lifecycle code imports portable logos through that controller rather than maintaining another logo store.

Front-matter logo interactions use the tested `createFrontMatterLogoActions` runtime so logo selection, uploads, metadata changes, selected-school-name synchronization, and deletion fallback all emit explicit document actions without returning persistence logic to `App.tsx`.

The title-page logo picker uses the focused `MauthSelect` listbox rather than a native Chromium `<select>` popup. This keeps Mauth's typography, selected check gutter, row alignment, focus, and keyboard navigation under app control while continuing to send the same logo-selection document action. Keep this component presentation-only; logo persistence and school-name synchronization remain in the existing front-matter logo action runtime.

Important distinctions:

- **Editor state**: the current in-memory document and undo history.
- **Project file**: the visible saved file and its loaded revision.
- **Autosave draft**: recovery protection for current editor state.
- **Version snapshot**: a prior durable project-file revision.
- **Recent document**: a pointer to a previously opened file, not part of the current folder listing.
- **Legacy saved test**: migration input retained for compatibility, not the normal save model.

Any lifecycle change must preserve these distinctions and keep the loaded revision attached to the active file.

## Storage

The default visible document workspace and app state are:

```text
~/Documents/Mauth/
  Documents/       visible teacher files and folders

platform application-data/Mauth Studio/
  storage/         active-folder identity, autosave, logos, default-project metadata
  runtime.json     live packaged-app discovery record
  desktop.log      desktop-shell diagnostics
```

On macOS, the platform application-data directory is `~/Library/Application Support`. Windows uses the current user's roaming application-data directory and Linux follows `XDG_CONFIG_HOME` or `~/.config`.

`apps/api/app/services/storage.py` implements file-backed legacy, logo, and project storage. `apps/api/app/api/storage.py` exposes the HTTP routes.

The Files drawer can switch to an external documents folder. That operation changes the active workspace identity; it must not import browser fallback data or unrelated legacy files into the selected folder. Canonical `.mauth` documents are versioned JSON editor snapshots; `.test.json` remains a compatibility format and `.mauth.md` remains the separate text interchange format. The desktop shell chooses folders through a native Electron dialog and forwards document-open events through a narrow preload bridge into the normal guarded editor lifecycle. The packaged macOS shell additionally registers `.mauth` with Finder. Project metadata and versions for that selected folder remain in its hidden `.mauth` directory, while global autosave, logos, and the remembered path remain in the platform application-data directory.

The packaged app also owns the native Finder presentation boundary for `.mauth`. Electron exports the `au.edu.acc.mauth-studio.document` UTI and a dedicated portrait document icon with the Mauth M. Finder uses that icon directly; Mauth does not register a thumbnail provider because macOS applies inconsistent framing to generated thumbnails. A sandboxed Swift Spacebar Quick Look preview extension under `native/MauthQuickLook` presents stable JSON metadata such as title, school, subject, assessment type, marks, questions, sections, and investigation task in an AppKit text view. The extension does not start a WebKit or network process, use the running API, mutate documents, resolve autosave state, or embed preview/PDF caches in the file. Full visual page rendering remains owned by the React preview and browser print pipeline.

Project saves use base revisions. Complete revision checks, version snapshots, index reconciliation, and writes share a reentrant process lock and a bounded local file lock across app processes using the same private state root. Revision-aware moves retain file identity, versions, and old-path tombstones. Tab-bound requests carry `documentsPath` so changing the selected folder cannot redirect an in-flight read or write. This is not a cross-computer cloud lock. See `docs/storage.md` for the full storage contract and recovery rules.

## Local Agent Bridge

The bridge is implemented by FastAPI coordination routes in `apps/api/app/api/agent.py` and a browser-side controller in the web app. It requires one active browser editor session to register with the API; that editor session may contain several document tabs. The bridge can list, template-create, open, and guarded-close documents through the existing selected-folder, project-file, revision, and tab controllers. It does not own a second document store. Snapshots report the active document id and compact open-document list. Snapshot, preview, apply, and validation requests accept an optional `documentId`; the browser visibly activates that tab before handling the request, so agent work stays on the same document state and history path as teacher work. The browser session unregisters on normal page exit; the API removes it and releases pending requests immediately so a closed app page does not remain as a false active editor until the TTL expires.

The external authoring loop is:

```text
mauth_snapshot
mauth_actions_preview
mauth_actions_apply
mauth_validation_run
browser verification
```

Lifecycle operations precede or follow that loop as needed: list/open selects an existing file, create uses the UI template factory plus `baseRevision: null`, and close defaults to refusing dirty state. Create, apply, and close are idempotency-keyed. Relative path validation and project-file revisions remain enforced before the editor tab changes.

The MCP process in `scripts/mauth-agent-mcp.mjs` is a wrapper over this local HTTP bridge. Release builds bundle it and its JavaScript dependencies into `Contents/Resources/agent/mauth-agent-mcp.mjs`, with an executable launcher that uses the app-owned Electron runtime in Node mode. Tool definitions expose explicit input/output schemas, local-only annotations, structured results plus equivalent JSON text, and MCP error flags for failed bridge responses. The repository wrapper and generated connector share the same source and are not separate document implementations. Comments, suggestions, presence, and events are collaboration/review state; document mutations occur only through revision-safe lifecycle operations or an applied action batch.

**Help > Set Up Codex or Claude...** uses main-frame-only IPC to start a short-lived helper, not an editor-startup task. The helper checks known executables and user MCP entries in bounded regular settings files. It never launches an assistant or a configured executable. Only exact matches to Mauth's own launch command and arguments qualify for a shared stdio check: initialize, confirm the authoring tools and read `mauth://connection/editor` against this app's authenticated loopback API. The editor replies independently of any open document. The renderer receives only status codes and Mauth-generated setup details, never settings contents, account credentials, raw errors or the per-launch bridge token. A failed check affects only setup.

See `docs/agent-bridge.md`, `docs/agent-docs.md`, and `docs/mauth-actions.md`.

The Settings **Content** return button uses the navigation controller to close Settings, reveal and expand the selected content anchor, scroll it into view, and focus the Content editor at every workspace size. It does not merely change the compact-tab flag. Returning preserves document state and selection; the block settings button or toolbar can reopen Settings.

The diagram catalog and intent classifier live in `packages/shared/src/diagramTools.ts`. Both frontend inspection/snapshot planning and the bundled MCP connector use that source. The read-only `mauth_diagram_tools` tool and `mauth://authoring/diagram-tools/v1` resource expose native ids, engine names, use cases and examples without a live API. Snapshots and dry-run snapshots add current/recommended tool metadata and advisory mismatch warnings without affecting mutation hashes or authored data. The manual diagram panel subtitle remains visible when collapsed, and Settings repeats the actual tool; all type selectors use the same catalog. Renderer implementations remain separate.

Diagram choice must assess explicit purpose, mathematical relationships (native constraints or fixed-coordinate geometry), exact positioning/source fidelity, teacher controls, label dragging and solution annotations through `mauth_diagram_tools.requirements`. Review capability failures, alternatives and uncertainty; unsupported/unknown requirements must remain unresolved. Penrose geometry and network tools support draggable labels, including Advanced Substance constructions. Geometry retains automatic constraint layout; network node names and edge weights move independently of the node/link layout. Saved label offsets are applied after solving and do not move geometry. Advanced constructions still use the Advanced editor and paired solution diagrams; native set-diagram labels remain static. After an edit, `mauth_diagrams_inspect` reports native schema/semantic checks, requested capability support and available current-preview label/readiness measurements. Missing renders are reported explicitly; current-preview measurements and schema validity do not certify a general mathematical proof or both printed copies. Validate the geometry independently and inspect fresh Student and Solutions renders.

## Manual Solutions

Solutions are a structured layer over the same question and module hierarchy.

`useEditorManualSolutionController` is the app-level composition boundary for solution-surface copies, scoped solution validation and repairs, and answer/solution-slot creation. It delegates to the existing focused controllers, factories, validators, Mauth dialogs, and structured Mauth actions; it does not own a second solution state or mutation path.

The product rule is:

```text
AI may draft -> teacher can edit -> structured solution layer -> preview and print consume it
```

Student/Solutions mode controls authoring context. Solution-only modules and solution copies of student surfaces support worked text, independently changed diagrams, and ticks. Choices and completion tables use first-class shared answers: `solutionAnswerIndex` lives on the shared choices block, while sparse body-row `solutionEntries` live on the shared table. Their `markTicks` stay on the same surface, editor controls expose the answer only in Solutions mode, and preview/print ignore it in Student mode. Legacy solution-only choice copies and adjacent paired tables remain compatible. Solution blue belongs only on the answer or annotation, not on the whole shared surface.

In Solutions mode, marked question, part, and subpart headers consume the shared solution-validation result. Leaf scopes expose the existing deterministic quick fix, parent scopes summarize descendant issues, and completed scopes show a compact ready state. These controls do not own solution state or mutate modules directly; they call the same validation-fix controller and structured Mauth actions as the global validation panel. A newly created but blank worked-solution text block remains incomplete, shared or paired solution tables with unanswered student-entry cells remain flagged, and **Solution ready** also requires printed solution ticks to match the item marks.

The validator treats supported structured `solutionOnly` elements inside a shared diagram as both response and solution content. Diagram `markTicks` on that shared block count toward the marked scope and render beside the diagram without applying whole-surface solution colour. For paired solution diagrams, `solutionDiagramCompleteness.ts` compares deterministic answer-bearing content after removing size, colour, grid, view-range, chart-range, camera, and other presentation-only state. An untouched copied diagram therefore remains incomplete until mathematical answer content changes.

For shared `graph2d` surfaces, adding a graph feature in Solutions mode creates an editable `solutionOnly` annotation by default. Functions added in Solutions mode use the same structured layer, so an answer curve remains editable on the shared graph, hides from Student editor/preview, and renders in solution blue without recolouring shared curves. Student mode also suppresses features that reference a hidden solution function while preserving function indexes. Function and feature inspectors can deliberately return individual elements to the shared layer, and focused `diagram.settings.update` targets preserve sibling graph content. Use a paired solution diagram only when the entire graph should differ independently.

Shared `geometry2d` surfaces support the same element-level solution model for points, segments, arcs, angles, and construction markers. New primitives added in Solutions mode default to `solutionOnly`, Student mode filters them from the editor and preview, Solutions preview colours only those primitives blue, and the primitive inspector can deliberately return them to the shared layer. This state is part of the shared schema and `diagram.settings.update` contract rather than a React-only overlay.

The `geometry2d` renderer uses the primitive `labelX` and `labelY` fields as the single persisted position for point, segment, arc, and angle labels. When the preview has an authoring callback, its MathJax HTML labels expose independent pointer drags and commit only the label coordinates against the full unfiltered document. Shared function and feature labels use the same focused presentation path, so hidden answer curves, annotations, and authored colours survive Student-mode label moves. Geometry boards reserve a 32 px inset before equal-scale fitting so labels near the bounds clear the clipping boundary. Print and other read-only render surfaces keep the same labels fixed.

Shared `vector2d` surfaces use that same structured model for vectors, segment labels, and angle markers. New elements added in Solutions mode default to `solutionOnly`; Student mode removes them from the editor and preview, including labels and markers whose referenced vector is hidden; Solutions preview colours only the solution elements blue. Element updates use the shared `diagram.settings.update` contract and preserve sibling vector metadata. Vector names and segment/angle annotation labels use focused id-based label moves against the full document, including Student mode with hidden answer vectors. Missing legacy ids are derived before filtering. Axis letters i/j use the persisted axis-label coordinate fields and an independent presentation callback; numeric scale labels stay fixed. Function, geometry and vector HTML labels share one pointer adapter that accounts for preview scaling and avoids reapplying the axis pixel offset on every drag. Label edits preserve raw metadata and authored colours in both modes.

Shared `graph3d` surfaces use structured `solutionOnly` state for points, segments, dimensions, faces, and solids. The 3D element editor directly authors points, segments, and dimensions; existing faces and solids expose the same layer override. Student mode retains hidden solution points as non-rendered range inputs so the camera frame remains stable, while dependent geometry is removed. Solutions preview colours only answer elements blue. Element updates use `diagram.settings.update` and preserve sibling data, range settings, and camera metadata.

For polygonal 3D solids, `data.hiddenEdges: "auto"` renders each face boundary once and classifies authored segments against all visible convex polygon faces using the current parallel camera. Visible edges are solid and occluded edges dashed, including during a pointer drag and in print. Include the complete face model. Face fills retain their stored opacity, while their duplicate border strokes are suppressed in this mode. Dimensions remain independent: dashed height/radius guides stay dashed. The optional mode defaults to `"manual"` for compatibility with stored segment styles. The shared Settings selector and `diagram.settings.update` use the same persisted field.

Optional `GraphConfig.title` and `GraphConfig.caption` are renderer-independent figure text. `PreviewDiagram` wraps only nonblank values around the native drawing in one figure, including the pagination measurement path; drawing bounds, dimensions and camera remain renderer-owned. Text wraps within the drawing width, uses the document formatting renderer and stays attached in preview and print. Content edits and focused `module.settings.update` diagram settings preserve the underlying data. Blank fields retain the previous DOM/layout. Legacy statistical `data.title` remains native until edited, when only that title migrates to the shared field. Shared title takes precedence over legacy chart title. Investigation page figures keep their existing title/caption ownership.

Shared Plotly `statsChart` surfaces use `data.series` for editable supplemental lines, points, line-and-point traces, and bars. New series added in Solutions mode default to `solutionOnly`; Student mode removes them from the editor and chart, while Solutions preview colours only those series blue. Element-level `diagram.settings.update` targets one series by id or index and preserves sibling series plus base chart data, ranges, and options. A paired solution diagram remains the right path when the entire chart should differ independently.

Statistics charts persist `data.xLabelOrientation` and `data.yLabelOrientation` independently of wording and mathematical rendering. Settings exposes each direction for all chart types, with the unused box-plot y control disabled. Legacy defaults remain horizontal x and vertical y. The Plotly adapter retains native titles for default prose labels; MathText overlays handle mathematical labels, horizontal y headings and vertical x labels. Rotated x labels reserve their measured natural text width in the bottom margin, including after font/MathJax sizing changes. Focused settings actions and schema validation share the same two-value contract and preserve observations and hidden solutions.

All column traces (histogram, binomial and supplemental bars) use axis clipping. Charts containing columns retain the exact Plotly clip boundary rather than the curve-stroke allowance below. This keeps columns on the visible baseline when a teacher deliberately truncates an axis, preserving the absolute values and authored scale in preview, resizing and both printed copies.

Normal and arbitrary-density `statsChart` surfaces also use `data.regions` for deterministic areas under the base curve. Region modes cover an interval, either one-sided tail, or both outside tails. The Plotly adapter interpolates the curve at exact authored bounds, puts fill traces behind the shared curve, and suppresses boundary strokes. Regions participate in the same Student/Solutions filtering and solution-blue recolouring as supplemental series. Focused `diagram.settings.update` region operations support update, upsert, and delete without replacing the chart. New normal charts use a slightly wider default domain of approximately `mean ± 3.2 standard deviations`; explicit source ranges remain authoritative. Axis numbers and short outward tick marks are renderer-owned and remain aligned to the same tick positions. Plot layout margins, outside tick placement, and a small expanded SVG clip allowance protect ticks, numbers, and curve strokes during preview and print scaling.

Shared uploaded `image` surfaces use `data.annotations` for editable labels, ellipses, and arrows. Annotation geometry is stored as percentages of the configured image box so overlays remain aligned through resizing. New annotations added in Solutions mode default to `solutionOnly`; Student mode removes them from the editor and preview, while Solutions preview colours only those annotations blue and leaves the bitmap and shared annotations unchanged. Element-level `diagram.settings.update` targets one annotation by id or index and preserves the embedded source plus sibling annotations. A paired solution image remains the right path when the whole bitmap should differ independently.

Structured Penrose geometry and network surfaces use `solutionOnly` on points/nodes and segment/link relationships. Student mode removes answer elements and relationships that depend on hidden points; Solutions preview preserves shared styling and colours only the answer geometry and labels blue. Structured two-set and three-set Venn diagrams use `solutionOnly` on fixed region records so answer labels/values and shading can be hidden without changing the region layout. Element-level `diagram.settings.update` targets one object, relationship, or region while preserving siblings and the rest of the renderer config.

Native two-set and three-set Venn totals share curved circle tabs; a three-set diagram uses left, right, and bottom tabs. Only the universe total retains the rectangular corner box. The lower set label sits clear of its tab, and Student completion copies retain blank arcs when totals are solution-only. This geometry belongs to the renderer, so normal UI and MCP documents receive the same result without saved SVG or special per-document flags.

Three-set region values use anchors near the area centres of the fixed circle layout. Single-set values leave room for the total tabs; shared givens and solution answers use identical anchors. The outside value keeps its conventional lower-right position. These defaults do not alter set membership, counts or shading. Both native Venn layouts place set names outside the circles with text-sized clearance that follows paper-size text scaling. The outer rectangle identifies the universe without a separate U label. Its stored name/label remain read-compatible for Substance, while Content exposes only the optional overall-total box.

Custom Penrose `options.substanceSource` and structured element editing are intentionally separate authoring modes. The manual element editor does not write into custom Substance. Use structured data for focused editable solution points, links, or Venn answers; use one paired solution diagram for custom constraints, unsupported construction predicates, or a substantially different completed diagram.

Student table panels expose **Complete in solutions** as an in-place authoring action. For a shared root or column-nested table it switches to Solutions mode and selects the same block without creating another module. Blank body cells write to the sparse `solutionEntries` matrix; given cells are read-only in that mode. Student preview ignores the matrix, Solutions preview substitutes its values and colours only those cells blue, and `module.settings.update` can set or clear one entry by zero-based body row and column. Legacy adjacent student/solution table slots retain their existing entry-mask rendering and reopening behavior.

Student diagram panels use the same **Complete in solutions** action and idempotent solution-surface plan. Root and column-nested diagrams create one editable solution-only copy and later reopen it. Columns editors apply replacement-slot visibility to nested children, so only the active student or solution layer renders. Existing diagram editors remain the authoring surface for coordinate graphs, statistics charts, vectors, 3D graphs, Penrose geometry, networks, Venn diagrams, and images; agents and human controls do not need a second diagram mutation contract.

Marks can come from hidden `[[marks:n]]` text ticks and structured choice/table/diagram `markTicks`. The shared solution validator recursively follows columns and parent visibility, totals only marks that print on the solutions layer, including shared diagrams with structured answer elements, shared choices with a valid selected answer, and shared tables with at least one valid solution entry, and compares that total with the marked question, part, or subpart. It reports incomplete shared and paired tables specifically when a blank student response cell still lacks an answer. Its quick-fix path can insert or resize answer/solution blocks inside nested columns by updating the owning columns module through a structured Mauth action. See `docs/mauthdown.md` and `configs/ai-brains/solutions.json`.

## Rendering Boundaries

Rendering systems remain separate by design:

- MathJax SVG: mathematical text.
- JSXGraph: `graph2d`, `vector2d`, and `graph3d` coordinate systems.
- Penrose: geometric constructions, networks, and Venn/set diagrams.
- Plotly: statistics charts.
- Formatting engine: backend structured/HTML render output.

`cartesianGrid.ts` supplies the shared finite grid segments for function, vector and coordinate-geometry diagrams. The renderer closes all four edges at the exact authored bounds, replaces coincident grid lines rather than doubling them, and draws a solid perimeter in the visible grid style. It never changes view bounds, curve domains or saved state; hidden grids have no perimeter. Polar and Plotly grids keep their own conventions.

JSXGraph is pinned to 1.12.2 with a pnpm patch that backports the upstream print-media listener cleanup to the ESM renderer used by Mauth. The same bound callback and media-query objects are retained for removal when a board is freed. Keep the repeated-copy/print regression passing; evaluate broader upgrades against camera rotation, hidden edges and print baselines. A pending idle camera save is cancelled when a 3D pointer gesture begins, so it cannot remount the view during that gesture.

A terminal question-level End of Test text marker renders as a page-level footer, outside question groups and their positioned editor selection frames. Its block remains the optional authoring source, so legacy documents require no migration. Measurement reserves its existing height, and pagination keeps the footer with the final content block while preserving explicit breaks and reporting oversized content. Preview and print share this path.

Ordinary JSXGraph labels share the document's Inter font stack through escaped HTML; mathematical runs and axis numbers retain MathJax. Function/geometry and vector frames reserve at least 24 paper-size pixels independently of axis visibility, retaining larger existing reserves. These are presentation changes and do not rewrite authored coordinates or label offsets.

Do not move Plotly or Penrose behavior into JSXGraph or React-only overlays. Solution graph annotations should be stored as editable diagram features, not one-off SVG markup.

Browser preview uses generated A4 page boxes. Print uses the browser print dialog and physical `@page` rules whose margins are derived from the active document's stored page padding. The print content box must match the preview content box in both width and height so line wrapping cannot create print-only pages. Preview and print consume the same page segmentation rather than maintaining separate layouts.

Standard tests may carry one optional `frontMatter.formulaSheet` object. `FrontMatterPreviewPages` renders its enabled title/body as one unnumbered two-column A4 page after the opening title page, and `frontMatterPageCount` includes it when calculating physical question-page numbers and preview reports. The page is shared by Student and Solutions modes and uses the same `A4PreviewPageFrame`, MathJax text path, and print stage as the rest of the document; it is not question content and does not affect marks or numbering. Document navigation exposes it through the stable `formula-sheet` anchor as a fixed **F** item after the opening **T**. The rail's conditional **F+** action enables the existing front-matter object and selects its dedicated editor surface; removing it disables the object through normal document history rather than deleting or reordering question flow.

`PaginatedTestPreview` emits a measured pagination report after DOM measurement. `usePreviewReadinessController` keeps separate Student and Solutions reports for the current document fingerprint, projects the active copy into System Status, and supplies measured `rendered-page-overflow` warnings to the current agent snapshot. Document edits reset this evidence until the new preview is measured. Action-result snapshots deliberately omit the previous rendered document's warnings, and solution validation remains a separate mathematical/answer-layer contract.

## Backend And Package Boundaries

- `apps/api/app/services`: SymPy, formatting, graph, Penrose, parser, solver, and storage services.
- `apps/api/app/api`: FastAPI route adapters.
- `packages/question-engine`: question generation and question-type plugins.
- `packages/marking-engine`: marking rules and equivalence.
- `packages/formatting-engine`: formatting decisions and backend rendering.
- `packages/diagram-penrose`: Penrose presets and rendering.
- `packages/diagram-plotly`: Plotly chart adapter.
- `packages/shared`: TypeScript contracts shared with the web app.
- `configs`: question, marking, formatting, and AI-brain rule data.
- `desktop`: Electron lifecycle, secure window, sidecar ownership, and runtime-manifest integration.
- `scripts/build-macos-sidecar.mjs`: PyInstaller FastAPI sidecar build.
- `scripts/build-penrose-runtime.mjs`: self-contained Penrose/Node runtime build.

Question generation must not own marking or formatting decisions.

## Verification Layers

Use the narrowest relevant check while iterating, then broaden for shared contracts.

```text
pure helper tests
  -> action and controller tests
  -> API/package tests
  -> TypeScript, lint, and build
  -> runtime smoke test
  -> browser visual verification when rendering changed
```

The complete repository gate is:

```bash
pnpm check
```

The durable transition-document contract is checked with `pnpm check:handoff`. It verifies that the required handoff documents, checkpoint sections, entry-point references, package scripts, local Markdown links, and recorded test baselines remain internally consistent. `pnpm check:handoff:live` adds a working-tree comparison for the documented branch, baseline commit, dirty-file counts, and key source line counts. Neither command validates volatile runtime facts; refresh those with `pnpm dev:status`, `/api/system/status`, and `pnpm agent:doctor`.

Runtime smoke scripts are listed in `package.json` and `docs/current-state.md`. Generated screenshots, PDFs, and temporary fixtures belong in ignored `workspace/` or `tmp/` paths unless deliberately promoted into source.

## Change Rules

When adding or changing a durable behavior:

1. update the shared schema or structured action contract if state changes;
2. normalize old or malformed data at the boundary;
3. add focused tests;
4. update the relevant human documentation and AI brain config;
5. run the appropriate gate;
6. verify the live preview for visual behavior;
7. update `docs/current-state.md` when the change affects handoff, runtime, storage, lifecycle, or product direction.
