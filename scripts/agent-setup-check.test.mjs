import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { agentConnectorInfo } from "../desktop/agent-connector.mjs";
import { inspectSetup, verifyEditor } from "./agent-setup-check.mjs";

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "mauth setup's test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const info = agentConnectorInfo({ packaged: true, resourceRoot: root });
  await mkdir(path.dirname(info.launchCommand));
  await writeFile(info.launchCommand, "#!/bin/sh\nexit 1", { mode: 0o755 });
  await writeFile(path.join(root, "agent", "mauth-agent-mcp.mjs"), "");
  const location = (file) => ({ executables: [process.execPath], config: path.join(root, file) });
  const locations = {
    codex: location("config.toml"),
    claudeCode: location(".claude.json"),
    claudeDesktop: location("claude_desktop_config.json"),
  };
  let checks = 0;
  const verify = async () => {
    checks++;
    return true;
  };
  const inspect = (options = {}) => inspectSetup({ locations, info, verify, ...options });
  return { root, info, locations, inspect, checks: () => checks };
}

test("assistant presence, sign-in artefacts, project settings and the launcher alone are not a connection", async (t) => {
  const { root, locations, info, inspect, checks } = await fixture(t);
  locations.codex.executables = [];
  await writeFile(path.join(root, "auth.json"), "{}");
  await writeFile(locations.codex.config, info.codexConfiguration);
  await writeFile(locations.claudeCode.config, JSON.stringify({ projects: { "/test": JSON.parse(info.claudeDesktopConfiguration) } }));
  assert.deepEqual((await inspect()).assistants, {
    codex: { state: "not-found" },
    claudeCode: { state: "not-configured" },
    claudeDesktop: { state: "not-configured" },
  });
  locations.codex.desktopExecutables = [process.execPath];
  await writeFile(locations.codex.config, "# [mcp_servers.mauth]\n[mcp_servers.different]\ncommand = 'somewhere'");
  assert.deepEqual((await inspect()).assistants.codex, { state: "not-configured", manual: true });
  assert.equal(checks(), 0);
});

test("matching Codex and Claude entries share one live check, with no cached success or changes to settings", async (t) => {
  const { locations, info, inspect, checks } = await fixture(t);
  const toml = info.codexConfiguration + "\n# unrelated setting\n[other]\nprivate = 'unrelated'\n";
  await writeFile(locations.codex.config, toml);
  await writeFile(
    locations.claudeCode.config,
    JSON.stringify({ mcpServers: { mauth: { type: "stdio", command: info.launchCommand, env: {} } } }),
  );
  await writeFile(locations.claudeDesktop.config, info.claudeDesktopConfiguration);
  const ready = await inspect();
  assert.equal(checks(), 1);
  for (const status of Object.values(ready.assistants)) assert.deepEqual(status, { state: "ready" });
  for (const verify of [
    async () => false,
    async () => {
      throw new Error("private");
    },
  ]) {
    const failure = await inspect({ verify });
    for (const status of Object.values(failure.assistants)) assert.deepEqual(status, { state: "not-ready", reason: "check" });
  }
  assert.equal(await readFile(locations.codex.config, "utf8"), toml);
  assert.equal(await readFile(locations.claudeDesktop.config, "utf8"), info.claudeDesktopConfiguration);
  await rm(info.launchCommand);
  const missing = await inspect();
  assert.equal(missing.available, false);
  assert.deepEqual(missing.assistants.codex, { state: "not-ready", reason: "missing" });
  assert.equal(checks(), 1);
});

test("a stale path, custom launch, disabled server or restricted workflow is never launched or echoed", async (t) => {
  const { root, locations, info, inspect, checks } = await fixture(t);
  const old = path.join(root, "old launcher");
  await writeFile(old, "#!/bin/sh\nexit 0", { mode: 0o755 });
  const saved = (command) => `mcp_servers.mauth.command = ${JSON.stringify(command)}\n`;
  for (const [toml, reason] of [
    [saved(old), "path"],
    [saved(info.launchCommand) + "mcp_servers.mauth.args = ['private']", "arguments"],
    [info.codexConfiguration + "\nenabled = false", "disabled"],
    [info.codexConfiguration + "\nenabled = 'wrong type'", "invalid"],
    [info.codexConfiguration + "\nenv = { MAUTH_RUNTIME_FILE = 'private' }", "overrides"],
    [info.codexConfiguration + "\nenv_vars = ['private']", "overrides"],
    [info.codexConfiguration + "\ncwd = '/private'", "overrides"],
    [info.codexConfiguration + "\ndisabled_tools = ['mauth_actions_preview']", "restricted"],
    [info.codexConfiguration + "\nenabled_tools = ['mauth_snapshot']", "restricted"],
    ["[mcp_servers.mauth]\nurl = 'https://example.invalid/private'", "invalid"],
    ["[malformed private", "unreadable"],
  ]) {
    await writeFile(locations.codex.config, toml);
    assert.deepEqual((await inspect()).assistants.codex, { state: "not-ready", reason });
  }
  await writeFile(locations.claudeCode.config, JSON.stringify({ mcpServers: { mauth: { command: old } } }));
  await writeFile(locations.claudeDesktop.config, "invalid private");
  const result = await inspect();
  assert.deepEqual(result.assistants.claudeCode, { state: "not-ready", reason: "path" });
  assert.deepEqual(result.assistants.claudeDesktop, { state: "not-ready", reason: "unreadable" });
  assert.doesNotMatch(JSON.stringify(result), /private|old launcher/);
  assert.equal(checks(), 0);
});

test("settings and connector reads fail closed for links and oversized files", async (t) => {
  const { root, locations, info, inspect, checks } = await fixture(t);
  await writeFile(path.join(root, "other"), info.codexConfiguration);
  await symlink(path.join(root, "other"), locations.codex.config);
  await writeFile(locations.claudeCode.config, info.claudeDesktopConfiguration + " ".repeat(2 * 1024 * 1024));
  const result = await inspect();
  assert.equal(result.assistants.codex.reason, "unreadable");
  assert.equal(result.assistants.claudeCode.reason, "unreadable");
  await rm(info.launchCommand);
  await symlink(process.execPath, info.launchCommand);
  await writeFile(locations.claudeDesktop.config, info.claudeDesktopConfiguration);
  assert.equal((await inspect()).assistants.claudeDesktop.reason, "missing");
  assert.equal(checks(), 0);
});

test("the real MCP check uses one authenticated, document-free GET to this editor only", async (t) => {
  const { root: userData } = await fixture(t);
  const requests = [];
  const token = "test-only-local-manifest-value-123456789";
  let status = 200;
  let response = { success: true, editor: "mauth-studio" };
  const server = createServer((req, res) => {
    requests.push({ method: req.method, path: req.url, authenticated: req.headers.authorization === "Bearer " + token });
    res.writeHead(status, status === 302 ? { Location: "/unexpected" } : { "Content-Type": "application/json" });
    res.end(JSON.stringify(response));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const apiUrl = "http://127.0.0.1:" + server.address().port;
  const runtime = { schemaVersion: 2, apiUrl, webUrl: apiUrl, appPid: process.pid, agentToken: token };
  const manifest = path.join(userData, "runtime.json");
  await writeFile(manifest, JSON.stringify(runtime), { mode: 0o600 });
  const info = { launchCommand: process.execPath, launchArgs: [path.join(import.meta.dirname, "mauth-agent-mcp.mjs")] };
  const check = () => verifyEditor(info, { userData, apiUrl });
  assert.equal(await check(), true);
  const { stdout } = await promisify(execFile)(info.launchCommand, [...info.launchArgs, "--doctor"], {
    env: { MAUTH_DESKTOP_USER_DATA: userData },
    timeout: 8000,
  });
  assert.match(stdout, /connected to the Mauth Studio editor/);
  assert.ok(!stdout.includes(token));
  status = 401;
  response = { ...response, httpStatus: 200 };
  assert.equal(await check(), false);
  status = 302;
  assert.equal(await check(), false);
  status = 200;
  response = { success: true };
  assert.equal(await check(), false);
  assert.equal(await verifyEditor(info, { userData, apiUrl: "http://127.0.0.1:9" }), false);
  await rm(manifest);
  assert.equal(await check(), false);
  assert.equal(requests.length, 5);
  for (const request of requests) {
    assert.deepEqual(request, { method: "GET", path: "/api/agent/current/connection", authenticated: true });
  }
});
