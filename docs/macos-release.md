# macOS Release Process

This is the distribution contract for sharing Mauth Studio outside the development Mac. Normal local development remains ad-hoc signed; external releases must be Developer ID signed, Hardened Runtime enabled, notarized by Apple, and verified after packaging.

## Current Support

- macOS on Apple Silicon (`arm64`).
- Standalone Electron app with a PyInstaller onedir FastAPI sidecar plus packaged Penrose and self-contained MCP connector runtimes.
- Native `.mauth` document identity with a dedicated PDF-style Mauth document icon plus a sandboxed Spacebar Quick Look extension.
- No Python, Node.js, repo checkout, or Terminal window is required for ordinary use.
- Codex, Claude Code, and MCP clients remain supported through the authenticated local bridge.

Intel support is not currently built. Do not label an artifact universal until the Electron app, PyInstaller sidecar, and every native dependency have been built and tested for both architectures.

## One-Time Apple Setup

1. Join or use an Apple Developer Program team.
2. Install a **Developer ID Application** certificate in the login keychain.
3. Install the full Xcode app and accept its first-launch components. Release builds compile the Swift Quick Look preview extension with `xcodebuild`; Command Line Tools alone are not the supported release environment.
4. Store notarization credentials without putting secrets in the repo. For a local keychain profile:

```bash
xcrun notarytool store-credentials "mauth-notary" \
  --apple-id "your-apple-id" \
  --team-id "YOURTEAMID" \
  --password "your-app-specific-password"
```

Then set the profile name for the release command:

```bash
export APPLE_KEYCHAIN_PROFILE=mauth-notary
```

App Store Connect API-key environment variables are also supported by electron-builder. Never commit certificates, `.p8` files, passwords, or exported keychains.

## Build A Release

For a local signed/notarized release bundle, run from the repo root:

```bash
pnpm macos:release
```

The command deliberately fails before building when it cannot find:

- an installed `Developer ID Application` identity; or
- notarization credentials through a keychain profile, Apple ID variables, or App Store Connect API-key variables.

When those prerequisites exist, it builds the web app, dedicated document icon, Swift Quick Look preview extension, PyInstaller onedir FastAPI sidecar, Penrose runtime, and bundled Mauth Agent Connector; signs the nested extension before sealing the containing app with Hardened Runtime; creates arm64 DMG and ZIP artifacts; notarizes and staples the app; then signs, notarizes, staples, and Gatekeeper-validates the final DMG before running distribution verification. After DMG stapling it normalizes `latest-mac.yml` to the signed ZIP used by the updater, removes the inapplicable pre-stapling DMG blockmap, verifies that the ZIP metadata hash and size match the published bytes, checks and starts the nested sidecar executable, and starts the packaged connector with the app-owned runtime as part of app verification.

This command does not publish anything. It is useful for inspecting a release bundle, but the normal public-release path is the guarded ship command below.

## Ship A Release

Prepare a new release in one traceable source change:

1. bump `package.json` to a version that has never been publicly released;
2. add `docs/releases/v<version>.md`;
3. run `pnpm check`;
4. commit and push the change to `main`; and
5. ensure `gh auth status` and the Apple credentials above are valid.

Inspect the release boundary without building or publishing:

```bash
pnpm macos:ship --preflight
```

Then build, notarize, upload, verify, and publish with:

```bash
pnpm macos:ship
```

`macos:ship` fails closed unless the current branch is clean `main`, `HEAD` exactly matches `origin/main`, release notes exist, the version/tag is unused or belongs to a resumable draft targeting the same commit, and Apple/GitHub credentials are available. Its preflight makes a live, read-only `notarytool history` request, so a missing Keychain profile or rejected Apple credential fails before the quality gate and release build. It runs the full quality gate before the release build, creates a draft GitHub prerelease, uploads the DMG, ZIP, `latest-mac.yml`, and ZIP blockmap, requires matching remote names, sizes, and SHA-256 digests, and only then publishes the prerelease. It rechecks the clean, pushed commit and draft target before publication. A failed build or upload leaves no public partial release; an upload failure after draft creation leaves a resumable draft.

## Verification

For the local hardened development bundle:

```bash
pnpm macos:verify
```

For a release bundle:

```bash
node scripts/verify-macos-app.mjs --distribution
```

Before sharing a release, also test the downloaded artifact on a clean Apple Silicon Mac:

1. Download it through a browser so macOS applies quarantine metadata.
2. Open it normally without Control-click or command-line quarantine removal.
3. Confirm Gatekeeper identifies the developer and accepts the app.
4. Create, save, close, reopen, print, and export a disposable document.
5. Open an external documents folder and confirm no unrelated files are copied.
6. Save a `.mauth` document, confirm Finder uses the portrait Mauth document icon, and press Spacebar to verify the title, assessment summary, and marks render without launching Mauth.
7. Choose **Help > Set Up Codex or Claude...**. With disposable assistant settings, confirm an absent entry is **Not configured**, a stale path is **Not ready**, and the correct path reaches **Ready** on **Check again** without a source checkout. Only the verified state should offer **Copy example prompt**.
8. Confirm an unauthenticated request to `/api/agent/current/snapshot` is rejected.
9. Quit and cold-launch the app, confirm the restrained loading state appears promptly, and verify it is replaced by the editor without a blank window or extra document tab.

For local rebuilt-app checkpoints, also verify document listing through the installed connector, not only API health and an initial editor snapshot. macOS can require renewed Documents-folder permission after an ad-hoc code signature changes. A directory read may wait for that native prompt while health stays available; an agent request waiting on it can time out. Have the teacher answer the macOS prompt, preserve the selected folder and recovered drafts, then rerun the doctor and installed connector smoke. Do not reset privacy permissions or replace documents to clear the wait.

Run `MAUTH_PACKAGED_APP="$HOME/Applications/Mauth Studio.app" pnpm smoke:packaged-agent-setup` for isolated setup, recovery and authoring checks. Add `--existing-codex` to verify an existing user registration against the installed bundle with an empty, isolated Mauth profile. The `--missing-launcher` case requires a separate disposable, locally signed installation built without the launcher. Never remove files from the teacher's installation to simulate a fault.

## Agent Authentication

Every desktop launch generates a new random bridge token. The app:

1. passes the token privately to the FastAPI sidecar;
2. injects it into the Electron editor's private `/api/*` requests;
3. writes it beside the dynamic URL in `~/Library/Application Support/Mauth Studio/runtime.json` with mode `0600`; and
4. removes the runtime manifest when the owning app quits.

The bundled connector, `pnpm agent:doctor`, `pnpm agent:mcp`, `pnpm smoke:agent-connector`, and `pnpm smoke:agent-bridge` discover the URL and token automatically. Claude/Codex users do not paste or persist the token. Fixed-port API requests fail closed when `MAUTH_AGENT_TOKEN` is absent.

## Updates And Rollback

Version `0.1.0` predates the updater. The first updater-enabled release after it must still be downloaded and installed manually. Once that build is installed, packaged Mauth Studio checks the public GitHub prerelease channel once shortly after launch and exposes **Mauth Studio > Check for Updates…**. It asks before downloading and again before restart/install. Development builds do not check for updates.

The app does not silently downgrade. Alpha rollback means quitting Mauth, reinstalling a previously signed/notarized DMG, and retaining the teacher's selected documents folder and Application Support state. Back up important work before testing a release.

Every shared build needs a version bump, signed/notarized artifacts, matching updater metadata, release notes, a source commit/tag that identifies what produced it, and clean-machine verification.

Signing and notarization are release operations, not routine development steps:

- use `pnpm macos:dev` during implementation;
- use `pnpm macos:build` and `pnpm macos:install` for deliberate local installed-app checkpoints; and
- use `pnpm macos:release` only to build a versioned signed/notarized artifact set; and
- use `pnpm macos:ship` only to publish a new external release from clean, pushed `main`.

## Publish A GitHub Release

Do not upload a DMG built from an untraceable dirty worktree and do not manually publish a partial updater release. Use `pnpm macos:ship`; its draft-first boundary ensures the DMG, ZIP, ZIP-only metadata, and ZIP blockmap become public together. After publication:

1. keep README and GitHub Pages download links pinned to the same version;
2. download the public DMG through a browser and complete the clean-Mac checks above; and
3. from the previous updater-enabled app, confirm the new alpha is offered, downloads only after approval, and installs only after restart approval.

Release notes must state the supported architecture, alpha status, signing/notarization status, update behavior, and known limitations.
