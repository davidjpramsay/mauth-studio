import type { ProjectSummary } from "@mauth-studio/shared";

import type { EditorHistoryState } from "@/hooks/useEditorHistoryController";
import type { HeaderSaveStatus } from "@/hooks/useProjectFileStatus";
import type { ProjectSaveConflict } from "@/hooks/useProjectFilesController";
import type { EditorDocumentState, EditorHistorySnapshot } from "@/lib/editorApplicationRuntime";
import { parentTestPath, testPathFromProjectPath } from "./projectFiles.ts";
import { MISSING_PROJECT_REVISION_MESSAGE } from "./projectSaveConflicts.ts";

export interface EditorDocumentTabNavigation {
  activeQuestionId: string;
  activeTocItemId: string;
  activeRailItemId: string;
}

export interface EditorDocumentTab {
  id: string;
  title: string;
  project: ProjectSummary | null;
  filePath: string | null;
  revision: number | null;
  document: EditorDocumentState;
  history: EditorHistoryState<EditorHistorySnapshot>;
  navigation: EditorDocumentTabNavigation;
  lastSaveFingerprint: string | null;
  cleanUnsavedFingerprint: string | null;
  conflict: ProjectSaveConflict | null;
  saveStatus: HeaderSaveStatus;
  statusMessage: string;
  statusTitle: string;
  dirty: boolean;
  updatedAt: string;
}

export type PersistedEditorDocumentTab = Omit<EditorDocumentTab, "history">;

// The live header can be busy opening a different file. That operation does
// not belong to the outgoing tab and cannot survive a session restart.
export function settledDocumentTab<T extends PersistedEditorDocumentTab>(tab: T): T {
  if (tab.saveStatus !== "saving" && tab.saveStatus !== "loading") return tab;
  const status = (saveStatus: HeaderSaveStatus, statusMessage: string) => ({
    ...tab,
    saveStatus,
    statusMessage,
    statusTitle: [tab.filePath, statusMessage].filter(Boolean).join("\n"),
  });
  if (tab.conflict) return status("conflict", tab.conflict.message);
  if (!tab.filePath) return status("draft", "New file not saved");
  if (tab.revision == null) return status("conflict", MISSING_PROJECT_REVISION_MESSAGE);
  if (tab.dirty) return status("dirty", "Unsaved file changes");
  return status("saved", "Saved to file");
}

export interface PersistedEditorDocumentTabsSession {
  activeTabId: string | null;
  tabs: PersistedEditorDocumentTab[];
  updatedAt?: string;
}

export type DocumentTabDropPlacement = "before" | "after";

interface HydratedDocumentTabIdOptions {
  filePath: string | null;
  draftTabId?: string | null;
  projectId?: string | null;
  documentsPath?: string | null;
  createDraftId?: () => string;
}

export interface DocumentTabsPersistencePlan {
  tabs: EditorDocumentTab[];
  activeTabId: string | null;
  restoreActiveTab: boolean;
}

export function savedDocumentTabId(projectId: string | null | undefined, filePath: string) {
  return `file:${projectId ?? "default"}:${filePath}`;
}

export function draftDocumentTabId(createId: () => string = () => crypto.randomUUID()) {
  return `draft:${createId()}`;
}

export function documentTabIdentity(tab: Pick<EditorDocumentTab, "project" | "filePath">) {
  return tab.filePath ? savedDocumentTabId(tab.project?.documentsPath ?? tab.project?.id, tab.filePath) : null;
}

// The filename is usually enough. For duplicates, work up from the parent
// folder to find a distinguishing name, even under two identical subfolders.
export function documentTabFolderHints(tabs: readonly EditorDocumentTab[]) {
  const groups = new Map<string, { id: string; folders: string[] }[]>();
  const hints = new Map<string, string>();
  for (const tab of tabs) {
    if (!tab.filePath) continue;
    const group = groups.get(tab.title) ?? [];
    const root = tab.project?.documentsPath ?? tab.project?.name ?? "";
    const parent = parentTestPath(testPathFromProjectPath(tab.filePath) ?? tab.filePath);
    group.push({ id: tab.id, folders: [root, parent].join("/").split(/[\\/]/).filter(Boolean).reverse() });
    groups.set(tab.title, group);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    for (const entry of group) {
      const folder = entry.folders.find((name, depth) => group.every((other) => other === entry || other.folders[depth] !== name));
      if (folder || entry.folders.length) hints.set(entry.id, folder ?? entry.folders.slice().reverse().join("/"));
    }
  }
  return hints;
}

// A tab keeps its id across Save As, moves and deletes. Its old path is free
// to open again, but the new tab must not take that id away from its owner.
export function availableDocumentTabId(tabs: readonly Pick<EditorDocumentTab, "id">[], preferredId: string, createId?: () => string) {
  return tabs.some((tab) => tab.id === preferredId) ? draftDocumentTabId(createId) : preferredId;
}

export function hydratedDocumentTabId(
  session: PersistedEditorDocumentTabsSession | null,
  { filePath, draftTabId, projectId, documentsPath, createDraftId = () => crypto.randomUUID() }: HydratedDocumentTabIdOptions,
) {
  const activeTab = session?.tabs.find((tab) => tab.id === session.activeTabId);
  if (filePath && !documentsPath && activeTab?.filePath === filePath) return activeTab.id;
  const matchingTab = filePath
    ? session?.tabs.find(
        (tab) =>
          tab.filePath === filePath && (!tab.project?.documentsPath || !documentsPath || tab.project.documentsPath === documentsPath),
      )
    : null;
  if (matchingTab) return matchingTab.id;

  if (!filePath) {
    if (draftTabId) {
      const owner = session?.tabs.find((tab) => tab.id === draftTabId);
      return owner?.filePath ? draftDocumentTabId(createDraftId) : draftTabId;
    }
    if (activeTab?.filePath === null) return activeTab.id;
    return draftDocumentTabId(createDraftId);
  }

  return availableDocumentTabId(session?.tabs ?? [], savedDocumentTabId(documentsPath ?? projectId, filePath), createDraftId);
}

export function nextActiveDocumentTabId(tabs: readonly EditorDocumentTab[], closingTabId: string) {
  const closingIndex = tabs.findIndex((tab) => tab.id === closingTabId);
  if (closingIndex < 0 || tabs.length <= 1) return null;
  return tabs[closingIndex + 1]?.id ?? tabs[closingIndex - 1]?.id ?? null;
}

export function documentTabDropPlacement(rect: Pick<DOMRect, "left" | "width">, clientX: number): DocumentTabDropPlacement {
  if (rect.width <= 0) return "after";
  return clientX < rect.left + rect.width / 2 ? "before" : "after";
}

export function reorderDocumentTabs(
  tabs: EditorDocumentTab[],
  draggedTabId: string,
  targetTabId: string,
  placement: DocumentTabDropPlacement,
) {
  if (draggedTabId === targetTabId) return tabs;
  const draggedIndex = tabs.findIndex((tab) => tab.id === draggedTabId);
  const targetIndex = tabs.findIndex((tab) => tab.id === targetTabId);
  if (draggedIndex < 0 || targetIndex < 0) return tabs;

  const draggedTab = tabs[draggedIndex];
  if (!draggedTab) return tabs;
  const next = tabs.filter((tab) => tab.id !== draggedTabId);
  const remainingTargetIndex = next.findIndex((tab) => tab.id === targetTabId);
  const insertionIndex = remainingTargetIndex + (placement === "after" ? 1 : 0);
  next.splice(insertionIndex, 0, draggedTab);

  return next.every((tab, index) => tab === tabs[index]) ? tabs : next;
}

export function upsertDocumentTab(tabs: readonly EditorDocumentTab[], tab: EditorDocumentTab) {
  const matchingIndex = tabs.findIndex(
    (candidate) => candidate.id === tab.id || (tab.filePath && documentTabIdentity(candidate) === documentTabIdentity(tab)),
  );
  if (matchingIndex < 0) return [...tabs, tab];
  return tabs.map((candidate, index) => (index === matchingIndex ? tab : candidate));
}

export function documentTabsPersistencePlan(
  restoredTabs: EditorDocumentTab[],
  sessionActiveTabId: string | null,
  currentTab?: EditorDocumentTab | null,
): DocumentTabsPersistencePlan {
  // The current draft is authoritative even when its cloud project lookup
  // failed. Recover only the owning folder from the matching saved session.
  const initialCurrentTab = currentTab;
  const persistedOwner =
    initialCurrentTab?.filePath && !initialCurrentTab.project
      ? restoredTabs.find((tab) => tab.id === initialCurrentTab.id && tab.filePath === initialCurrentTab.filePath)
      : null;
  const resolvedCurrentTab = persistedOwner?.project && currentTab ? { ...currentTab, project: persistedOwner.project } : currentTab;
  const recoveredProject = resolvedCurrentTab !== currentTab;
  currentTab = resolvedCurrentTab;
  const idCollision = currentTab
    ? restoredTabs.some(
        (tab) =>
          tab.id === currentTab.id &&
          (tab.filePath !== currentTab.filePath || documentTabIdentity(tab) !== documentTabIdentity(currentTab)),
      )
    : false;
  const safeCurrentTab = idCollision ? null : currentTab;
  const currentIdentity = safeCurrentTab ? documentTabIdentity(safeCurrentTab) : null;
  const tabs = safeCurrentTab
    ? upsertDocumentTab(
        restoredTabs.filter((tab) => tab.id === safeCurrentTab.id || !currentIdentity || documentTabIdentity(tab) !== currentIdentity),
        safeCurrentTab,
      )
    : restoredTabs;
  const requestedActiveId = safeCurrentTab?.id ?? sessionActiveTabId;
  const activeTabId = tabs.some((tab) => tab.id === requestedActiveId) ? requestedActiveId : (tabs[0]?.id ?? null);
  return { tabs, activeTabId, restoreActiveTab: (!safeCurrentTab || recoveredProject) && activeTabId !== null };
}

export function persistedDocumentTabsSession(
  tabs: readonly EditorDocumentTab[],
  activeTabId: string | null,
): PersistedEditorDocumentTabsSession {
  return {
    activeTabId,
    tabs: tabs.map(({ history: _history, ...tab }) => settledDocumentTab(tab)),
  };
}
