import type {
  DiagramSpec,
  GeneratedTest,
  MauthAgentRequest,
  MauthSystemStatus,
  PenroseDiagramResponse,
  ProjectFileDocument,
  ProjectFileSaveRequest,
  ProjectFileSummary,
  ProjectFileVersion,
  ProjectSummary,
  Question,
} from "@mauth-studio/shared";
import { createSerialWriteQueue } from "@/lib/recoveryWrites";

const writeAutosave = createSerialWriteQueue();
const writeSession = createSerialWriteQueue();

const PRODUCTION_ORIGIN = typeof globalThis.location?.origin === "string" ? globalThis.location.origin : "";

export const API_BASE =
  import.meta.env.VITE_API_URL ?? (import.meta.env.PROD && PRODUCTION_ORIGIN ? PRODUCTION_ORIGIN : "http://127.0.0.1:8000");

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(message: string, status: number, detail: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

function parseApiErrorBody(rawText: string): unknown {
  const text = rawText.trim();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function readableApiErrorText(rawText: string): string {
  const text = rawText.trim();
  if (!text) return "";
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === "object") {
      const record = parsed as Record<string, unknown>;
      const detail = record.detail;
      if (typeof detail === "string") return readableApiErrorText(detail) || detail;
      if (detail && typeof detail === "object") {
        const detailRecord = detail as Record<string, unknown>;
        const error = detailRecord.error;
        const errorMessage = error && typeof error === "object" ? (error as Record<string, unknown>).message : undefined;
        const message = detailRecord.message ?? errorMessage ?? error;
        if (typeof message === "string") return message;
      }
      const error = record.error;
      const errorMessage = error && typeof error === "object" ? (error as Record<string, unknown>).message : undefined;
      const message = record.message ?? errorMessage ?? error;
      if (typeof message === "string") return message;
    }
  } catch {
    return text;
  }
  return text;
}

async function responseError(response: Response) {
  const rawText = await response.text();
  const message = readableApiErrorText(rawText) || `Request failed: ${response.status}`;
  return new ApiError(message, response.status, parseApiErrorBody(rawText));
}

async function postJson<TResponse>(path: string, body: unknown): Promise<TResponse> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw await responseError(response);
  }

  return response.json() as Promise<TResponse>;
}

async function postJsonWithSignal<TResponse>(path: string, body: unknown, signal?: AbortSignal): Promise<TResponse> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    throw await responseError(response);
  }

  return response.json() as Promise<TResponse>;
}

async function putJson<TResponse>(path: string, body: unknown): Promise<TResponse> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw await responseError(response);
  }

  return response.json() as Promise<TResponse>;
}

async function getJson<TResponse>(path: string): Promise<TResponse> {
  const response = await fetch(`${API_BASE}${path}`, {
    cache: "no-store",
  });

  if (!response.ok) {
    throw await responseError(response);
  }

  return response.json() as Promise<TResponse>;
}

async function getJsonWithSignal<TResponse>(path: string, signal?: AbortSignal): Promise<TResponse> {
  const response = await fetch(`${API_BASE}${path}`, {
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    throw await responseError(response);
  }

  return response.json() as Promise<TResponse>;
}

async function deleteRequest(path: string): Promise<void> {
  const response = await fetch(`${API_BASE}${path}`, { method: "DELETE" });

  if (!response.ok) {
    throw await responseError(response);
  }
}

async function postBinary<TResponse>(path: string, body: Blob, contentType: string): Promise<TResponse> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": contentType },
    body,
  });

  if (!response.ok) {
    throw await responseError(response);
  }

  return response.json() as Promise<TResponse>;
}

function encodeProjectFilePath(path: string) {
  return path
    .split("/")
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join("/");
}

export function generateQuestion(type = "quadratic_factor", seed = 7) {
  return postJson<Question>("/api/questions/generate", { type, seed, formatting: "default", marking: "default" });
}

export function generateTest(seed = 20) {
  return postJson<GeneratedTest>("/api/tests/generate", {
    title: "High School Mathematics",
    questions: [
      { type: "quadratic_factor", count: 3 },
      { type: "differentiate_poly", count: 2 },
    ],
    formatting: "default",
    marking: "default",
    seed,
  });
}

export function getSystemStatus(signal?: AbortSignal) {
  return signal ? getJsonWithSignal<MauthSystemStatus>("/api/system/status", signal) : getJson<MauthSystemStatus>("/api/system/status");
}

// Legacy saved-test endpoints are retained for one-time migration into project files.
// New user-facing file saves should go through /api/storage/projects.
export function listStoredTests<TSavedTest>() {
  return getJson<{ tests: TSavedTest[] }>("/api/storage/tests");
}

export function getStorageAutosave<TAutosave>() {
  return getJson<{ autosave: TAutosave | null }>("/api/storage/tests/autosave");
}

export function saveStorageAutosave<TAutosave>(autosave: TAutosave) {
  return writeAutosave(() => postJson<{ autosave: TAutosave }>("/api/storage/tests/autosave", autosave));
}

export function getEditorSession<TSession>() {
  return getJson<{ session: TSession | null }>("/api/storage/editor-session");
}

export function saveEditorSession<TSession>(session: TSession) {
  return writeSession(() => postJson<{ session: TSession }>("/api/storage/editor-session", session));
}

export function listStoredLogos<TLogo>() {
  return getJson<{ logos: TLogo[] }>("/api/storage/logos");
}

export function saveStoredLogo<TLogo extends { id?: string }>(logo: TLogo) {
  return logo.id ? putJson<TLogo>(`/api/storage/logos/${encodeURIComponent(logo.id)}`, logo) : postJson<TLogo>("/api/storage/logos", logo);
}

export function deleteStoredLogo(logoId: string) {
  return deleteRequest(`/api/storage/logos/${encodeURIComponent(logoId)}`);
}

export function listProjects() {
  return getJson<{ projects: ProjectSummary[] }>("/api/storage/projects");
}

export function getDefaultProject() {
  return getJson<ProjectSummary>("/api/storage/projects/default");
}

export function openDefaultProjectDocumentsFolder(path: string) {
  return postJson<ProjectSummary>("/api/storage/projects/default/documents-folder", { path });
}

export function openExternalProjectDocumentFile(path: string) {
  return postJsonWithSignal<{ project: ProjectSummary; document: ProjectFileDocument }>(
    "/api/storage/projects/default/open-document",
    { path },
    AbortSignal.timeout(10000),
  );
}

type ProjectTarget = string | ProjectSummary;

export function getDocumentSaveTarget(path: string) {
  return postJsonWithSignal<{ project: ProjectSummary; path: string; revision: number | null; contentHash: string | null }>(
    "/api/storage/projects/default/document-save-target",
    { path },
    AbortSignal.timeout(10000),
  );
}

function projectResource(project: ProjectTarget, resource: string) {
  const id = typeof project === "string" ? project : project.id;
  const path = `/api/storage/projects/${encodeURIComponent(id)}${resource ? "/" + resource : ""}`;
  if (typeof project === "string" || !project.documentsPath) return path;
  return `${path}${resource.includes("?") ? "&" : "?"}documentsPath=${encodeURIComponent(project.documentsPath)}`;
}

export function chooseDefaultProjectDocumentsFolder() {
  return postJson<{ cancelled: boolean; path?: string; project?: ProjectSummary }>(
    "/api/storage/projects/default/documents-folder/choose",
    {},
  );
}

export function resetDefaultProjectDocumentsFolder() {
  return postJson<ProjectSummary>("/api/storage/projects/default/documents-folder/reset", {});
}

export function createProject(project: Partial<ProjectSummary> & { name: string }) {
  return postJson<ProjectSummary>("/api/storage/projects", project);
}

export function updateProject(target: ProjectTarget, project: Partial<ProjectSummary>) {
  return putJson<ProjectSummary>(projectResource(target, ""), project);
}

export function deleteProject(projectId: string) {
  return deleteRequest(`/api/storage/projects/${encodeURIComponent(projectId)}`);
}

export function listProjectFiles(project: ProjectTarget) {
  return getJson<{ files: ProjectFileSummary[] }>(projectResource(project, "files"));
}

export async function downloadProjectBackup(project: ProjectTarget) {
  const response = await fetch(`${API_BASE}${projectResource(project, "backup")}`, {
    cache: "no-store",
  });

  if (!response.ok) {
    throw await responseError(response);
  }

  const disposition = response.headers.get("content-disposition") ?? "";
  const fileNameMatch = disposition.match(/filename="?([^"]+)"?/i);
  return {
    blob: await response.blob(),
    fileName: fileNameMatch?.[1] ?? "mauth-project-backup.zip",
  };
}

export interface ProjectBackupImportResult {
  importedFiles: number;
  importedFolders: number;
  importedVersions: number;
  importedLogos: number;
  skippedFiles: number;
}

export function importProjectBackup(project: ProjectTarget, file: File) {
  return postBinary<ProjectBackupImportResult>(projectResource(project, "backup/import"), file, file.type || "application/zip");
}

export function getProjectFileSummary(project: ProjectTarget, filePath: string) {
  return getJson<ProjectFileSummary>(projectResource(project, `file-summary?path=${encodeURIComponent(filePath)}`));
}

export function moveProjectFile(project: ProjectTarget, path: string, target: string, baseRevision: number) {
  const query = new URLSearchParams({ path, target, baseRevision: String(baseRevision) });
  return postJson<{ files: ProjectFileSummary[] }>(projectResource(project, `move?${query}`), {});
}

export function getProjectFile(project: ProjectTarget, filePath: string) {
  return getJson<ProjectFileDocument>(projectResource(project, `files/${encodeProjectFilePath(filePath)}`));
}

export function saveProjectFile(project: ProjectTarget, filePath: string, file: ProjectFileSaveRequest) {
  return putJson<ProjectFileDocument>(projectResource(project, `files/${encodeProjectFilePath(filePath)}`), file);
}

export function deleteProjectFile(project: ProjectTarget, filePath: string, baseRevision?: number) {
  const revisionQuery = typeof baseRevision === "number" ? `?baseRevision=${encodeURIComponent(baseRevision)}` : "";
  return deleteRequest(projectResource(project, `files/${encodeProjectFilePath(filePath)}${revisionQuery}`));
}

export function listProjectFileVersions(project: ProjectTarget, filePath: string) {
  return getJson<{ versions: ProjectFileVersion[] }>(projectResource(project, `versions?path=${encodeURIComponent(filePath)}`));
}

export function restoreProjectFileVersion(project: ProjectTarget, filePath: string, versionId: string, baseRevision: number) {
  const query = new URLSearchParams({ path: filePath, baseRevision: String(baseRevision) });
  return postJson<ProjectFileDocument>(projectResource(project, `versions/${encodeURIComponent(versionId)}/restore?${query}`), {});
}

export async function renderPenroseDiagram(spec: DiagramSpec, signal?: AbortSignal) {
  try {
    return await postJsonWithSignal<PenroseDiagramResponse>("/api/diagram/penrose", spec, signal);
  } catch (error) {
    const transient = error instanceof TypeError || (error instanceof ApiError && [502, 503, 504].includes(error.status));
    if (signal?.aborted || !transient) throw error;
    // Retry temporary transport/service failures once, using exactly the same
    // construction. Cancellation also cancels the delay and subsequent request.
    await new Promise<void>((resolve, reject) => {
      const abort = () => {
        clearTimeout(timer);
        reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", abort);
        resolve();
      }, 750);
      signal?.addEventListener("abort", abort, { once: true });
    });
    signal?.throwIfAborted();
    return postJsonWithSignal<PenroseDiagramResponse>("/api/diagram/penrose", spec, signal);
  }
}

export interface MauthAgentEditorRegistrationResponse {
  success: boolean;
  sessionId: string;
  pollUrl: string;
  respondUrl: string;
}

export interface MauthAgentBrowserResponsePayload {
  sessionId: string;
  requestId: string;
  status: number;
  body: Record<string, unknown>;
}

export function registerMauthAgentEditorSession(sessionId: string, label = "Mauth web editor", signal?: AbortSignal) {
  return postJsonWithSignal<MauthAgentEditorRegistrationResponse>("/api/agent/current/browser/register", { sessionId, label }, signal);
}

export async function unregisterMauthAgentEditorSession(sessionId: string) {
  const url = `${API_BASE}/api/agent/current/browser/unregister?sessionId=${encodeURIComponent(sessionId)}`;
  if (typeof navigator !== "undefined" && navigator.sendBeacon?.(url)) return;

  const response = await fetch(url, {
    method: "POST",
    keepalive: true,
  });
  if (!response.ok) throw await responseError(response);
}

export function pollMauthAgentRequests(sessionId: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ sessionId, timeoutSeconds: "25" });
  return getJsonWithSignal<MauthAgentRequest>(`/api/agent/current/browser/requests?${query.toString()}`, signal);
}

export function respondMauthAgentRequest(payload: MauthAgentBrowserResponsePayload, signal?: AbortSignal) {
  return postJsonWithSignal<{ success: boolean }>("/api/agent/current/browser/respond", payload, signal);
}
