import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

import { agentSetupHelperPath, packagedAgentConnectorFileName } from "./platform-paths.mjs";

export const MAUTH_AGENT_CONNECTOR_INFO_CHANNEL = "mauth:agent-connector-info";
export const MAUTH_AGENT_SETUP_OPEN_CHANNEL = "mauth:open-agent-setup";

export function shellQuote(value) {
  return `'${String(value).replaceAll("'", `'\"'\"'`)}'`;
}

export function packagedAgentConnectorPath(resourceRoot, platform = process.platform) {
  return path.join(resourceRoot, "agent", packagedAgentConnectorFileName(platform));
}

function claudeDesktopConfiguration(command, args = []) {
  return JSON.stringify(
    {
      mcpServers: {
        mauth: {
          command,
          args,
        },
      },
    },
    null,
    2,
  );
}

export function agentConnectorInfo({ packaged, resourceRoot, repoRoot, version, available, platform = process.platform }) {
  const connectorPath = packagedAgentConnectorPath(resourceRoot, platform);
  const launchCommand = packaged ? connectorPath : "pnpm";
  const launchArgs = packaged ? [] : ["--dir", repoRoot, "agent:mcp"];
  const shellLaunch = [launchCommand, ...launchArgs].map(shellQuote).join(" ");

  return {
    available: Boolean(available),
    bundled: packaged,
    version,
    connectorPath: packaged ? connectorPath : null,
    launchCommand,
    launchArgs,
    codexSetupCommand: `codex mcp add mauth -- ${shellLaunch}`,
    codexConfiguration: `[mcp_servers.mauth]\ncommand = ${JSON.stringify(launchCommand)}\nargs = ${JSON.stringify(launchArgs)}`,
    claudeCodeSetupCommand: `claude mcp add --scope user mauth -- ${shellLaunch}`,
    claudeDesktopConfiguration: claudeDesktopConfiguration(launchCommand, launchArgs),
    doctorCommand: `${shellLaunch} --doctor`,
  };
}

const reasons = new Set(["missing", "path", "arguments", "disabled", "invalid", "unreadable", "overrides", "restricted", "check"]);

// Pass only known status codes back to the editor, never client settings or diagnostics.
function readSetupResult(stdout) {
  const { available, assistants } = JSON.parse(stdout);
  if (typeof available !== "boolean") throw new Error("Missing connector status");
  function status(id) {
    const { state, reason, manual } = assistants[id];
    if (state === "not-found" || (state === "ready" && available)) return { state };
    if (state === "not-configured" && available) return manual === true && id === "codex" ? { state, manual: true } : { state };
    if (state === "not-ready" && reasons.has(reason)) return { state, reason };
    throw new Error("Invalid helper status");
  }
  return { available, assistants: { codex: status("codex"), claudeCode: status("claudeCode"), claudeDesktop: status("claudeDesktop") } };
}

// The helper reads settings and starts only Mauth's own launcher. Nothing from
// the renderer or a client config can select the executable or its arguments.
export function createAgentSetupCheck({ getWindow, info, resourceRoot, apiUrl, userData, execute = promisify(execFile) }) {
  let pending;
  async function inspect() {
    const env = { ELECTRON_RUN_AS_NODE: "1", MAUTH_DESKTOP_USER_DATA: userData };
    for (const key of [
      "HOME",
      "USERPROFILE",
      "APPDATA",
      "LOCALAPPDATA",
      "XDG_CONFIG_HOME",
      "PATH",
      "CODEX_HOME",
      "CLAUDE_CONFIG_DIR",
      "SystemRoot",
    ]) {
      if (process.env[key]) env[key] = process.env[key];
    }
    try {
      const { stdout } = await execute(process.execPath, [agentSetupHelperPath(resourceRoot, info.bundled), resourceRoot, apiUrl], {
        env,
        timeout: 10_000,
        killSignal: "SIGKILL",
        maxBuffer: 8192,
        windowsHide: true,
      });
      return { ...info, ...readSetupResult(stdout) };
    } catch {
      // Never forward parser errors (which may quote a private setting), stderr or raw config.
      return { ...info, assistants: null };
    }
  }
  return (event) => {
    const window = getWindow();
    if (!window || window.isDestroyed() || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) {
      throw new Error("Assistant setup requires the Mauth editor.");
    }
    pending ??= inspect().finally(() => {
      pending = null;
    });
    return pending;
  };
}
