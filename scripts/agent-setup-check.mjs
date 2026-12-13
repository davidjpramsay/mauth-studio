import { constants } from "node:fs";
import { access, lstat, open, stat } from "node:fs/promises";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { parse as parseToml } from "smol-toml";

const REQUIRED_TOOLS = ["mauth_snapshot", "mauth_actions_preview", "mauth_actions_apply", "mauth_validation_run"];
const CHECK_URI = "mauth://connection/editor";
const MAX_SETTINGS_BYTES = 2 * 1024 * 1024;

async function isExecutable(filename) {
  try {
    await access(filename, constants.X_OK);
    return (await stat(filename)).isFile();
  } catch {
    return false;
  }
}

function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

async function readEntry(id, filename) {
  if (!path.isAbsolute(filename)) throw new Error("Invalid settings location");
  // No shell, CLI, project scan, login files or keychain. Refuse links and non-regular files.
  const file = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const metadata = await file.stat();
    if (!metadata.isFile() || metadata.size > MAX_SETTINGS_BYTES) throw new Error("Unsupported settings file");
    const bytes = Buffer.alloc(metadata.size + 1);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    if (metadata.size !== bytesRead) throw new Error("Settings changed during read");
    const text = bytes.toString("utf8", 0, bytesRead);
    const config = id === "codex" ? parseToml(text, { maxDepth: 64 }) : JSON.parse(text);
    if (!record(config)) throw new Error("Invalid settings");
    const servers = id === "codex" ? config.mcp_servers : config.mcpServers;
    if (servers === undefined) return undefined;
    if (!record(servers)) throw new Error("Invalid MCP settings");
    return servers.mauth;
  } finally {
    await file.close();
  }
}

function configurationProblem(entry, info) {
  if (!record(entry)) return "invalid";
  if (entry.enabled === false || entry.disabled === true) return "disabled";
  if ((entry.enabled !== undefined && entry.enabled !== true) || (entry.disabled !== undefined && entry.disabled !== false))
    return "invalid";
  if ((entry.type !== undefined && entry.type !== "stdio") || typeof entry.command !== "string" || "url" in entry) return "invalid";
  if (entry.command !== info.launchCommand) return "path";
  const args = entry.args === undefined ? [] : entry.args;
  if (!Array.isArray(args) || args.length !== info.launchArgs.length || args.some((arg, i) => arg !== info.launchArgs[i]))
    return "arguments";
  // Never import custom launch options (especially env or cwd) into a probe. A
  // clean launch would not verify what an assistant with overrides would start.
  if (
    entry.cwd !== undefined ||
    (entry.env !== undefined && (!record(entry.env) || Object.keys(entry.env).length)) ||
    (entry.env_vars !== undefined && (!Array.isArray(entry.env_vars) || entry.env_vars.length))
  )
    return "overrides";
  if (
    (entry.enabled_tools !== undefined &&
      (!Array.isArray(entry.enabled_tools) || REQUIRED_TOOLS.some((tool) => !entry.enabled_tools.includes(tool)))) ||
    (entry.disabled_tools !== undefined &&
      (!Array.isArray(entry.disabled_tools) || REQUIRED_TOOLS.some((tool) => entry.disabled_tools.includes(tool))))
  )
    return "restricted";
  return null;
}

async function inspectAssistant(id, location, info) {
  const found = (await Promise.all(location.executables.map(isExecutable))).some(Boolean);
  if (!found && !(await Promise.all((location.desktopExecutables ?? []).map(isExecutable))).some(Boolean)) return { state: "not-found" };
  let entry;
  try {
    entry = await readEntry(id, location.config);
  } catch (error) {
    if (error.code !== "ENOENT") return { state: "not-ready", reason: "unreadable" };
  }
  if (!info.available) return { state: "not-ready", reason: "missing" };
  if (entry === undefined) return !found ? { state: "not-configured", manual: true } : { state: "not-configured" };
  const reason = configurationProblem(entry, info);
  return reason ? { state: "not-ready", reason } : { state: "matched" };
}

export async function verifyEditor(info, { apiUrl, userData, timeout = 6000 }) {
  const env = { MAUTH_DESKTOP_USER_DATA: userData, MAUTH_CHECK_API_ORIGIN: apiUrl };
  if (info.bundled && process.platform === "darwin") env.PATH = "/usr/bin:/bin";
  const transport = new StdioClientTransport({ command: info.launchCommand, args: info.launchArgs, env, stderr: "ignore" });
  const client = new Client({ name: "mauth-setup-check", version: "1.0.0" });
  const signal = AbortSignal.timeout(timeout);
  try {
    await client.connect(transport, { signal });
    if (client.getServerVersion()?.name !== "mauth-local-agent-bridge") return false;
    const { tools } = await client.listTools(undefined, { signal });
    if (!REQUIRED_TOOLS.every((name) => tools.some((tool) => tool.name === name))) return false;
    const { contents } = await client.readResource({ uri: CHECK_URI }, { signal });
    return contents.length === 1 && contents[0].uri === CHECK_URI && JSON.parse(contents[0].text).success === true;
  } finally {
    await client.close();
  }
}

async function connectorAvailable(info) {
  try {
    if (info.bundled && (!(await lstat(info.launchCommand)).isFile() || !(await isExecutable(info.launchCommand)))) return false;
    const directory = info.bundled ? path.dirname(info.launchCommand) : path.join(info.launchArgs[1], "scripts");
    return (await lstat(path.join(directory, "mauth-agent-mcp.mjs"))).isFile();
  } catch {
    return false;
  }
}

export async function inspectSetup({ locations, info, apiUrl, userData, verify = verifyEditor }) {
  const available = await connectorAvailable(info);
  const assistants = Object.fromEntries(
    await Promise.all(
      Object.entries(locations).map(async ([id, location]) => [id, await inspectAssistant(id, location, { ...info, available })]),
    ),
  );
  // Every matching client has the exact same executable and argv. Probe once per refresh.
  const matched = Object.keys(assistants).filter((id) => assistants[id].state === "matched");
  if (matched.length) {
    const verified = await verify(info, { apiUrl, userData }).catch(() => false);
    for (const id of matched) assistants[id] = verified === true ? { state: "ready" } : { state: "not-ready", reason: "check" };
  }
  return { available, assistants };
}
