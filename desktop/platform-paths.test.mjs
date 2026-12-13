import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import {
  assistantLocations,
  desktopRuntimeManifestPath,
  desktopUserDataDirectory,
  developmentPythonExecutable,
  packagedAgentConnectorFileName,
  packagedSidecarExecutable,
} from "./platform-paths.mjs";

test("assistant discovery targets user MCP settings and executables, not login data or a ChatGPT install alone", () => {
  const locations = assistantLocations({ platform: "darwin", homeDirectory: "/Users/teacher", env: {} });
  assert.equal(locations.codex.config, "/Users/teacher/.codex/config.toml");
  assert.equal(locations.claudeCode.config, "/Users/teacher/.claude.json");
  assert.equal(locations.claudeDesktop.config, "/Users/teacher/Library/Application Support/Claude/claude_desktop_config.json");
  assert.ok(locations.codex.desktopExecutables.some((file) => file.endsWith("CodexCLI.app/Contents/MacOS/codex")));
  assert.ok(locations.claudeDesktop.executables.includes("/Applications/Claude.app/Contents/MacOS/Claude"));
  assert.doesNotMatch(JSON.stringify(locations), /auth\.json|credentials|Contents\/MacOS\/ChatGPT/);
  const custom = assistantLocations({
    platform: "darwin",
    homeDirectory: "/ignored",
    env: { CODEX_HOME: "/codex", CLAUDE_CONFIG_DIR: "/claude", PATH: "/opt/bin:." },
  });
  assert.equal(custom.codex.config, "/codex/config.toml");
  assert.equal(custom.claudeCode.config, "/claude/.claude.json");
  assert.ok(custom.claudeCode.executables.includes("/opt/bin/claude"));
  assert.ok(custom.claudeCode.executables.every((file) => path.isAbsolute(file)));
});

test("desktop state follows each operating system's conventional application-data folder", () => {
  assert.equal(
    desktopUserDataDirectory({ platform: "darwin", homeDirectory: "/Users/teacher" }),
    path.join("/Users/teacher", "Library", "Application Support", "Mauth Studio"),
  );
  assert.equal(
    desktopUserDataDirectory({
      platform: "win32",
      homeDirectory: "C:\\Users\\teacher",
      env: { APPDATA: "C:\\Users\\teacher\\AppData\\Roaming" },
    }),
    path.join("C:\\Users\\teacher\\AppData\\Roaming", "Mauth Studio"),
  );
  assert.equal(
    desktopUserDataDirectory({
      platform: "linux",
      homeDirectory: "/home/teacher",
      env: { XDG_CONFIG_HOME: "/home/teacher/.local/config" },
    }),
    path.join("/home/teacher/.local/config", "Mauth Studio"),
  );
  assert.equal(
    desktopRuntimeManifestPath({ platform: "linux", homeDirectory: "/home/teacher" }),
    path.join("/home/teacher", ".config", "Mauth Studio", "runtime.json"),
  );
});

test("development and packaged executable names follow the target platform", () => {
  assert.equal(developmentPythonExecutable("/repo", "darwin"), path.join("/repo", "apps", "api", ".venv", "bin", "python"));
  assert.equal(developmentPythonExecutable("C:\\repo", "win32"), path.join("C:\\repo", "apps", "api", ".venv", "Scripts", "python.exe"));
  assert.equal(packagedSidecarExecutable("/resources", "linux"), path.join("/resources", "sidecars", "mauth-api", "mauth-api"));
  assert.equal(packagedSidecarExecutable("C:\\resources", "win32"), path.join("C:\\resources", "sidecars", "mauth-api", "mauth-api.exe"));
  assert.equal(packagedAgentConnectorFileName("darwin"), "mauth-agent-mcp");
  assert.equal(packagedAgentConnectorFileName("win32"), "mauth-agent-mcp.cmd");
});

test("an explicit diagnostic profile isolates recovery and runtime discovery", () => {
  const args = {
    platform: process.platform,
    homeDirectory: "/unused",
    env: { MAUTH_DESKTOP_USER_DATA: path.resolve("/tmp/mauth-profile") },
  };
  assert.equal(desktopUserDataDirectory(args), args.env.MAUTH_DESKTOP_USER_DATA);
  assert.equal(desktopRuntimeManifestPath(args), path.join(args.env.MAUTH_DESKTOP_USER_DATA, "runtime.json"));
  assert.throws(() => desktopUserDataDirectory({ ...args, env: { MAUTH_DESKTOP_USER_DATA: "relative" } }), /absolute/);
});
