# Connect Codex Or Claude

Mauth Studio works without AI. If you already use Codex, Claude Code or Claude Desktop, you can connect that assistant to the open editor.

## Install Mauth Studio

1. [Download the signed Apple Silicon DMG](https://github.com/davidjpramsay/mauth-studio/releases/download/v0.1.6/Mauth-Studio-0.1.6-arm64.dmg).
2. Open the DMG and move **Mauth Studio** to Applications.
3. Open Mauth Studio normally.

No source checkout, Python, Node.js, pnpm, or permanently open Terminal window is required.

## Connect An Agent Once

Choose **Help > Set Up Codex or Claude...**. The setup window checks this Mac when you open it or select **Check again**. Pick the assistant you use.

| Status         | Next step                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Not found      | Install the assistant if you want to use it, or close setup and continue editing.                                          |
| Not configured | Run the displayed command once in Terminal, or add the supplied entry to your assistant's settings. Restart the assistant. |
| Not ready      | Follow the specific repair shown. For a moved app, correct the existing `mauth` command instead of adding a second entry.  |
| Ready          | Select **Copy example prompt** and paste it into an existing chat. Keep Mauth open.                                        |

**Ready** means the configured local connector answered a read-only check against this editor. It does not confirm a sign-in, a subscription or which tools a particular chat has loaded. The check reads no assessment, sends no model request and never edits assistant settings. The example is optional: it asks the assistant to inspect, not edit, the open assessment. Only paste it into a chat you trust with that content.

The check covers user settings, not project-specific or managed overrides. On a standard Mac these are `~/.codex/config.toml` for Codex, `~/.claude.json` for Claude Code and **Settings > Developer > Edit Config** for Claude Desktop. Keep other entries intact when editing. For Claude Desktop, merge just `mauth` under `mcpServers`.

**Older setup panel?** Update to 0.1.6 or later for connection checks. If **Check for Updates** is disabled in a local development build, save your work, quit Mauth and replace the app with the signed download. Keeping the same location preserves the configured connector path.

## What The Connector Does

The installed configuration points to the connector inside **Mauth Studio.app**. Each time Mauth starts, the connector discovers the app's current local address and temporary authentication token automatically.

- Do not copy the token into a prompt or configuration file.
- Run setup again only if Mauth Studio moves to a different path or the agent configuration is removed.
- Use `activeDocumentId`/`openDocuments` when several Mauth tabs are open.

The normal authoring loop is:

```text
mauth_documents_list / mauth_document_create / mauth_document_open
mauth_snapshot
mauth_diagram_tools when creating or replacing a diagram
mauth_actions_preview
mauth_actions_apply
mauth_validation_run
mauth_diagrams_inspect after diagram edits, in both copies
rendered Student and Solutions/Teacher verification
mauth_document_close when deliberately finished
```

Document close is guarded: the default refuses unsaved changes. Agents must explicitly save or discard a dirty tab, so MCP never leaves an invisible save dialog waiting for input.

Agent actions pass through Mauth's editor history, autosave, validation, and revision checks. Direct edits to teacher files or private Application Support state are recovery-only.

## Troubleshooting

- `APP_NOT_CONNECTED`: open Mauth Studio, wait for the editor, then retry.
- `STALE_SNAPSHOT`: read a new snapshot and rebuild the action batch.
- `SAVE_CONFLICT`: resolve or reload the active file in Mauth before retrying.
- `UNSAVED_CHANGES`: save the tab, or explicitly choose discard only when that is intended.
- `STORAGE_UNAVAILABLE`: reconnect or finish downloading the selected documents folder, then retry.
- A newly added MCP tool is missing after updating Mauth: reconnect the MCP client to refresh its tool list. Existing snapshots still expose the diagram catalog, current tool names and recommendations.
- Mauth moved or was reinstalled elsewhere: repeat **Help > Set Up Codex or Claude...**.

Developers should clone the repository and follow `AGENTS.md` and `docs/current-state.md`. Technical connector details live in `docs/agent-bridge.md`; source diagnostics such as `pnpm agent:doctor` and `pnpm agent:mcp` are not end-user installation steps.
