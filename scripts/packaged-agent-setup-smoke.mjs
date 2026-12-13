import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { _electron as electron, expect } from "@playwright/test";
import { agentConnectorInfo } from "../desktop/agent-connector.mjs";
import { assessment } from "../tests/visual/fixtures.mjs";

const bundle = path.resolve(process.env.MAUTH_PACKAGED_APP ?? "release/mac-arm64/Mauth Studio.app");
const executablePath = path.join(bundle, "Contents/MacOS/Mauth Studio");
const info = agentConnectorInfo({ packaged: true, resourceRoot: path.join(bundle, "Contents/Resources") });
const existing = process.argv.includes("--existing-codex");
const missing = process.argv.includes("--missing-launcher");
assert.ok(!existing || !missing, "Use a disposable app copy for the missing launcher test");
assert.equal(existsSync(info.launchCommand), !missing, "Unexpected launcher state. This script never modifies a bundle.");
const output = await mkdtemp(path.join(os.tmpdir(), "mauth-setup-proof-"));
const profile = path.join(output, "Profile");
const home = path.join(output, "Home");
const codexHome = path.join(home, ".codex");
const config = path.join(codexHome, "config.toml");
const bin = path.join(home, ".local/bin");
const marker = path.join(home, "unexpected-execution");
const env = {
  HOME: existing ? os.homedir() : home,
  PATH: existing ? process.env.PATH : bin + ":/usr/bin:/bin",
  MAUTH_DESKTOP_USER_DATA: profile,
  MAUTH_DOCUMENTS_ROOT: path.join(output, "Documents"),
  CODEX_HOME: existing ? process.env.CODEX_HOME || path.join(os.homedir(), ".codex") : codexHome,
  CLAUDE_CONFIG_DIR: home,
};
let app;
let client;
console.log("Isolated proof directory:", output);

async function menu(label) {
  await app.evaluate(({ Menu }, prefix) => {
    const item = Menu.getApplicationMenu()
      .items.flatMap((top) => top.submenu?.items ?? [])
      .find((it) => it.label.startsWith(prefix));
    if (!item?.enabled) throw new Error("Native menu item unavailable: " + prefix);
    item.click();
  }, label);
}

try {
  await mkdir(codexHome, { recursive: true });
  await mkdir(bin, { recursive: true });
  await mkdir(path.join(profile, "storage/autosave"), { recursive: true });
  await mkdir(env.MAUTH_DOCUMENTS_ROOT, { recursive: true });
  if (!existing) {
    // Detectable, but never to be executed. Only this generated profile is written.
    await writeFile(path.join(bin, "codex"), `#!/bin/sh\n/usr/bin/touch "${marker}"\nexit 1`, { mode: 0o755 });
    if (missing) await writeFile(config, info.codexConfiguration);
    const draft = assessment(1);
    draft.frontMatter.assessmentTitle = "Setup test";
    draft.questions[0].text = "An unsaved question for the setup test.";
    await writeFile(path.join(profile, "storage/autosave/current-test.json"), JSON.stringify(draft));
  }
  app = await electron.launch({ executablePath, args: [], env, timeout: 60000 });
  assert.equal(await app.evaluate(({ app }) => app.isPackaged), true);
  assert.equal(await app.evaluate(({ app }) => app.getPath("userData")), profile);
  assert.equal(await app.evaluate(() => process.execPath), executablePath);
  const page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  await page.waitForURL(/^http:\/\/127\.0\.0\.1:/);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.name));
  if (existing) await page.getByRole("button", { name: "Create a new Mauth document" }).waitFor();
  else await page.locator("[data-document-tab-id]").first().waitFor();
  // Capture only the fixture's requested write. Do not touch the real Mac clipboard.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text) => {
          window.copiedBySetup = text;
        },
      },
    });
  });
  const dialog = page.getByRole("dialog", { name: "Set Up Codex or Claude" });
  const button = (name) => dialog.getByRole("button", { name, exact: true });
  const prompt = button("Copy example prompt");
  const check = button("Check again");
  const editorReplies = [];
  page.on("request", (req) => {
    if (req.url().endsWith("/api/agent/current/browser/respond")) editorReplies.push(req.postDataJSON().body);
  });
  async function state(name, image, assistant = "Codex") {
    await expect(button(assistant)).toHaveAccessibleDescription(name, { timeout: 15000 });
    await expect(dialog.getByRole("heading", { name: assistant + ": " + name, exact: true })).toBeAttached();
    await expect(button(assistant)).toHaveAttribute("aria-pressed", "true");
    assert.equal(await prompt.count(), Number(name === "Ready"));
    assert.ok(
      await dialog.evaluate((el) =>
        [el, ...el.querySelectorAll("button, footer, section, :scope > div")].every(
          (node) => node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight,
        ),
      ),
    );
    await dialog.screenshot({ path: path.join(output, image + ".png") });
    console.log("PASS:", assistant, name, image);
  }
  async function copy(label, expected) {
    await button(label).click();
    await expect(dialog.getByText("Copied", { exact: true })).toBeVisible();
    assert.match(await page.evaluate(() => window.copiedBySetup), expected);
  }
  async function close() {
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  await expect(dialog).toHaveCount(0);
  await menu("Set Up Codex or Claude");
  await dialog.waitFor();
  if (missing) {
    await state("Not ready", "missing-launcher");
    await expect(dialog).toContainText("Reinstall Mauth Studio");
    assert.equal(editorReplies.length, 0);
    await close();
  } else {
    if (!existing) {
      await state("Not configured", "unregistered");
      await copy("Copy setup command", /^codex mcp add mauth -- /);
      assert.equal(await page.evaluate(() => window.copiedBySetup), info.codexSetupCommand);
      const old = path.join(home, "Old Mauth.app", "mauth-agent-mcp");
      await mkdir(path.dirname(old), { recursive: true });
      await writeFile(old, `#!/bin/sh\n/usr/bin/touch "${marker}"\nexit 1`, { mode: 0o755 });
      const stale = `[mcp_servers.mauth]\ncommand = ${JSON.stringify(old)}\n`;
      await writeFile(config, stale);
      await check.click();
      await state("Not ready", "stale");
      await copy("Copy correct path", /agent\/mauth-agent-mcp$/);
      assert.equal(await page.evaluate(() => window.copiedBySetup), info.launchCommand);
      assert.equal(await readFile(config, "utf8"), stale);
      assert.equal(editorReplies.length, 0);
      await writeFile(config, info.codexConfiguration);
      await check.click();
    }
    await state("Ready", existing ? "existing-codex" : "connected");
    assert.deepEqual(editorReplies, [{ success: true, editor: "mauth-studio" }]);
    await copy("Copy example prompt", /mauth_snapshot.*Don't change or save anything/);
    assert.equal(editorReplies.length, 1);
    await page.screenshot({ path: path.join(output, "window.png") });
    await close();
    const { stdout } = await promisify(execFile)(info.launchCommand, ["--doctor"], { env, timeout: 8000 });
    assert.match(stdout, /connected to the Mauth Studio editor/);
    if (existing) {
      assert.equal(await page.locator("[data-document-tab-id]").count(), 0);
      console.log("PASS: existing Codex settings, empty editor, local reply, copy action and installed doctor");
    } else {
      await checkAuthoring(page, dialog, state, check, close);
      await checkClaudeFixtures(button, state, check, copy, close);
      assert.equal(await readFile(config, "utf8"), info.codexConfiguration);
    }
  }
  assert.equal(existsSync(marker), false);
  assert.deepEqual(errors, []);
  console.log("PASS: menu closed, no assistant command executed, no page errors");
} finally {
  if (client) await client.close();
  if (app) {
    // Only destroy the isolated test windows; preserve any other Mauth instance.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((window) => window.destroy())).catch(() => {});
    await app.close().catch(() => {});
  }
}

async function checkClaudeFixtures(button, state, check, copy, close) {
  const cli = path.join(bin, "claude");
  const desktop = path.join(home, "Applications/Claude.app/Contents/MacOS/Claude");
  const settings = path.join(home, "Library/Application Support/Claude/claude_desktop_config.json");
  await mkdir(path.dirname(desktop), { recursive: true });
  await mkdir(path.dirname(settings), { recursive: true });
  for (const file of [cli, desktop]) {
    await writeFile(file, `#!/bin/sh\n/usr/bin/touch "${marker}"\nexit 1`, { mode: 0o755 });
  }
  await writeFile(config, "");
  await menu("Set Up Codex or Claude");
  await state("Not configured", "no-registration");
  await button("Claude Code").click();
  await state("Not configured", "claude-code-command", "Claude Code");
  await copy("Copy setup command", /^claude mcp add --scope user mauth -- /);
  await button("Claude Desktop").click();
  await state("Not configured", "claude-desktop-config", "Claude Desktop");
  await copy("Copy configuration", /"mcpServers"/);
  await writeFile(settings, info.claudeDesktopConfiguration);
  await close();
  await menu("Set Up Codex or Claude");
  await state("Ready", "preferred-claude-desktop", "Claude Desktop");
  await writeFile(path.join(home, ".claude.json"), info.claudeDesktopConfiguration);
  await button("Claude Code").click();
  await check.click();
  await state("Ready", "claude-code-connected", "Claude Code");
  await copy("Copy example prompt", /mauth_snapshot/);
  await close();
  assert.equal(await readFile(settings, "utf8"), info.claudeDesktopConfiguration);
  await writeFile(config, info.codexConfiguration);
}

async function checkAuthoring(page, dialog, state, check, close) {
  client = new Client({ name: "setup-smoke", version: "1.0.0" });
  await client.connect(new StdioClientTransport({ command: info.launchCommand, env, stderr: "ignore" }));
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    assert.equal(result.isError, undefined, name + " failed");
    return result.structuredContent;
  };
  const initial = await call("mauth_snapshot");
  assert.equal((await call("mauth_documents_list")).success, true);
  assert.ok(initial.file.dirty);
  assert.match(JSON.stringify(initial.questions), /An unsaved question/);
  await menu("Toggle Light");
  await menu("System Status");
  await page.getByRole("button", { name: /Set Up Codex or Claude/ }).click();
  await state("Ready", "alternate-theme");
  for (const assistant of ["Claude Code", "Claude Desktop"]) {
    await dialog.getByRole("button", { name: assistant, exact: true }).click();
    if (await dialog.getByRole("heading", { name: assistant + ": Not found" }).count())
      await state("Not found", assistant.replace(" ", "-"), assistant);
  }
  await dialog.getByRole("button", { name: "Codex", exact: true }).click();
  // Drop one live reply to prove a matching path and the previous success are not enough.
  await page.route("**/api/agent/current/browser/respond", (route) => route.abort(), { times: 1 });
  await check.click();
  await state("Not ready", "no-editor-reply");
  await expect(dialog).toContainText("didn't reach this editor");
  await check.click();
  await state("Ready", "reconnected");
  // Hold a reply until setup is dismissed. The editor must remain usable, and
  // the eventual result must not reopen the setup dialog over another task.
  let release;
  const hold = new Promise((resolve) => {
    release = resolve;
  });
  const replies = "**/api/agent/current/browser/respond";
  await page.route(
    replies,
    async (route) => {
      await hold;
      await route.continue();
    },
    { times: 1 },
  );
  const pending = page.waitForRequest(replies);
  await check.click();
  await pending;
  await expect(dialog.getByRole("button", { name: "Copy example prompt" })).toHaveCount(0);
  await close();
  await menu("New");
  const other = page.getByRole("dialog", { name: "New document" });
  await other.waitFor();
  const reply = page.waitForResponse(replies);
  release();
  assert.ok((await reply).ok());
  await expect(dialog).toHaveCount(0);
  await expect(other).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(other).toHaveCount(0);
  console.log("PASS: installed doctor and document listing; editor usable while checking");
  const after = await call("mauth_snapshot");
  assert.equal(after.snapshotId, initial.snapshotId);
  assert.equal(after.file.dirty, true);
  assert.deepEqual(after.openDocuments, initial.openDocuments);
  const actions = [{ type: "document.validation.run" }];
  const preview = await call("mauth_actions_preview", { actions });
  assert.equal(preview.result.preview.valid, true);
  const applied = await call("mauth_actions_apply", { actions, baseSnapshotId: after.snapshotId });
  assert.equal(applied.success, true);
  assert.equal((await call("mauth_validation_run")).success, true);
  console.log("PASS: dirty recovery unchanged by checks, preview, apply of validation-only action and validation");

  // All writes below are confined to the generated profile. Never exercise
  // the lifecycle commands with the existing Codex configuration.
  assert.equal(existing, false);
  const pdfCheck = fileURLToPath(new URL("./agent-pdf-export-smoke.mjs", import.meta.url));
  const pdfResult = await promisify(execFile)(
    process.execPath,
    [pdfCheck, "--connector", info.launchCommand, "--output", path.join(output, "pdf")],
    { env, timeout: 120000 },
  );
  assert.match(pdfResult.stdout, /PASS 2 native PDF exports/);
  console.log("PASS: Student and Solutions PDFs, stable retries, checksums and resource reads");

  const create = { title: "Lifecycle check", template: "worksheet", idempotencyKey: "setup-smoke-create" };
  const created = await call("mauth_document_create", create);
  assert.ok(created.documentId && created.documentId !== initial.activeDocumentId);
  assert.equal((await call("mauth_document_create", create)).documentId, created.documentId);
  const refused = await client.callTool({ name: "mauth_document_close", arguments: { documentId: initial.activeDocumentId } });
  assert.equal(refused.isError, true);
  assert.match(JSON.stringify(refused.structuredContent), /UNSAVED_CHANGES/);
  const current = await call("mauth_snapshot");
  assert.equal(current.activeDocumentId, created.documentId);
  assert.equal(current.openDocuments.length, 2);
  assert.equal((await call("mauth_document_close", { documentId: created.documentId })).activeDocumentId, initial.activeDocumentId);
  const restored = await call("mauth_snapshot");
  assert.match(JSON.stringify(restored.questions), /An unsaved question/);
  assert.ok(restored.file.dirty);
  const reopened = await call("mauth_document_open", { path: created.path });
  assert.equal(reopened.revision, created.revision);
  assert.equal((await call("mauth_snapshot")).activeDocumentId, reopened.documentId);
  await call("mauth_document_close", { documentId: reopened.documentId });
  console.log("PASS: create and retry, guarded dirty close without activation, open and clean close");
}
