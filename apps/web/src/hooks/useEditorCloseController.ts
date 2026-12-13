import type { MutableRefObject } from "react";

import type { MauthDialogActions } from "@/hooks/useMauthDialogController";
import type { DraftAutosaveStatus } from "@/hooks/useProjectFileStatus";
import type { ProjectFilesStatus } from "@/hooks/useProjectFilesController";

interface DiskAutosaveResult {
  updatedAt?: string;
}

interface UseEditorCloseControllerOptions<TAutosave> {
  currentDocumentIdentity?: () => string | null;
  currentEditorDocumentFingerprint: () => string;
  activeProjectFilePathRef: MutableRefObject<string | null>;
  activeProjectFileRevisionRef: MutableRefObject<number | null>;
  lastProjectSaveFingerprintRef: MutableRefObject<string | null>;
  editorDocumentOpenRef: MutableRefObject<boolean>;
  fileOperationBusy: boolean;
  activeProjectFilePath: string | null;
  hasUnsavedProjectChanges: boolean;
  hasUnsavedDraftChanges: boolean;
  currentProjectFileName: string;
  draftAutosaveStatus: DraftAutosaveStatus;
  createClosedSnapshot: () => TAutosave;
  persistLocalDraft: (snapshot: TAutosave) => void;
  saveDiskAutosave: (snapshot: TAutosave) => Promise<DiskAutosaveResult>;
  writeCurrentTestProjectFile: (filePath: string, testName: string) => Promise<void>;
  saveCurrentTestToProjectFile: (folderPath?: string) => Promise<boolean>;
  setEditorDocumentOpenState: (open: boolean) => void;
  clearActiveProjectFileState: () => void;
  setNewTestDialogOpen: (open: boolean) => void;
  setFileManagerOpen: (open: boolean) => void;
  closeContextMenu: () => void;
  setDraftAutosaveStatus: (status: DraftAutosaveStatus) => void;
  setDraftAutosaveMessage: (message: string) => void;
  setProjectFilesStatus: (status: ProjectFilesStatus) => void;
  setProjectFilesMessage: (message: string) => void;
  dialogs: MauthDialogActions;
}

interface EditorClosePlanState {
  editorDocumentOpen: boolean;
  fileOperationBusy: boolean;
  activeProjectFilePath: string | null;
  hasUnsavedProjectChanges: boolean;
  hasUnsavedDraftChanges: boolean;
}

type EditorClosePlan = "ignore" | "close" | "confirm-project-save" | "confirm-draft-save";

export function resolveEditorClosePlan({
  editorDocumentOpen,
  fileOperationBusy,
  activeProjectFilePath,
  hasUnsavedProjectChanges,
  hasUnsavedDraftChanges,
}: EditorClosePlanState): EditorClosePlan {
  if (!editorDocumentOpen || fileOperationBusy) return "ignore";
  if (activeProjectFilePath && hasUnsavedProjectChanges) return "confirm-project-save";
  if (!activeProjectFilePath && hasUnsavedDraftChanges) return "confirm-draft-save";
  return "close";
}

export function useEditorCloseController<TAutosave>({
  currentDocumentIdentity,
  currentEditorDocumentFingerprint,
  activeProjectFilePathRef,
  activeProjectFileRevisionRef,
  lastProjectSaveFingerprintRef,
  editorDocumentOpenRef,
  fileOperationBusy,
  activeProjectFilePath,
  hasUnsavedProjectChanges,
  hasUnsavedDraftChanges,
  currentProjectFileName,
  draftAutosaveStatus,
  createClosedSnapshot,
  persistLocalDraft,
  saveDiskAutosave,
  writeCurrentTestProjectFile,
  saveCurrentTestToProjectFile,
  setEditorDocumentOpenState,
  clearActiveProjectFileState,
  setNewTestDialogOpen,
  setFileManagerOpen,
  closeContextMenu,
  setDraftAutosaveStatus,
  setDraftAutosaveMessage,
  setProjectFilesStatus,
  setProjectFilesMessage,
  dialogs,
}: UseEditorCloseControllerOptions<TAutosave>) {
  function saveCurrentTest() {
    if (!editorDocumentOpenRef.current) return;
    void saveCurrentTestToProjectFile("");
  }

  function startNewTest() {
    setNewTestDialogOpen(true);
  }

  function persistClosedEditorState() {
    const closedSnapshot = createClosedSnapshot();
    persistLocalDraft(closedSnapshot);
    if (draftAutosaveStatus !== "unavailable") {
      void saveDiskAutosave(closedSnapshot)
        .then((autosaveResponse) => {
          const updatedAt = autosaveResponse.updatedAt ? new Date(autosaveResponse.updatedAt).toLocaleTimeString() : "now";
          setDraftAutosaveStatus("saved");
          setDraftAutosaveMessage(`Closed workspace saved at ${updatedAt}`);
        })
        .catch(() => {
          setDraftAutosaveStatus("unavailable");
          setDraftAutosaveMessage("Disk autosave failed. Check your saved files before quitting.");
        });
    }
  }

  function closeEditorDocument() {
    setEditorDocumentOpenState(false);
    clearActiveProjectFileState();
    setNewTestDialogOpen(false);
    setFileManagerOpen(false);
    closeContextMenu();
    persistClosedEditorState();
  }

  async function confirmCurrentDocumentClose() {
    const closePlan = resolveEditorClosePlan({
      editorDocumentOpen: editorDocumentOpenRef.current,
      fileOperationBusy,
      activeProjectFilePath,
      hasUnsavedProjectChanges,
      hasUnsavedDraftChanges,
    });
    if (closePlan === "ignore") return false;
    if (closePlan === "close") return true;

    const documentId = currentDocumentIdentity?.();
    const revision = activeProjectFileRevisionRef.current;
    const fingerprint = currentEditorDocumentFingerprint();
    const sameDocument = () =>
      editorDocumentOpenRef.current && currentDocumentIdentity?.() === documentId && currentEditorDocumentFingerprint() === fingerprint;
    const canConfirm = () =>
      sameDocument() && activeProjectFilePathRef.current === activeProjectFilePath && activeProjectFileRevisionRef.current === revision;

    if (closePlan === "confirm-project-save" && activeProjectFilePath) {
      const closeChoice = await dialogs.choose({
        title: "Save changes?",
        description: `Save changes to "${currentProjectFileName}" before closing?`,
        options: [
          { value: "discard", label: "Don't Save", destructive: true },
          { value: "save", label: "Save and close" },
        ],
      });
      if (closeChoice === null || !canConfirm()) return false;
      if (closeChoice === "discard") return true;
      if (closeChoice === "save") {
        try {
          await writeCurrentTestProjectFile(activeProjectFilePath, currentProjectFileName);
        } catch {
          setProjectFilesStatus("error");
          setProjectFilesMessage("Close cancelled; save failed");
          return false;
        }
      }
    } else if (closePlan === "confirm-draft-save") {
      const closeChoice = await dialogs.choose({
        title: "Save document?",
        description: "This document has not been saved to a file.",
        options: [
          { value: "discard", label: "Close without saving", destructive: true },
          { value: "save", label: "Save and close" },
        ],
      });
      if (closeChoice === null || !canConfirm()) return false;
      if (closeChoice === "discard") return true;
      if (closeChoice === "save") {
        const saved = await saveCurrentTestToProjectFile("");
        if (!saved) {
          setProjectFilesMessage("Close cancelled; save was not completed");
          return false;
        }
      }
    }

    // A completed write acknowledges only the version actually sent to disk.
    if (!sameDocument() || lastProjectSaveFingerprintRef.current !== fingerprint) {
      setProjectFilesMessage("Close cancelled; the document changed while saving");
      return false;
    }
    return true;
  }

  async function closeCurrentDocument() {
    if (!(await confirmCurrentDocumentClose())) return false;
    closeEditorDocument();
    return true;
  }

  return {
    saveCurrentTest,
    startNewTest,
    closeEditorDocument,
    confirmCurrentDocumentClose,
    closeCurrentDocument,
  };
}
