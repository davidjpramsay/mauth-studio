import { useState, type ReactNode } from "react";
import type { MauthSystemStatus, ProjectSummary } from "@mauth-studio/shared";
import { Bot, Check, Copy, RefreshCw, Terminal, X } from "lucide-react";

import type { DraftAutosaveStatus, HeaderSaveStatus } from "@/hooks/useProjectFileStatus";
import type { MauthWebBuildInfo, SystemStatusState } from "@/hooks/useSystemStatusController";
import { Button } from "@/components/ui/button";
import {
  systemStatusActiveFileLabel,
  systemStatusLauncherGuidance,
  systemStatusRevisionLabel,
  type LauncherCommand,
} from "@/lib/systemStatusGuidance";
import type { PreviewPaginationReport } from "@/lib/previewPagination";
import { cn } from "@/lib/utils";

const lightPanelOutlineButtonClass = "border-slate-300 bg-white text-slate-900 hover:bg-slate-100 hover:text-slate-950";
const lightPanelGhostButtonClass = "text-slate-700 hover:bg-slate-100 hover:text-slate-950";

export function systemStatusTone(state: SystemStatusState) {
  if (state === "ready") return "bg-emerald-400";
  if (state === "loading") return "bg-amber-300";
  return "bg-red-400";
}

function systemStatusTitle(state: SystemStatusState) {
  if (state === "ready") return "System status";
  if (state === "loading") return "Checking system status";
  if (state === "stale-api") return "API is stale";
  if (state === "unavailable") return "API unavailable";
  return "System status error";
}

function formatStatusDateTime(value?: string | null) {
  if (!value) return "Unknown";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function compactBuildId(value: string) {
  if (!value) return "unknown";
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return formatStatusDateTime(value);
  return value.length > 18 ? value.slice(0, 18) : value;
}

function SystemStatusRow({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-slate-200/70 py-2 last:border-b-0 md:grid-cols-[10rem_minmax(0,1fr)]">
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-sm text-slate-900">{value || "Unknown"}</dd>
    </div>
  );
}

function LauncherCommandRow({ command }: { command: LauncherCommand }) {
  const [copied, setCopied] = useState(false);

  async function copyCommand() {
    try {
      await navigator.clipboard?.writeText(command.command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="grid gap-1 border-b border-slate-200/70 py-2 last:border-b-0 md:grid-cols-[10rem_minmax(0,1fr)]">
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{command.label}</dt>
      <dd className="flex min-w-0 items-center gap-2">
        <code className="min-w-0 flex-1 select-all rounded-md bg-slate-950 px-2 py-1.5 font-mono text-xs leading-5 text-slate-50">
          {command.command}
        </code>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn("shrink-0", lightPanelOutlineButtonClass)}
          title={`Copy ${command.label.toLowerCase()} command`}
          aria-label={`Copy ${command.label.toLowerCase()} command`}
          onClick={() => void copyCommand()}
        >
          {copied ? <Check className="size-4 text-emerald-600" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
        </Button>
      </dd>
    </div>
  );
}

interface SystemStatusPanelProps {
  onOpenAgentSetup?: () => void;
  open: boolean;
  status: MauthSystemStatus | null;
  state: SystemStatusState;
  message: string;
  webBuild: MauthWebBuildInfo;
  activeProject: ProjectSummary | null;
  editorDocumentOpen: boolean;
  currentFileName: string;
  activeProjectPathLabel: string;
  activeProjectFileRevision: number | null;
  headerStorageStatus: HeaderSaveStatus;
  draftAutosaveStatus: DraftAutosaveStatus;
  draftAutosaveMessage: string;
  previewReadinessReport: PreviewPaginationReport | null;
  previewReadinessWarningCount: number;
  onRefresh: () => void;
  onClose: () => void;
}

export function SystemStatusPanel({
  onOpenAgentSetup,
  open,
  status,
  state,
  message,
  webBuild,
  activeProject,
  editorDocumentOpen,
  currentFileName,
  activeProjectPathLabel,
  activeProjectFileRevision,
  headerStorageStatus,
  draftAutosaveStatus,
  draftAutosaveMessage,
  previewReadinessReport,
  previewReadinessWarningCount,
  onRefresh,
  onClose,
}: SystemStatusPanelProps) {
  if (!open) return null;

  const workspace = status?.workspace;
  const bridge = status?.bridge;
  const gitSummary = [status?.git?.branch, status?.git?.commit, status?.git?.dirty ? "dirty" : ""].filter(Boolean).join(" · ");
  const activeFolder = activeProject?.documentsPath ?? workspace?.documentsPath ?? activeProject?.workspacePath ?? "";
  const activeFileLabel = systemStatusActiveFileLabel({ editorDocumentOpen, currentFileName, activeProjectPathLabel });
  const revisionLabel = systemStatusRevisionLabel({ editorDocumentOpen, activeProjectFileRevision });
  const launcherGuidance = systemStatusLauncherGuidance({ state, workspace });
  const packagedRuntime = status?.runtime?.packaged === true;
  const bridgeSummary = bridge
    ? `${bridge.activeSessionCount} active session${bridge.activeSessionCount === 1 ? "" : "s"} · ${bridge.pendingRequestCount} pending${bridge.authenticationRequired ? " · secured" : ""}`
    : "Unknown";

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-end bg-slate-950/35 p-4 pt-20" onMouseDown={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="system-status-title"
        className="max-h-[calc(100vh-6rem)] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-300 bg-white text-slate-950 shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="sticky top-0 z-10 flex flex-wrap items-start justify-between gap-3 border-b bg-white p-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className={cn("size-2.5 rounded-full", systemStatusTone(state))} aria-hidden="true" />
              <h2 id="system-status-title" className="text-base font-semibold">
                {systemStatusTitle(state)}
              </h2>
            </div>
            <p className="mt-1 text-sm text-slate-600">{message}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" variant="outline" size="sm" className={lightPanelOutlineButtonClass} onClick={onRefresh}>
              <RefreshCw className="size-4" aria-hidden="true" />
              Refresh
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={lightPanelGhostButtonClass}
              aria-label="Close system status"
              onClick={onClose}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </header>

        <div className="space-y-5 p-4">
          <section>
            <div className="flex items-center gap-2">
              <Terminal className="size-4 text-slate-500" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-950">{packagedRuntime ? "Standalone app" : launcherGuidance.title}</h3>
            </div>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              {packagedRuntime
                ? "Mauth Studio owns its local mathematics service. Close the app or choose Quit Mauth Studio to stop it; no Terminal windows are required."
                : launcherGuidance.summary}
            </p>
            {!packagedRuntime ? (
              <dl className="mt-2 rounded-lg border border-slate-200 px-3">
                <LauncherCommandRow command={launcherGuidance.primaryCommand} />
                {launcherGuidance.commands.map((command) => (
                  <LauncherCommandRow key={`${command.label}:${command.command}`} command={command} />
                ))}
              </dl>
            ) : null}
            <p className="mt-2 text-xs leading-5 text-slate-500">{launcherGuidance.folderNote}</p>
          </section>

          {onOpenAgentSetup ? (
            <Button variant="outline" className={lightPanelOutlineButtonClass} onClick={onOpenAgentSetup}>
              <Bot aria-hidden="true" /> Set Up Codex or Claude...
            </Button>
          ) : null}

          <section>
            <h3 className="text-sm font-semibold text-slate-950">Process</h3>
            <dl className="mt-2 rounded-lg border border-slate-200 px-3">
              <SystemStatusRow label="Web version" value={`${webBuild.version} · ${compactBuildId(webBuild.buildId)}`} />
              <SystemStatusRow label="Runtime" value={status?.runtime?.kind} />
              <SystemStatusRow label="App version" value={status?.runtime?.appVersion} />
              <SystemStatusRow label="API URL" value={webBuild.apiBase} />
              <SystemStatusRow label="Status route" value={status?.routes?.systemStatus ?? "/api/system/status"} />
              <SystemStatusRow label="API version" value={status?.apiVersion} />
              <SystemStatusRow label="API started" value={formatStatusDateTime(status?.startedAt)} />
              <SystemStatusRow label="API checked" value={formatStatusDateTime(status?.checkedAt)} />
              <SystemStatusRow label="Git" value={gitSummary || "Unknown"} />
              <SystemStatusRow label="API root" value={status?.root} />
              <SystemStatusRow label="API cwd" value={status?.cwd} />
            </dl>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-950">Storage</h3>
            <dl className="mt-2 rounded-lg border border-slate-200 px-3">
              <SystemStatusRow label="Active folder" value={activeFolder} />
              {workspace?.documentsPath && workspace.documentsPath !== activeFolder && (
                <SystemStatusRow label="Files folder" value={workspace.documentsPath} />
              )}
              <SystemStatusRow label="Default folder" value={workspace?.defaultDocumentsPath} />
              {workspace?.documentsPath === activeFolder && <SystemStatusRow label="Metadata folder" value={workspace.metadataPath} />}
              <SystemStatusRow
                label="Folder mode"
                value={
                  workspace?.defaultDocumentsPath && activeFolder
                    ? activeFolder !== workspace.defaultDocumentsPath
                      ? "External documents folder"
                      : "Default Mauth documents folder"
                    : "Unknown"
                }
              />
              <SystemStatusRow label="Project" value={activeProject?.name ?? workspace?.defaultProject?.name} />
              <SystemStatusRow label="Active file" value={activeFileLabel} />
              <SystemStatusRow label="Revision" value={revisionLabel} />
              <SystemStatusRow label="Save state" value={headerStorageStatus} />
              <SystemStatusRow label="Autosave" value={`${draftAutosaveStatus} · ${draftAutosaveMessage}`} />
            </dl>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-950">Agent Bridge</h3>
            <dl className="mt-2 rounded-lg border border-slate-200 px-3">
              <SystemStatusRow label="Bridge" value={bridgeSummary} />
              <SystemStatusRow label="Register route" value={bridge?.routes?.browserRegister} />
              <SystemStatusRow label="Unregister route" value={bridge?.routes?.browserUnregister} />
              <SystemStatusRow
                label="Sessions"
                value={
                  bridge?.sessions?.length ? (
                    <div className="space-y-1">
                      {bridge.sessions.map((session) => (
                        <div key={session.sessionId} className="rounded-md bg-slate-50 p-2">
                          <div className="font-medium">{session.label}</div>
                          <div className="text-xs text-slate-600">{session.sessionId}</div>
                          <div className="text-xs text-slate-600">Last seen {formatStatusDateTime(session.lastSeen)}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    "No browser bridge session registered"
                  )
                }
              />
            </dl>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-950">Current preview</h3>
            <dl className="mt-2 rounded-lg border border-slate-200 px-3">
              <SystemStatusRow
                label="Copy"
                value={previewReadinessReport ? (previewReadinessReport.mode === "solutions" ? "Solutions" : "Student") : "Not measured"}
              />
              <SystemStatusRow
                label="Pages"
                value={
                  previewReadinessReport
                    ? `${previewReadinessReport.totalPageCount} total · ${previewReadinessReport.contentPageCount} content · ${previewReadinessReport.supplementaryPageCount} supplementary`
                    : "Open the preview to measure page flow"
                }
              />
              <SystemStatusRow
                label="Print readiness"
                value={
                  previewReadinessReport
                    ? previewReadinessWarningCount
                      ? `${previewReadinessWarningCount} oversized page warning${previewReadinessWarningCount === 1 ? "" : "s"}`
                      : "No measured page overflow"
                    : "Not measured"
                }
              />
            </dl>
          </section>
        </div>
      </section>
    </div>
  );
}
