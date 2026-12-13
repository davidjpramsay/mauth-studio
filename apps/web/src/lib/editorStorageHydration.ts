import type { AutosavedEditorSnapshot, SavedTest } from "./editorAppPersistence.ts";
import type { PersistedEditorDocumentTabsSession } from "./editorDocumentTabs.ts";
import { autosaveWithSessionOwner } from "./editorDocumentTabPersistence.ts";
import { appendMissingLogoAssets, reconcileLogoAssets, type LogoAsset } from "./logoLibrary.ts";

// The tab set and draft are written independently. A tab captured between
// keystrokes and the next draft write can contain the last recoverable edit.
export function recoverEditorDraft(snapshot: AutosavedEditorSnapshot | null, session: PersistedEditorDocumentTabsSession | null) {
  const draft = autosaveWithSessionOwner(snapshot, session);
  const active = session?.tabs.find((tab) => tab.id === session.activeTabId);
  if (!active) return draft;
  if (draft) {
    const draftTime = Date.parse(draft.capturedAt ?? draft.updatedAt ?? "");
    const owner = session?.tabs.find((tab) => {
      if (draft.activeProjectFilePath) {
        const path = draft.activeProject?.documentsPath;
        return tab.filePath === draft.activeProjectFilePath && (path ? tab.project?.documentsPath === path : tab === active);
      }
      return !tab.filePath && (draft.activeTabId ? tab.id === draft.activeTabId : tab === active);
    });
    // Don't infer freshness from the server's session write time: a retry
    // can finish after a more recent draft. Undated legacy drafts win ties.
    if (!owner || !(Date.parse(owner.updatedAt) > draftTime) || !(Date.parse(active.updatedAt) > draftTime)) return draft;
  }
  return {
    ...active.document,
    activeTabId: active.id,
    activeProject: active.filePath ? (active.project ?? undefined) : undefined,
    activeProjectFilePath: active.filePath ?? undefined,
    activeProjectFileRevision: active.revision ?? undefined,
    documentOpen: true,
    capturedAt: active.updatedAt,
    updatedAt: active.updatedAt,
    logo: draft?.logo?.id === active.document.frontMatter.logoId ? draft?.logo : undefined,
  } satisfies AutosavedEditorSnapshot;
}

export function mergedEditorStorageLogos({
  diskLogos,
  localLogos,
  starterLogos,
  legacySavedTestLogos,
}: {
  diskLogos: LogoAsset[];
  localLogos: LogoAsset[];
  starterLogos: LogoAsset[];
  legacySavedTestLogos: Array<LogoAsset | null | undefined>;
}) {
  const persistedLogos = diskLogos.length ? diskLogos : localLogos;
  return reconcileLogoAssets(
    appendMissingLogoAssets(
      appendMissingLogoAssets(appendMissingLogoAssets(persistedLogos, starterLogos), localLogos),
      legacySavedTestLogos,
    ),
  );
}

export function autosaveSnapshotFromSavedTest(savedTest: SavedTest, filePath: string, revision: number | null): AutosavedEditorSnapshot {
  return {
    frontMatter: savedTest.frontMatter,
    questions: savedTest.questions,
    sectionHeadings: savedTest.sectionHeadings,
    documentFlow: savedTest.documentFlow,
    formattingConfig: savedTest.formattingConfig,
    logo: savedTest.logo,
    activeProjectFilePath: filePath,
    activeProjectFileRevision: revision ?? undefined,
    updatedAt: savedTest.updatedAt,
  };
}

export function autosaveWithoutProjectFile(snapshot: AutosavedEditorSnapshot): AutosavedEditorSnapshot {
  return {
    ...snapshot,
    activeProject: undefined,
    activeProjectFilePath: undefined,
    activeProjectFileRevision: undefined,
  };
}

export function autosaveProjectFileIdentity(snapshot: AutosavedEditorSnapshot) {
  return {
    filePath: snapshot.activeProjectFilePath,
    revision: snapshot.activeProjectFileRevision,
  };
}
