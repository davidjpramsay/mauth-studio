import os from "node:os";
import { agentConnectorInfo } from "../desktop/agent-connector.mjs";
import { assistantLocations } from "../desktop/platform-paths.mjs";
import { inspectSetup } from "./agent-setup-check.mjs";

const [resourceRoot, apiUrl] = process.argv.slice(2);
const packaged = typeof __MAUTH_PACKAGED_SETUP__ !== "undefined" && __MAUTH_PACKAGED_SETUP__;
const info = agentConnectorInfo({ packaged, resourceRoot, repoRoot: resourceRoot });
const locations = assistantLocations({ platform: process.platform, homeDirectory: os.homedir(), env: process.env });

inspectSetup({ locations, info, apiUrl, userData: process.env.MAUTH_DESKTOP_USER_DATA })
  .then((result) => process.stdout.write(JSON.stringify(result)))
  .catch(() => {
    process.exitCode = 1;
  });
