import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import { parse as parseToml } from "smol-toml";
import { agentConnectorInfo, createAgentSetupCheck, packagedAgentConnectorPath, shellQuote } from "./agent-connector.mjs";

test("packaged connector setup points directly into the signed app bundle", () => {
  const resourceRoot = "/Applications/Mauth Studio.app/Contents/Resources";
  const info = agentConnectorInfo({
    packaged: true,
    resourceRoot,
    repoRoot: "/unused",
    version: "0.1.3",
    available: true,
    platform: "darwin",
  });

  assert.equal(info.connectorPath, path.join(resourceRoot, "agent", "mauth-agent-mcp"));
  assert.equal(info.launchCommand, info.connectorPath);
  assert.deepEqual(info.launchArgs, []);
  assert.equal(info.available, true);
  assert.match(info.codexSetupCommand, /^codex mcp add mauth -- '/);
  assert.match(info.claudeCodeSetupCommand, /^claude mcp add --scope user mauth -- '/);
  assert.deepEqual({ ...parseToml(info.codexConfiguration).mcp_servers.mauth }, { command: info.connectorPath, args: [] });
  assert.deepEqual(JSON.parse(info.claudeDesktopConfiguration), {
    mcpServers: { mauth: { command: info.connectorPath, args: [] } },
  });
  assert.doesNotMatch(JSON.stringify(info), /token|Authorization/i);
});

test("development setup retains the repository-backed connector", () => {
  const info = agentConnectorInfo({
    packaged: false,
    resourceRoot: "/repo",
    repoRoot: "/repo with spaces",
    version: "0.1.3",
    available: true,
  });

  assert.equal(info.connectorPath, null);
  assert.equal(info.launchCommand, "pnpm");
  assert.deepEqual(info.launchArgs, ["--dir", "/repo with spaces", "agent:mcp"]);
  assert.equal(info.codexSetupCommand, "codex mcp add mauth -- 'pnpm' '--dir' '/repo with spaces' 'agent:mcp'");
});

test("shellQuote safely preserves apostrophes", () => {
  assert.equal(shellQuote("David's App"), `'David'\"'\"'s App'`);
});

test("packagedAgentConnectorPath is stable", () => {
  assert.equal(
    packagedAgentConnectorPath("/Applications/Mauth Studio.app/Contents/Resources"),
    "/Applications/Mauth Studio.app/Contents/Resources/agent/mauth-agent-mcp",
  );
  assert.equal(
    packagedAgentConnectorPath("C:\\Program Files\\Mauth Studio\\resources", "win32"),
    path.join("C:\\Program Files\\Mauth Studio\\resources", "agent", "mauth-agent-mcp.cmd"),
  );
});

test("setup is a bounded, coalesced, main-frame-only check with no account environment or raw output", async () => {
  const webContents = { mainFrame: {} };
  const event = { sender: webContents, senderFrame: webContents.mainFrame };
  const getWindow = () => ({ webContents, isDestroyed: () => false });
  const resourceRoot = "/Applications/Mauth Studio.app/Contents/Resources";
  const apiUrl = "http://127.0.0.1:41001";
  const info = agentConnectorInfo({ packaged: true, resourceRoot });
  const calls = [];
  const assistant = { state: "not-found" };
  const assistants = { codex: { state: "ready", other: "private" }, claudeCode: assistant, claudeDesktop: assistant };
  let output = { available: true, assistants, launchCommand: "not trusted", extra: "private" };
  const check = createAgentSetupCheck({
    getWindow,
    info,
    resourceRoot,
    apiUrl,
    userData: "/profile",
    execute: async (...args) => {
      calls.push(args);
      if (output === null) throw new Error("private");
      return { stdout: JSON.stringify(output) };
    },
  });
  assert.throws(() => check({ ...event, senderFrame: {} }), /editor/);
  assert.throws(() => check({ ...event, sender: {} }), /editor/);
  assert.equal(calls.length, 0);
  const [a, b] = await Promise.all([check(event), check(event)]);
  assert.equal(calls.length, 1);
  assert.deepEqual(a, b);
  assert.equal(a.launchCommand, info.launchCommand);
  assert.deepEqual(a.assistants.codex, { state: "ready" });
  assert.doesNotMatch(JSON.stringify(a), /private/);
  const [command, args, options] = calls[0];
  assert.equal(command, process.execPath);
  assert.deepEqual(args, [path.join(resourceRoot, "agent", "mauth-agent-setup.cjs"), resourceRoot, apiUrl]);
  assert.equal(options.env.MAUTH_DESKTOP_USER_DATA, "/profile");
  assert.ok(options.timeout > 0 && options.timeout <= 10000);
  assert.doesNotMatch(Object.keys(options.env).join(" "), /TOKEN|SECRET|API_KEY|NODE_OPTIONS|AUTHORIZATION/i);
  for (output of [{ available: false, assistants }, { available: true, assistants: {} }, { raw: "private" }, null]) {
    const failure = await check(event);
    assert.equal(failure.assistants, null);
    assert.doesNotMatch(JSON.stringify(failure), /private/);
  }
});
