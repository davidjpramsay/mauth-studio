import path from "node:path";

const APP_DIRECTORY_NAME = "Mauth Studio";

export function desktopUserDataDirectory({ platform, homeDirectory, env = {} }) {
  if (env.MAUTH_DESKTOP_USER_DATA) {
    if (!path.isAbsolute(env.MAUTH_DESKTOP_USER_DATA)) throw new Error("MAUTH_DESKTOP_USER_DATA must be an absolute path.");
    return env.MAUTH_DESKTOP_USER_DATA;
  }
  if (platform === "darwin") {
    return path.join(homeDirectory, "Library", "Application Support", APP_DIRECTORY_NAME);
  }
  if (platform === "win32") {
    return path.join(env.APPDATA || path.join(homeDirectory, "AppData", "Roaming"), APP_DIRECTORY_NAME);
  }
  return path.join(env.XDG_CONFIG_HOME || path.join(homeDirectory, ".config"), APP_DIRECTORY_NAME);
}

export function desktopRuntimeManifestPath({ platform, homeDirectory, env = {} }) {
  return path.join(desktopUserDataDirectory({ platform, homeDirectory, env }), "runtime.json");
}

export function developmentPythonExecutable(repoRoot, platform) {
  return platform === "win32"
    ? path.join(repoRoot, "apps", "api", ".venv", "Scripts", "python.exe")
    : path.join(repoRoot, "apps", "api", ".venv", "bin", "python");
}

export function packagedSidecarExecutable(resourceRoot, platform) {
  return path.join(resourceRoot, "sidecars", "mauth-api", platform === "win32" ? "mauth-api.exe" : "mauth-api");
}

export function packagedAgentConnectorFileName(platform) {
  return platform === "win32" ? "mauth-agent-mcp.cmd" : "mauth-agent-mcp";
}

// Only user-scoped assistant settings. Never look in a project, login store or keychain.
export function assistantLocations({ platform, homeDirectory, env }) {
  const mac = platform === "darwin";
  const windows = platform === "win32";
  const appData = mac
    ? path.join(homeDirectory, "Library", "Application Support")
    : windows
      ? env.APPDATA || path.join(homeDirectory, "AppData", "Roaming")
      : env.XDG_CONFIG_HOME || path.join(homeDirectory, ".config");
  const appRoots = mac ? ["/Applications", path.join(homeDirectory, "Applications")] : [];
  const appFiles = (suffix) => appRoots.map((root) => path.join(root, suffix));
  const bins = new Set([
    path.join(homeDirectory, ".local", "bin"),
    ...(mac ? ["/opt/homebrew/bin", "/usr/local/bin"] : []),
    ...(env.PATH ?? "").split(path.delimiter).filter((directory) => path.isAbsolute(directory)),
  ]);
  const commands = (name) => Array.from(bins, (directory) => path.join(directory, windows ? name + ".exe" : name));
  const codexHome = env.CODEX_HOME || path.join(homeDirectory, ".codex");
  return {
    codex: {
      config: path.join(codexHome, "config.toml"),
      executables: commands("codex"),
      desktopExecutables: [
        ...appFiles("Codex.app/Contents/Resources/codex"),
        ...appFiles("ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex"),
        ...appFiles("Codex.app/Contents/MacOS/Codex"),
      ],
    },
    claudeCode: {
      config: path.join(env.CLAUDE_CONFIG_DIR || homeDirectory, ".claude.json"),
      executables: commands("claude"),
    },
    claudeDesktop: {
      config: path.join(appData, "Claude", "claude_desktop_config.json"),
      executables: [
        ...appFiles("Claude.app/Contents/MacOS/Claude"),
        ...(windows && env.LOCALAPPDATA ? [path.join(env.LOCALAPPDATA, "AnthropicClaude", "claude.exe")] : []),
      ],
    },
  };
}

export function agentSetupHelperPath(resourceRoot, packaged) {
  return packaged ? path.join(resourceRoot, "agent", "mauth-agent-setup.cjs") : path.join(resourceRoot, "scripts", "mauth-agent-setup.mjs");
}
