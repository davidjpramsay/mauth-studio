import { useEffect, useState } from "react";
import { Check, CircleCheck, Copy, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { MauthDialog } from "@/components/ui/mauth-dialog";
import { cn } from "@/lib/utils";

const assistants = ["codex", "claudeCode", "claudeDesktop"] as const;
const names = { codex: "Codex", claudeCode: "Claude Code", claudeDesktop: "Claude Desktop" };
const labels = { "not-found": "Not found", "not-configured": "Not configured", "not-ready": "Not ready", ready: "Ready" };
const examplePrompt =
  "Use Mauth's mauth_snapshot tool. Which assessment is open and how many marks is it worth? If nothing is open, say so. Don't change or save anything.";

function preferredAssistant(statuses: NonNullable<MauthAgentConnectorInfo["assistants"]>) {
  for (const state of ["ready", "not-ready", "not-configured"]) {
    const match = assistants.find((id) => statuses[id].state === state);
    if (match) return match;
  }
  return "codex";
}

type SetupStepContent = { message: string } & ({ text: string; label: string } | { text?: never; label?: never });

function nextStep(id: MauthAssistant, status: MauthAssistantStatus, info: MauthAgentConnectorInfo): SetupStepContent {
  const name = names[id];
  const desktop = id === "claudeDesktop";
  const command = id === "codex" ? info.codexSetupCommand : info.claudeCodeSetupCommand;
  const settings = id === "codex" ? "Codex's config.toml" : desktop ? "Settings > Developer > Edit Config" : "Claude Code's .claude.json";
  if (status.state === "ready")
    return {
      message: `The connector reached this editor. Keep Mauth open and paste the example into your ${name} chat.`,
      label: "Copy example prompt",
      text: examplePrompt,
    };
  if (status.state === "not-found")
    return {
      message: `Install ${name} on this Mac, then check again. You can keep using Mauth without an assistant.`,
    };
  if (status.state === "not-configured") {
    if (desktop)
      return {
        message: `In Claude Desktop, open ${settings}. Add just the mauth entry under mcpServers, then restart Claude Desktop.`,
        label: "Copy configuration",
        text: info.claudeDesktopConfiguration,
      };
    if (status.manual)
      return {
        message: "Add this section to Codex's config.toml, then restart Codex.",
        label: "Copy configuration",
        text: info.codexConfiguration,
      };
    return {
      message: `Run this command once in Terminal to add Mauth, then restart ${name}.`,
      label: "Copy setup command",
      text: command,
    };
  }
  switch (status.reason) {
    case "missing":
      return {
        message: info.bundled
          ? "The connector is missing or can't run. Reinstall Mauth Studio in Applications."
          : "The development connector is missing. Restore the Mauth development files.",
      };
    case "unreadable":
      return { message: `Mauth couldn't read the settings. Check that you can open ${settings}, then try again.` };
    case "disabled":
      return { message: `The Mauth connector is switched off. Enable mauth in ${settings}.` };
    case "restricted":
      return { message: `Some Mauth authoring tools are disabled in ${settings}. Review the tool permissions for mauth.` };
    case "overrides":
      return { message: `Mauth can't verify custom launch settings. Review the mauth environment and working directory in ${settings}.` };
    case "check":
      return {
        message: `${name} is configured, but the connector didn't reach this editor. Wait for Mauth to finish opening, then check again.`,
      };
    case "path":
    case "arguments":
    case "invalid":
      if (desktop)
        return {
          message: `The saved connector doesn't match this app. Replace only the mauth entry in ${settings}, then restart Claude Desktop.`,
          label: "Copy configuration",
          text: info.claudeDesktopConfiguration,
        };
      if (status.reason === "path" && info.bundled)
        return {
          message: `The saved path points elsewhere. In ${settings}, replace only the command for ${id === "codex" ? "[mcp_servers.mauth]" : "mcpServers.mauth"} with this path.`,
          label: "Copy correct path",
          text: info.launchCommand,
        };
      return {
        message: `The saved entry doesn't match this app. Replace only the mauth entry in ${settings}.`,
        label: "Copy configuration",
        text: id === "codex" ? info.codexConfiguration : info.claudeDesktopConfiguration,
      };
  }
}

function SetupStep({ id, info, status }: { id: MauthAssistant; info: MauthAgentConnectorInfo; status: MauthAssistantStatus }) {
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null);
  const { message, label, text } = nextStep(id, status, info);
  const ready = status.state === "ready";

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <div className="space-y-3">
      <div role="status" className="space-y-1.5">
        <h4 className="sr-only">
          {names[id]}: {labels[status.state]}
        </h4>
        <p className="text-sm leading-6">{message}</p>
      </div>
      {text ? (
        <>
          <div
            className={cn(
              "max-h-44 select-all overflow-y-auto whitespace-pre-wrap rounded-md border bg-card p-3 text-sm leading-5 [overflow-wrap:anywhere]",
              !ready && "font-mono text-xs",
            )}
          >
            {text}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void copy(text)} className="max-w-full">
              {copied === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              {label}
            </Button>
            <span role="status" className="text-sm text-muted-foreground">
              {copied === "failed" ? "Select the text above and copy it manually." : copied === "copied" ? "Copied" : null}
            </span>
          </div>
        </>
      ) : null}
    </div>
  );
}

export function AgentSetupPanel({ onClose }: { onClose: () => void }) {
  const [selected, setSelected] = useState<MauthAssistant | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [info, setInfo] = useState<MauthAgentConnectorInfo | null | undefined>();

  useEffect(() => {
    let current = true;
    async function check() {
      try {
        const result = await window.mauthDesktop?.getAgentConnectorInfo();
        if (current) setInfo(result ?? null);
      } catch {
        if (current) setInfo(null);
      }
    }
    void check();
    return () => {
      current = false;
    };
  }, [attempt]);

  const checking = info === undefined;
  const statuses = info?.assistants;
  const id = selected ?? (statuses ? preferredAssistant(statuses) : "codex");
  return (
    <MauthDialog
      title="Set Up Codex or Claude"
      onClose={onClose}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">Local check only. No message is sent.</span>
          <Button
            variant="outline"
            size="sm"
            disabled={checking}
            onClick={() => {
              setInfo(undefined);
              setAttempt((value) => value + 1);
            }}
          >
            <RefreshCw aria-hidden="true" className={checking ? "motion-safe:animate-spin" : ""} /> Check again
          </Button>
        </div>
      }
    >
      <div className="min-h-[min(20rem,45dvh)] space-y-4">
        <div className="grid grid-cols-3 gap-1 rounded-md bg-muted p-1" role="group" aria-label="Assistant">
          {assistants.map((key) => {
            const state = statuses?.[key].state;
            return (
              <Button
                key={key}
                size="sm"
                variant="ghost"
                aria-label={names[key]}
                aria-describedby={`assistant-state-${key}`}
                aria-pressed={key === id}
                onClick={() => setSelected(key)}
                className={cn(
                  "h-auto min-h-14 flex-col gap-0.5 whitespace-normal px-1 py-1.5",
                  key === id && "bg-card text-card-foreground ring-1 ring-input hover:bg-card",
                )}
              >
                {names[key]}
                <span
                  id={`assistant-state-${key}`}
                  className={cn(
                    "flex items-center gap-1 text-xs font-normal text-muted-foreground",
                    state === "ready" && "text-emerald-700 dark:text-emerald-400",
                  )}
                >
                  {state === "ready" && <CircleCheck className="size-3!" aria-hidden="true" />}
                  {state ? labels[state] : checking ? "Checking..." : "Unavailable"}
                </span>
              </Button>
            );
          })}
        </div>
        {checking ? (
          <p className="text-sm text-muted-foreground" role="status">
            Checking local settings and the editor connection...
          </p>
        ) : info && statuses ? (
          <SetupStep key={id} id={id} info={info} status={statuses[id]} />
        ) : (
          <p className="text-sm" role="status">
            Mauth couldn't check the connector. Check again when the editor has finished opening.
          </p>
        )}
      </div>
    </MauthDialog>
  );
}
