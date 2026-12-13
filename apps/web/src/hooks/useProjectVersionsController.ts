import type { ProjectFileDocument, ProjectFileSummary, ProjectFileVersion, ProjectSummary } from "@mauth-studio/shared";

import type { ProjectFilesStatus } from "@/hooks/useProjectFilesController";
import { getDefaultProject, getProjectFileSummary, listProjectFiles, listProjectFileVersions, restoreProjectFileVersion } from "@/lib/api";
import type { ProjectFileTransitionIntent, ProjectFileTransitionOutcome } from "@/lib/projectFileBeforeOpenWorkflow";
import { restoreProjectFileVersionWithSession, type ProjectFileVersionRestoreOutcome } from "@/lib/projectFileVersionRestoreWorkflow";
import { testFileDisplayName, testPathBasename, testPathFromProjectPath } from "@/lib/projectFiles";

interface UseProjectVersionsControllerOptions {
  activeProject: ProjectSummary | null;
  activeProjectFilePath: string | null;
  prepareCurrentProjectFileTransition: (
    project: ProjectSummary,
    intent: ProjectFileTransitionIntent,
  ) => Promise<ProjectFileTransitionOutcome>;
  applyRestoredProjectDocument: (project: ProjectSummary, filePath: string, document: ProjectFileDocument) => void;
  currentRestoreContext: () => {
    tabId: string | null;
    folder: string | undefined;
    filePath: string | null;
    revision: number | null;
    fingerprint: string;
  };
  setProjectFiles: (files: ProjectFileSummary[]) => void;
  setProjectFilesStatus: (status: ProjectFilesStatus) => void;
  setProjectFilesMessage: (message: string) => void;
}

export function useProjectVersionsController({
  activeProject,
  activeProjectFilePath,
  prepareCurrentProjectFileTransition,
  applyRestoredProjectDocument,
  currentRestoreContext,
  setProjectFiles,
  setProjectFilesStatus,
  setProjectFilesMessage,
}: UseProjectVersionsControllerOptions) {
  async function loadProjectFileVersions(filePath: string): Promise<ProjectFileVersion[]> {
    const project = activeProject ?? (await getDefaultProject());
    const response = await listProjectFileVersions(project, filePath);
    return response.versions;
  }

  async function restoreProjectFileFromVersion(
    filePath: string,
    versionId: string,
    revision: number,
  ): Promise<ProjectFileVersionRestoreOutcome> {
    const initial = currentRestoreContext();
    const activeFile = activeProjectFilePath === filePath;
    const stillCurrent = (expectedRevision?: number | null) => {
      const latest = currentRestoreContext();
      return (
        latest.tabId === initial.tabId &&
        latest.folder === initial.folder &&
        latest.filePath === initial.filePath &&
        (!activeFile ||
          (latest.fingerprint === initial.fingerprint && (expectedRevision === undefined || latest.revision === expectedRevision)))
      );
    };
    const project = activeProject ?? (await getDefaultProject());
    if (
      !stillCurrent(initial.revision) ||
      (activeFile && initial.filePath !== filePath) ||
      (activeProject && initial.folder !== (project.documentsPath ?? project.id))
    )
      return "cancelled";
    const fileName = testFileDisplayName(testPathBasename(testPathFromProjectPath(filePath) ?? filePath));
    let prepared: ProjectFileTransitionOutcome = "unchanged";
    return restoreProjectFileVersionWithSession({
      activeFile,
      prepareCurrentDocument: async () => {
        prepared = await prepareCurrentProjectFileTransition(project, {
          kind: "restore-version",
          targetLabel: fileName,
          revision,
        });
        return stillCurrent() ? prepared : "cancelled";
      },
      restoreVersion: async () => {
        setProjectFilesStatus("saving");
        setProjectFilesMessage("Restoring version");
        const loadedRevision = currentRestoreContext().revision;
        try {
          // An explicit conflict decision permits restoring over the newer disk revision, not a later change.
          const resolvedConflict = prepared === "recovery-saved" || prepared === "open-without-saving";
          const baseRevision =
            activeFile && !resolvedConflict && loadedRevision !== null
              ? loadedRevision
              : (await getProjectFileSummary(project, filePath)).revision;
          if (!stillCurrent(loadedRevision)) throw new Error("The document changed. Choose the version again.");
          const restored = await restoreProjectFileVersion(project, filePath, versionId, baseRevision);
          const applyToEditor = activeFile && stillCurrent(loadedRevision);
          if (applyToEditor) applyRestoredProjectDocument(project, filePath, restored);
          setProjectFilesStatus("ready");
          setProjectFilesMessage(
            activeFile && !applyToEditor ? `Restored ${fileName} on disk; editor changes kept` : `Restored ${fileName}`,
          );
          const refreshed = await listProjectFiles(project).catch(() => null);
          if (refreshed && currentRestoreContext().folder === initial.folder) setProjectFiles(refreshed.files);
        } catch (error) {
          setProjectFilesStatus("error");
          setProjectFilesMessage("Could not restore version");
          throw error;
        }
      },
    });
  }

  return {
    loadProjectFileVersions,
    restoreProjectFileFromVersion,
  };
}
