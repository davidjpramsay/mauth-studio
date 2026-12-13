import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DocumentOpenErrorDialog, type FailedDocumentOpen } from "@/components/files/DocumentOpenErrorDialog";
import { agentStorageError } from "@/lib/agentStorageError";
import type { FormattingConfig, MauthAgentOpenDocument, ProjectFileSummary, ProjectSummary } from "@mauth-studio/shared";

import { tocSummaryText } from "@/components/navigation/DocumentNavigator";
import { DocumentNavigationWorkspace } from "@/components/navigation/DocumentNavigationWorkspace";
import { NEW_TEST_TEMPLATES } from "@/components/new-document/NewTestDialog";
import { AppHeaderWorkspace } from "@/components/shell/AppHeaderWorkspace";
import { DocumentEditorWorkspaceBindings } from "@/components/shell/DocumentEditorWorkspaceBindings";
import { AppOverlayWorkspace } from "@/components/shell/AppOverlayWorkspace";
import { AgentSetupPanel } from "@/components/system/AgentSetupPanel";
import { EmptyDocumentStart } from "@/components/shell/EmptyDocumentStart";
import { RecoveryStart } from "@/components/shell/RecoveryStart";
import { useDocumentSessionController } from "@/hooks/useDocumentSessionController";
import { useDesktopDocumentOpenController } from "@/hooks/useDesktopDocumentOpenController";
import { useDesktopFileCommands } from "@/hooks/useDesktopFileCommands";
import { desktopDocumentPath } from "@/lib/desktopDocumentPath";
import { useEditorAgentBridgeController } from "@/hooks/useEditorAgentBridgeController";
import { useEditorDocumentStateController } from "@/hooks/useEditorDocumentStateController";
import { useEditorDocumentTabsController } from "@/hooks/useEditorDocumentTabsController";
import { useEditorDocumentActionsController } from "@/hooks/useEditorDocumentActionsController";
import { useEditorProjectFileManagementController } from "@/hooks/useEditorProjectFileManagementController";
import { useEditorManualSolutionController } from "@/hooks/useEditorManualSolutionController";
import { useEditorStorageHydrationController } from "@/hooks/useEditorStorageHydrationController";
import { useEditorWorkspacePresentationController } from "@/hooks/useEditorWorkspacePresentationController";
import { useLogoLibraryController } from "@/hooks/useLogoLibraryController";
import { useNestedEditorDragController, useNestedEditorDragState } from "@/hooks/useNestedEditorDragController";
import { useNewDocumentController } from "@/hooks/useNewDocumentController";
import { useQuestionPageBreakDragController, useQuestionPageBreakDragState } from "@/hooks/useQuestionPageBreakDragController";
import { getDefaultProject, getEditorSession, listProjectFiles, saveEditorSession, saveProjectFile, saveStorageAutosave } from "@/lib/api";
import { parseMauthDocumentActionProposal } from "@/lib/mauthActionProposal";
import { useEditorProjectPersistenceController } from "@/hooks/useEditorProjectPersistenceController";
import { useMauthDialogController } from "@/hooks/useMauthDialogController";
import type { DraftAutosaveStatus } from "@/hooks/useProjectFileStatus";
import { usePdfExportController } from "@/hooks/usePdfExportController";
import { usePrintController } from "@/hooks/usePrintController";
import { usePreviewReadinessController } from "@/hooks/usePreviewReadinessController";
import { useEditorNavigationController } from "@/hooks/useEditorNavigationController";
import { useEditorContextActionsController } from "@/hooks/useEditorContextActionsController";
import { useEditorContextCommandController } from "@/hooks/useEditorContextCommandController";
import { useEditorContextMenuController } from "@/hooks/useEditorContextMenuController";
import { useEditorSectionHeadingController } from "@/hooks/useEditorSectionHeadingController";
import { useEditorSelectionController } from "@/hooks/useEditorSelectionController";
import { useMauthActionProposalController } from "@/hooks/useMauthActionProposalController";
import { useSolutionModeController } from "@/hooks/useSolutionModeController";
import { useSavedProjectDocumentApplier } from "@/hooks/useSavedProjectDocumentApplier";
import { useSystemStatusController } from "@/hooks/useSystemStatusController";
import { useThemeController } from "@/hooks/useThemeController";
import { useUnsavedChangesBeforeUnloadController } from "@/hooks/useUnsavedChangesBeforeUnloadController";
import { useProjectFilesController } from "@/hooks/useProjectFilesController";
import { useStableEvent } from "@/hooks/useStableEvent";
import { missingProjectRevisionConflict, projectFileConflictFromError } from "@/lib/projectSaveConflicts";
import {
  ensureTestFileName,
  isProjectTestFile,
  joinTestPath,
  projectPathForTestPath,
  testFileDisplayName,
  testFilePathKey,
  testPathBasename,
  testPathFromProjectPath,
  uniqueTestPath,
} from "@/lib/projectFiles";
import { listMauthAgentDocuments, mauthAgentProjectFilePath, normalizeMauthAgentFolderPath } from "@/lib/mauthAgentDocuments";
import { afterEditorStateSettles } from "@/lib/mauthAgentBridgeRetry";
import { defaultSavedTestName, printFileNameForDocument } from "@/lib/documentFileNaming";
import {
  loadBrowserDocumentTabsSession,
  normalizePersistedEditorDocumentTabsSession,
  saveBrowserDocumentTabsSession,
} from "@/lib/editorDocumentTabPersistence";
import {
  draftDocumentTabId,
  hydratedDocumentTabId,
  persistedDocumentTabsSession,
  savedDocumentTabId,
  type EditorDocumentTab,
  type PersistedEditorDocumentTabsSession,
} from "@/lib/editorDocumentTabs";
import {
  defaultProjectFileNameForDocument,
  fingerprintProjectDocument,
  MAUTH_DOCUMENT_FORMAT,
  MAUTH_DOCUMENT_SCHEMA_VERSION,
  parseProjectSavedDocument,
  serializeProjectDocumentSnapshot,
} from "@/lib/projectDocumentSerialization";
import { scrollToAnchorPosition } from "@/lib/editorDomNavigation";
import { createEditorContextDescriptorRuntime } from "@/lib/editorContextDescriptors";
import { PROJECT_FILE_REVISION_MISSING_ERROR, type AutosavedEditorSnapshot, type SavedTest } from "@/lib/editorAppPersistence";
import { shouldOpenEditorDocumentOnStartup } from "@/lib/editorPersistence";
import { dragPlacementFromEvent, setEditorDragImage } from "@/lib/editorDragDom";
import { createEditorContentMutationActions } from "@/lib/editorContentMutationActions";
import { createEditorBlockContextRuntime } from "@/lib/editorBlockContexts";
import { existingOrFirstQuestionId, firstDocumentFlowAnchor, firstQuestionId } from "@/lib/editorSectionHeadings";
import {
  withNormalizedPartOrder,
  withNormalizedQuestionOrder,
  type DocumentFlowItem,
  type DocumentSectionHeading,
  type EditorPart,
  type QuestionBlock,
} from "@/lib/editorDocumentNormalization";
import { editorWorkspaceGridStyle, editorWorkspaceInspectorPresentation, type EditorPaneMode } from "@/lib/editorWorkspacePresentation";
import { questionHasPageBreak } from "@/lib/editorQuestionLifecycle";
import { createEditorQuestionLifecycleController } from "@/lib/editorQuestionLifecycleController";
import { DEFAULT_FORMATTING_CONFIG, normalizeFormattingConfig } from "@/lib/editorFormattingConfig";
import {
  DEFAULT_FRONT_MATTER,
  normalizeFormulaSheet,
  normalizeFrontMatter,
  titlePageTemplateFromValue,
  type FrontMatterConfig,
  type TitlePageTemplate,
} from "@/lib/frontMatterConfig";
import { createFrontMatterLogoActions } from "@/lib/frontMatterLogoActions";
import {
  addInvestigationStudentPage,
  selectedInvestigationDiagramFromAnchor,
  updateInvestigationDiagramFromInspector,
} from "@/lib/investigationDocument";
import { selectedLogoForFrontMatter } from "@/lib/logoLibrary";
import { documentNavigationShowsTeacherRubric, type DocumentTocItem } from "@/lib/documentNavigation";
import { diagramTypePatch, updateGraphConfig, withGraphDefaults } from "@/lib/editorDiagramConfig";
import { createTemplateEditorDocumentPlan } from "@/lib/editorStarterDocuments";
import { nativeKeyboardDeleteRequested } from "@/lib/editorKeyboardShortcuts";
import { validateSolutionCompleteness } from "@/lib/solutionValidation";
import { editorDocumentValidationResult } from "@/lib/questionWordingValidation";
import {
  SCROLL_ANCHOR_FRONT_MATTER,
  SCROLL_ANCHOR_FORMULA_SHEET,
  graphChildParentScrollAnchor,
  pageBreakQuestionIdFromScrollAnchor,
  previewAnchorForEditorAnchor,
  previewAnchorFromEventTarget,
  questionIdFromScrollAnchor,
  questionScrollAnchor,
  scrollAnchorContains,
  scrollAnchorFallbacks,
  sectionHeadingIdFromScrollAnchor,
} from "@/lib/scrollAnchors";
import {
  EDITOR_HISTORY_LIMIT,
  contentBlockForKind,
  createNotesSection,
  createQuestion,
  createSavedTestSnapshot,
  diagramBlockForType,
  documentFlowFromQuestionChange,
  duplicateColumnBlockAtPath,
  duplicatedContentBlock,
  duplicatedPart,
  duplicatedQuestion,
  duplicatedSubpart,
  editorAppPersistence,
  editorDocumentFingerprint,
  keyboardTargetConsumesGlobalDelete,
  loadInitialEditorDraft,
  loadLegacySavedTests,
  normalizeDocumentFlow,
  normalizeQuestionBlocks,
  normalizeSavedTest,
  normalizeSectionHeadings,
  persistCurrentDraft,
  projectFileVersionPreview,
  selectedEditorBlockFromAnchor,
  solutionValidationRuntime,
  textBlock,
  tocBlockSummary,
  type EditorDocumentState,
  type EditorHistorySnapshot,
  type SelectedEditorBlock,
} from "@/lib/editorApplicationRuntime";

const PREVIEW_EDIT_CLICK_MOVE_TOLERANCE_PX = 6;
const AUTOSAVE_DEBOUNCE_MS = 900;
const LOCAL_DRAFT_DEBOUNCE_MS = 250;
const ACTIVE_PROJECT_FILE_SYNC_INTERVAL_MS = 4000;

function id(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function normalizeDocumentTabDocument(value: unknown): EditorDocumentState | null {
  const snapshot = editorAppPersistence.normalizeEditorSnapshot(value);
  if (!snapshot) return null;
  return {
    frontMatter: snapshot.frontMatter,
    questions: snapshot.questions,
    sectionHeadings: snapshot.sectionHeadings,
    documentFlow: snapshot.documentFlow,
    formattingConfig: snapshot.formattingConfig,
  };
}

function agentDocumentTabSummary(tab: EditorDocumentTab, activeTabId: string | null): MauthAgentOpenDocument {
  const saveStatus: MauthAgentOpenDocument["saveStatus"] =
    tab.saveStatus === "saved"
      ? "saved"
      : tab.saveStatus === "dirty"
        ? "dirty"
        : tab.saveStatus === "draft"
          ? "draft"
          : tab.saveStatus === "conflict" || tab.saveStatus === "error"
            ? "conflict"
            : tab.saveStatus === "loading" || tab.saveStatus === "saving"
              ? "loading"
              : "unknown";
  return {
    id: tab.id,
    title: tab.title,
    active: tab.id === activeTabId,
    path: tab.filePath,
    revision: tab.revision,
    dirty: tab.dirty,
    saveStatus,
  };
}

export default function App() {
  const mauthDialogs = useMauthDialogController();
  const initialEditorDraft = loadInitialEditorDraft();
  const initialEditorDocumentOpen = shouldOpenEditorDocumentOnStartup(initialEditorDraft);
  const initialQuestions = useMemo(() => initialEditorDraft?.questions ?? [], [initialEditorDraft]);
  const initialSectionHeadings = useMemo(() => initialEditorDraft?.sectionHeadings ?? [], [initialEditorDraft]);
  const initialDocumentFlow = useMemo(
    () => normalizeDocumentFlow(initialEditorDraft?.documentFlow, initialQuestions, initialSectionHeadings),
    [initialEditorDraft, initialQuestions, initialSectionHeadings],
  );
  const [draftAutosaveStatus, setDraftAutosaveStatus] = useState<DraftAutosaveStatus>("loading");
  const [draftAutosaveMessage, setDraftAutosaveMessage] = useState("Loading draft autosave");
  const [storageHydrated, setStorageHydrated] = useState(false);
  const [documentTabsHydrated, setDocumentTabsHydrated] = useState(false);
  const [recoveryAttempt, setRecoveryAttempt] = useState(0);
  const [recoveryMode, setRecoveryMode] = useState<"disk" | "blocked" | "browser">("disk");
  const editorReady = storageHydrated && documentTabsHydrated && recoveryMode !== "blocked";
  const diskBackupEnabled = editorReady && recoveryMode === "disk";
  const [failedDocumentOpens, setFailedDocumentOpens] = useState<FailedDocumentOpen[]>([]);
  const questionPageBreakDragState = useQuestionPageBreakDragState();
  const {
    logos,
    logosRef,
    replaceLogoLibrary,
    refreshLogoLibraryFromDisk,
    writeLogoToDisk,
    importLogo,
    updateLogoAsset,
    appendLogoAsset,
    removeLogoAsset,
    deleteLogoFromDisk,
  } = useLogoLibraryController({
    draftAutosaveStatus,
    setDraftAutosaveStatus,
    setDraftAutosaveMessage,
  });
  const [legacySavedTests, setLegacySavedTests] = useState<SavedTest[]>(loadLegacySavedTests);
  const {
    draggedQuestionId,
    setDraggedQuestionId,
    dragOverQuestion,
    setDragOverQuestion,
    draggedPageBreakQuestionId,
    setDraggedPageBreakQuestionId,
    dragOverPageBreak,
    setDragOverPageBreak,
    clearQuestionPageBreakDrag,
  } = questionPageBreakDragState;
  const nestedEditorDragState = useNestedEditorDragState();
  const { clearNestedEditorDrag } = nestedEditorDragState;
  const [paneMode, setPaneMode] = useState<EditorPaneMode>("preview");
  const [tocOpen, setTocOpen] = useState(false);
  const [activeTocItemId, setActiveTocItemId] = useState(() => firstDocumentFlowAnchor(initialDocumentFlow, initialQuestions));
  const [activeRailItemId, setActiveRailItemId] = useState(() => firstDocumentFlowAnchor(initialDocumentFlow, initialQuestions));
  const [activeQuestionId, setActiveQuestionId] = useState(() => firstQuestionId(initialQuestions));
  function clearEditorTransientState() {
    clearQuestionPageBreakDrag();
    clearNestedEditorDrag();
  }

  const editorDocumentStateController = useEditorDocumentStateController<
    FrontMatterConfig,
    QuestionBlock,
    DocumentSectionHeading,
    DocumentFlowItem,
    FormattingConfig,
    EditorHistorySnapshot
  >({
    historyLimit: EDITOR_HISTORY_LIMIT,
    initialFrontMatter: initialEditorDraft?.frontMatter ?? DEFAULT_FRONT_MATTER,
    initialQuestions,
    initialSectionHeadings,
    initialDocumentFlow,
    initialFormattingConfig: initialEditorDraft?.formattingConfig ?? DEFAULT_FORMATTING_CONFIG,
    initialDocumentOpen: initialEditorDocumentOpen,
    normalizeQuestions: normalizeQuestionBlocks,
    normalizeSectionHeadings,
    normalizeDocumentFlow,
    normalizeFormattingConfig,
    documentFlowFromQuestionChange,
    getActiveQuestionId: () => activeQuestionId,
    getActiveTocItemId: () => activeTocItemId,
    existingOrFirstQuestionId,
    questionScrollAnchor,
    frontMatterAnchor: SCROLL_ANCHOR_FRONT_MATTER,
    firstDocumentFlowAnchor,
    sectionHeadingIdFromScrollAnchor,
    questionIdFromScrollAnchor,
    setActiveQuestionId,
    setActiveTocItemId,
    setActiveRailItemId,
    onRestoreSnapshotExtra: (snapshot) => {
      if ("logo" in snapshot) importLogo(snapshot.logo);
    },
    clearTransientEditorState: clearEditorTransientState,
  });
  const {
    frontMatter,
    formattingConfig,
    editorDocumentOpen,
    setEditorDocumentOpenState,
    questions,
    sectionHeadings,
    documentFlow,
    frontMatterRef,
    formattingConfigRef,
    questionsRef,
    sectionHeadingsRef,
    documentFlowRef,
    editorDocumentOpenRef,
    currentEditorDocument,
    restoreEditorSnapshot,
    setEditorDocument,
    setQuestionsWithHistory,
    setEditorDocumentWithHistory,
    setSectionFlowWithHistory,
  } = editorDocumentStateController;
  const cleanUnsavedDocumentFingerprintRef = useRef<string | null>(
    initialEditorDraft
      ? null
      : editorDocumentFingerprint(
          DEFAULT_FRONT_MATTER,
          initialQuestions,
          DEFAULT_FORMATTING_CONFIG,
          selectedLogoForFrontMatter(logos, DEFAULT_FRONT_MATTER),
          initialSectionHeadings,
          initialDocumentFlow,
        ),
  );
  const [newTestDialogOpen, setNewTestDialogOpen] = useState(false);
  const [systemStatusPanelOpen, setSystemStatusPanelOpen] = useState(false);
  const [agentSetupOpen, setAgentSetupOpen] = useState(false);
  const openAgentSetup = useCallback(() => {
    setSystemStatusPanelOpen(false);
    setAgentSetupOpen(true);
  }, []);
  useEffect(() => {
    const removeAgentSetupListener = window.mauthDesktop?.onOpenAgentSetup(openAgentSetup);
    const removeSystemStatusListener = window.mauthDesktop?.onOpenSystemStatus(() => {
      setAgentSetupOpen(false);
      setSystemStatusPanelOpen(true);
    });
    return () => {
      removeAgentSetupListener?.();
      removeSystemStatusListener?.();
    };
  }, [openAgentSetup]);
  const solutionModeController = useSolutionModeController(frontMatter);
  const {
    setShowSolutions,
    showSolutionsRef,
    isNotesTemplate,
    supportsSolutionTools,
    supportsSolutionValidation,
    effectiveShowSolutions,
    previewShowSolutions,
    insertedBlockVisibilityForKind: solutionInsertedBlockVisibilityForKind,
  } = solutionModeController;
  const systemStatusController = useSystemStatusController();
  const buildLegacySavedTestImport = useCallback((savedTest: SavedTest, filesForImport: ProjectFileSummary[]) => {
    const testPath = uniqueTestPath(filesForImport, "", savedTest.name, "file");
    return {
      path: projectPathForTestPath(testPath),
      content: JSON.stringify({ format: MAUTH_DOCUMENT_FORMAT, schemaVersion: MAUTH_DOCUMENT_SCHEMA_VERSION, ...savedTest }, null, 2),
    };
  }, []);
  const isVisibleProjectTestFile = useCallback((file: ProjectFileSummary) => {
    const testPath = testFilePathKey(file);
    return testPath !== null && testPath !== "" && isProjectTestFile(file);
  }, []);
  const projectFilesController = useProjectFilesController({
    initialActiveProjectFilePath: initialEditorDocumentOpen ? (initialEditorDraft?.activeProjectFilePath ?? null) : null,
    initialActiveProjectFileRevision: initialEditorDocumentOpen ? (initialEditorDraft?.activeProjectFileRevision ?? null) : null,
    legacySavedTests,
    storageHydrated: editorReady,
    buildLegacySavedTestImport,
    isVisibleProjectFile: isVisibleProjectTestFile,
  });
  const {
    fileManagerOpen,
    setFileManagerOpen,
    openFileManager,
    activeProject,
    setActiveProject,
    projectFiles,
    setProjectFiles,
    projectFilesStatus,
    setProjectFilesStatus,
    projectFilesMessage,
    setProjectFilesMessage,
    activeProjectFilePath,
    setActiveProjectFilePath,
    activeProjectFileRevision,
    setActiveProjectFileRevision,
    projectSaveConflict,
    setProjectSaveConflict,
    refreshProjectFiles,
  } = projectFilesController;
  const themeController = useThemeController();
  useEffect(() => window.mauthDesktop?.onToggleTheme(themeController.toggleTheme), [themeController.toggleTheme]);
  const [printPreviewMounted, setPrintPreviewMounted] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const editorPaneRef = useRef<HTMLElement>(null);
  const previewPaneRef = useRef<HTMLElement>(null);

  const editorProjectPersistenceController = useEditorProjectPersistenceController({
    storageHydrated: editorReady,
    diskBackupEnabled,
    readActiveTabId: (): string | null => documentTabsController.activeTabIdRef.current,
    draftAutosaveStatus,
    draftAutosaveMessage,
    setDraftAutosaveStatus,
    setDraftAutosaveMessage,
    editorDocumentOpen,
    frontMatter,
    questions,
    sectionHeadings,
    documentFlow,
    formattingConfig,
    logos,
    frontMatterRef,
    questionsRef,
    sectionHeadingsRef,
    documentFlowRef,
    formattingConfigRef,
    logosRef,
    editorDocumentOpenRef,
    cleanUnsavedDocumentFingerprint: cleanUnsavedDocumentFingerprintRef.current,
    activeProject,
    setActiveProject,
    projectFiles,
    setProjectFiles,
    projectFilesStatus,
    setProjectFilesStatus,
    projectFilesMessage,
    setProjectFilesMessage,
    activeProjectFilePath,
    setActiveProjectFilePath,
    activeProjectFileRevision,
    setActiveProjectFileRevision,
    projectSaveConflict,
    setProjectSaveConflict,
    reloadActiveProjectFileFromDisk: () => {
      void syncActiveProjectFileFromDisk();
    },
    localDraftDebounceMs: LOCAL_DRAFT_DEBOUNCE_MS,
    diskAutosaveDebounceMs: AUTOSAVE_DEBOUNCE_MS,
  });
  const {
    activeProjectFilePathRef,
    activeProjectFileRevisionRef,
    setActiveProjectFileState,
    clearActiveProjectFileState,
    currentDraftSnapshotForStorage,
    currentDocumentFingerprint,
    currentEditorDocumentFingerprint,
    lastProjectSaveFingerprintRef,
    updateLastProjectSaveFingerprint,
    projectFileStatusController,
  } = editorProjectPersistenceController;
  const previewReadinessController = usePreviewReadinessController({
    documentKey: currentDocumentFingerprint,
    activeMode: previewShowSolutions ? "solutions" : "student",
  });

  const resolvePrintTitle = useCallback(() => {
    const activeFileName = activeProjectFilePathRef.current
      ? testFileDisplayName(testPathBasename(testPathFromProjectPath(activeProjectFilePathRef.current) ?? activeProjectFilePathRef.current))
      : defaultSavedTestName(frontMatterRef.current);
    return printFileNameForDocument(frontMatterRef.current, activeFileName, showSolutionsRef.current);
  }, [activeProjectFilePathRef, frontMatterRef, showSolutionsRef]);

  const startupSession = useRef<Promise<PersistedEditorDocumentTabsSession | null> | null>(null);
  const recoveredTabId = useRef<string | undefined>(undefined);
  const loadTabSession = useCallback(() => {
    startupSession.current ??= getEditorSession<PersistedEditorDocumentTabsSession>(AbortSignal.timeout(10000)).then(({ session }) => {
      if (session === null) return null;
      const normalized = normalizePersistedEditorDocumentTabsSession(session, normalizeDocumentTabDocument);
      // Never write a partially decoded session over an unread tab.
      if (!normalized || normalized.tabs.length !== session.tabs.length) throw new Error("Invalid recovery tabs");
      return normalized;
    });
    return startupSession.current;
  }, []);
  useEditorStorageHydrationController({
    attempt: recoveryAttempt,
    onStorageReadFailure: () => setRecoveryMode("blocked"),
    loadTabSession,
    activeProject,
    legacySavedTests,
    logosRef,
    persistence: editorAppPersistence,
    setLegacySavedTests,
    replaceLogoLibrary,
    restoreAutosave: ({ snapshot, project, cleanFingerprint, conflict }) => {
      recoveredTabId.current = snapshot.activeTabId;
      restoreEditorSnapshot(snapshot);
      const owner = project ?? snapshot.activeProject;
      if (owner) setActiveProject(owner);
      setActiveProjectFileState(snapshot.activeProjectFilePath ?? null, snapshot.activeProjectFileRevision ?? null);
      setProjectSaveConflict(conflict);
      updateLastProjectSaveFingerprint(cleanFingerprint);
      setEditorDocumentOpenState(snapshot.documentOpen !== false);
    },
    setStorageHydrated,
    setDraftAutosaveStatus,
    setDraftAutosaveMessage,
  });

  const {
    previewFrontMatter,
    previewQuestions,
    previewSectionHeadings,
    previewDocumentFlow,
    previewFormattingConfig,
    previewLogos,
    totalMarks,
    previewTotalMarks,
    showEditor,
    showPreview,
    showInspectorPane,
    previewFitScale,
    previewLayoutScale,
    resetPreviewZoom,
    appShellStyle,
    documentTocItems,
    activePreviewAnchor,
  } = useEditorWorkspacePresentationController({
    workspaceMounted: editorReady && editorDocumentOpen,
    frontMatter,
    questions,
    sectionHeadings,
    documentFlow,
    formattingConfig,
    logos,
    paneMode,
    inspectorOpen,
    tocOpen,
    activeTocItemId,
    effectiveShowSolutions,
    previewPaneRef,
    normalizeDocumentFlow,
    tocBlockSummary,
  });
  const { contextDescriptorForAnchor, contextReferenceText } = useMemo(
    () =>
      createEditorContextDescriptorRuntime({
        documentTocItems,
        questions,
        selectedEditorBlockFromAnchor,
        summaryText: tocSummaryText,
      }),
    [documentTocItems, questions],
  );
  const { blockContextFromParsed, columnBlockContextFromParsed } = useMemo(() => createEditorBlockContextRuntime(questions), [questions]);
  const {
    hasUnsavedProjectChanges,
    activeProjectPathLabel,
    activeProjectRevisionIssue,
    currentProjectFileName,
    fileOperationBusy,
    headerStorageStatus,
    headerFileStatusMessage,
    headerFileStatusTitle,
    hasUnsavedDraftChanges,
  } = projectFileStatusController;
  const documentTabsController = useEditorDocumentTabsController({
    captureCurrentTab: (existing, forcedId) => {
      const filePath = activeProjectFilePathRef.current;
      const tabId =
        forcedId ??
        existing?.id ??
        (filePath
          ? savedDocumentTabId(activeProject?.documentsPath ?? activeProject?.id, filePath)
          : draftDocumentTabId(() => id("document")));
      return {
        id: tabId,
        title: filePath ? currentProjectFileName : defaultSavedTestName(frontMatterRef.current),
        project: activeProject,
        filePath,
        revision: activeProjectFileRevisionRef.current,
        document: currentEditorDocument(),
        history: editorDocumentStateController.captureEditorHistory(),
        navigation: { activeQuestionId, activeTocItemId, activeRailItemId },
        lastSaveFingerprint: lastProjectSaveFingerprintRef.current,
        cleanUnsavedFingerprint: cleanUnsavedDocumentFingerprintRef.current,
        conflict: activeProjectRevisionIssue ?? projectSaveConflict,
        saveStatus: headerStorageStatus,
        statusMessage: headerFileStatusMessage,
        statusTitle: headerFileStatusTitle,
        dirty: hasUnsavedProjectChanges || hasUnsavedDraftChanges,
        updatedAt: new Date().toISOString(),
      };
    },
    restoreTab: (tab) => {
      setEditorDocument(tab.document);
      setEditorDocumentOpenState(true);
      setActiveProjectFileState(tab.filePath, tab.revision);
      setProjectSaveConflict(tab.conflict);
      updateLastProjectSaveFingerprint(tab.lastSaveFingerprint);
      cleanUnsavedDocumentFingerprintRef.current = tab.cleanUnsavedFingerprint;
      editorDocumentStateController.restoreEditorHistory(tab.history);
      setActiveQuestionId(tab.navigation.activeQuestionId);
      setActiveTocItemId(tab.navigation.activeTocItemId);
      setActiveRailItemId(tab.navigation.activeRailItemId);
      clearEditorTransientState();

      // File sync uses the owning folder, and the Files drawer lists it on
      // demand. Switching a tab must not block on or change the default folder.
      if (tab.project) {
        if (tab.project.id !== activeProject?.id || tab.project.documentsPath !== activeProject?.documentsPath) {
          setProjectFiles([]);
        }
        setActiveProject(tab.project);
      }
      if (!fileOperationBusy) {
        setProjectFilesStatus("idle");
        setProjectFilesMessage("");
      }
    },
  });
  const captureCurrentDocumentTab = useStableEvent(documentTabsController.captureCurrentDocument);
  const replaceDocumentTabsFromPersistence = useStableEvent(documentTabsController.replaceTabsFromPersistence);
  const currentDocumentTabsSnapshot = useStableEvent(documentTabsController.currentTabsSnapshot);
  const pdfExportController = usePdfExportController({
    readTabs: currentDocumentTabsSnapshot,
    activeId: () => documentTabsController.activeTabIdRef.current,
    readLogos: () => logosRef.current,
  });
  const printDocument = usePrintController({
    enabled: editorReady && editorDocumentOpen,
    resolvePrintTitle,
    setPrintPreviewMounted,
    documentKey: `${currentDocumentFingerprint}:${previewShowSolutions}`,
    exportBusyRef: pdfExportController.busyRef,
    confirm: mauthDialogs.confirm,
  });
  const [sessionBackupUnavailable, setSessionBackupUnavailable] = useState(false);
  useEffect(() => {
    if (!storageHydrated || documentTabsHydrated || recoveryMode === "blocked") return;
    let cancelled = false;

    const sessionRead = recoveryMode === "browser" ? Promise.resolve(null) : loadTabSession();
    void sessionRead
      .then(async (diskSession) => {
        if (cancelled) return;
        const session = diskSession ?? loadBrowserDocumentTabsSession(normalizeDocumentTabDocument);
        const currentFilePath = activeProjectFilePathRef.current;
        const currentTabId = hydratedDocumentTabId(session, {
          filePath: currentFilePath,
          draftTabId: recoveredTabId.current,
          projectId: activeProject?.id,
          documentsPath: activeProject?.documentsPath,
          createDraftId: () => id("document"),
        });
        const currentTab = editorDocumentOpenRef.current ? captureCurrentDocumentTab(currentTabId) : null;
        await replaceDocumentTabsFromPersistence(session ?? { activeTabId: null, tabs: [] }, currentTab);
        if (cancelled) return;
        startupSession.current = null;
        setDocumentTabsHydrated(true);
      })
      .catch(() => {
        if (!cancelled) setRecoveryMode("blocked");
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeProject?.documentsPath,
    activeProject?.id,
    activeProjectFilePathRef,
    captureCurrentDocumentTab,
    documentTabsHydrated,
    editorDocumentOpenRef,
    loadTabSession,
    recoveryMode,
    replaceDocumentTabsFromPersistence,
    storageHydrated,
  ]);

  useEffect(() => {
    if (!editorReady) return;
    let cancelled = false;
    let timeout: number;
    async function persistSession() {
      const currentTabs = editorDocumentOpenRef.current ? currentDocumentTabsSnapshot() : documentTabsController.tabsRef.current;
      const session = persistedDocumentTabsSession(currentTabs, documentTabsController.activeTabIdRef.current);
      saveBrowserDocumentTabsSession(session);
      if (!diskBackupEnabled) return;
      try {
        await saveEditorSession(session);
        if (!cancelled) setSessionBackupUnavailable(false);
      } catch {
        if (!cancelled) {
          setSessionBackupUnavailable(true);
          timeout = window.setTimeout(() => void persistSession(), 5000);
        }
      }
    }
    timeout = window.setTimeout(() => void persistSession(), 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [
    activeProjectFileRevision,
    currentDocumentFingerprint,
    currentDocumentTabsSnapshot,
    diskBackupEnabled,
    editorReady,
    documentTabsController.activeTabId,
    documentTabsController.activeTabIdRef,
    documentTabsController.tabs,
    documentTabsController.tabsRef,
    editorDocumentOpenRef,
    headerStorageStatus,
  ]);
  const visibleDocumentTabs = useMemo(
    () =>
      documentTabsController.tabs.map((tab) =>
        tab.id === documentTabsController.activeTabId
          ? {
              ...tab,
              title: activeProjectFilePath ? currentProjectFileName : defaultSavedTestName(frontMatter),
              saveStatus: sessionBackupUnavailable ? "unavailable" : headerStorageStatus,
              statusMessage: sessionBackupUnavailable ? "Open-tab disk backup unavailable; retrying" : headerFileStatusMessage,
              statusTitle: sessionBackupUnavailable
                ? "Disk backup will retry automatically. Save your work before closing Mauth."
                : headerFileStatusTitle,
              dirty: hasUnsavedProjectChanges || hasUnsavedDraftChanges,
            }
          : tab,
      ),
    [
      activeProjectFilePath,
      currentProjectFileName,
      documentTabsController.activeTabId,
      documentTabsController.tabs,
      frontMatter,
      hasUnsavedDraftChanges,
      hasUnsavedProjectChanges,
      headerFileStatusMessage,
      headerFileStatusTitle,
      headerStorageStatus,
      sessionBackupUnavailable,
    ],
  );
  useUnsavedChangesBeforeUnloadController({
    editorDocumentOpen: editorReady && (editorDocumentOpen || visibleDocumentTabs.length > 0),
    fileOperationBusy,
    hasUnsavedProjectChanges: hasUnsavedProjectChanges || visibleDocumentTabs.some((tab) => tab.filePath !== null && tab.dirty),
    hasUnsavedDraftChanges: hasUnsavedDraftChanges || visibleDocumentTabs.some((tab) => tab.filePath === null && tab.dirty),
  });
  const editorSelectionController = useEditorSelectionController<
    QuestionBlock,
    DocumentSectionHeading,
    DocumentFlowItem,
    SelectedEditorBlock
  >({
    questions,
    sectionHeadings,
    documentFlow,
    activeQuestionId,
    setActiveQuestionId,
    activeTocItemId,
    setActiveTocItemId,
    setActiveRailItemId,
    showInspectorPane,
    frontMatterAnchor: SCROLL_ANCHOR_FRONT_MATTER,
    formulaSheetAnchor: SCROLL_ANCHOR_FORMULA_SHEET,
    formulaSheetEnabled: frontMatter.titlePageTemplate === "standard" && normalizeFormulaSheet(frontMatter.formulaSheet).enabled,
    questionScrollAnchor,
    sectionHeadingIdFromScrollAnchor,
    pageBreakQuestionIdFromScrollAnchor,
    selectedEditorBlockFromAnchor,
    questionHasPageBreak,
    existingOrFirstQuestionId,
    normalizeDocumentFlow,
    firstDocumentFlowAnchor,
  });
  const { pageBreakQuestionIds } = editorSelectionController;

  const editorNavigationDocumentLayoutKey = useMemo(() => [questions, previewShowSolutions] as const, [questions, previewShowSolutions]);
  const editorNavigationController = useEditorNavigationController<DocumentTocItem>({
    editorPaneRef,
    previewPaneRef,
    documentTocItems,
    showEditor: editorReady && editorDocumentOpen && showEditor,
    showPreview: editorReady && editorDocumentOpen && showPreview,
    paneMode,
    activeQuestionId,
    activeTocItemId,
    previewFitScale,
    documentLayoutKey: editorNavigationDocumentLayoutKey,
    previewEditClickMoveTolerancePx: PREVIEW_EDIT_CLICK_MOVE_TOLERANCE_PX,
    setPaneMode,
    setInspectorOpen,
    setActiveTocItemId,
    setActiveRailItemId,
    setActiveQuestionId,
    resetPreviewZoom,
    scrollToAnchorPosition,
    scrollAnchorFallbacks,
    graphChildParentScrollAnchor,
    previewAnchorForEditorAnchor,
    previewAnchorFromEventTarget,
    questionIdFromScrollAnchor,
    questionScrollAnchor,
    scrollAnchorContains,
  });
  const {
    selectQuestionInEditor,
    activateEditorAnchor,
    revealEditorAnchor,
    clearPendingDocumentJumps,
    queueDocumentJump,
    queuePreviewJump,
  } = editorNavigationController;

  const {
    applyEditorAction,
    applyEditorActions,
    applyEditorDocumentAction,
    previewEditorDocumentActions,
    evaluateEditorDocumentActions,
    applyEditorDocumentActions,
  } = useEditorDocumentActionsController<QuestionBlock, FrontMatterConfig, FormattingConfig, EditorDocumentState>({
    currentQuestions: () => questionsRef.current,
    currentDocument: currentEditorDocument,
    currentTitlePageTemplate: () => titlePageTemplateFromValue(frontMatterRef.current.titlePageTemplate),
    titlePageTemplateFromValue,
    normalizeQuestion: withNormalizedQuestionOrder,
    normalizePart: (part) => withNormalizedPartOrder(part as EditorPart),
    normalizeFrontMatter: (nextFrontMatter) => normalizeFrontMatter(nextFrontMatter) ?? DEFAULT_FRONT_MATTER,
    normalizeFormattingConfig: normalizeFormattingConfig,
    validateSolutions: (nextQuestions) => validateSolutionCompleteness(nextQuestions, solutionValidationRuntime(frontMatterRef.current)),
    validateDocument: (document) =>
      editorDocumentValidationResult(
        validateSolutionCompleteness(document.questions, solutionValidationRuntime(document.frontMatter)),
        document.questions,
        {
          notesDocument: titlePageTemplateFromValue(document.frontMatter.titlePageTemplate) === "notes",
          startQuestionNumber: document.frontMatter.startQuestionNumber,
        },
      ),
    setQuestionsWithHistory,
    setDocumentWithHistory: setEditorDocumentWithHistory,
  });

  const questionLifecycleController = createEditorQuestionLifecycleController({
    questions,
    activeQuestionId,
    activeTocItemId,
    activeRailItemId,
    frontMatterRef,
    questionFactory: { createQuestion, createNotesSection },
    applyAction: applyEditorAction,
    applyActions: applyEditorActions,
    selectQuestion: selectQuestionInEditor,
    setActiveTocItem: setActiveTocItemId,
    setActiveRailItem: setActiveRailItemId,
    queueDocumentJump,
    clearPendingDocumentJumps,
  });
  const { removePageBreakAfterQuestion, removeQuestion } = questionLifecycleController;

  const {
    selectContextAnchor,
    duplicateAnchorTarget,
    moveAnchorTarget,
    canMoveAnchorTarget,
    canDeleteAnchorTarget,
    canDuplicateAnchorTarget,
    deleteEditorSelection,
  } = useEditorContextCommandController({
    questions,
    documentFlow,
    sectionHeadings,
    showEditor,
    contextDescriptorForAnchor,
    normalizeDocumentFlow,
    blockContextFromParsed,
    columnBlockContextFromParsed,
    duplicatedContentBlock,
    duplicatedSubpart,
    duplicatedPart,
    duplicatedQuestion,
    duplicateColumnBlockAtPath,
    applyAction: applyEditorAction,
    selectQuestion: selectQuestionInEditor,
    setActiveTocItem: setActiveTocItemId,
    setActiveRailItem: setActiveRailItemId,
    openInspector: () => setInspectorOpen(true),
    openEditor: () => setPaneMode("split"),
    revealEditorAnchor,
    queuePreviewJump,
    queueDocumentJump,
    moveSectionHeading: (sectionHeadingId, direction) => moveSectionHeadingByKeyboard(sectionHeadingId, direction),
    moveQuestion: (questionId, direction) => moveQuestionByKeyboard(questionId, direction),
    moveSubsection: (target, direction, anchor) => moveSubsectionByKeyboard(target, direction, anchor),
    removeSectionHeading: (sectionHeadingId) => removeSectionHeading(sectionHeadingId),
    removePageBreakAfterQuestion,
    removeQuestion,
    removeQuestionBlock: (questionId, blockId) => removeQuestionBlock(questionId, blockId),
    removePart: (questionId, partId) => removePart(questionId, partId),
    removePartBlock: (questionId, part, blockId) => removePartBlock(questionId, part, blockId),
    removeSubpart: (questionId, part, subpartId) => removeSubpart(questionId, part, subpartId),
    removeSubpartBlock: (questionId, part, subpart, blockId) => removeSubpartBlock(questionId, part, subpart, blockId),
    activateEditorAnchor,
    globalDeleteEnabled: editorReady && editorDocumentOpen,
    fileManagerOpen,
    activeGlobalDeleteAnchor: activeRailItemId.startsWith("pb:") ? activeRailItemId : activeTocItemId,
    isDeleteEvent: nativeKeyboardDeleteRequested,
    targetConsumesDelete: keyboardTargetConsumesGlobalDelete,
  });

  const { solutionSurfaceCopyController, solutionValidationController, solutionSlotController } = useEditorManualSolutionController({
    frontMatter,
    frontMatterRef,
    questions,
    dialogs: mauthDialogs,
    showEditor,
    setShowSolutions,
    applyAction: applyEditorAction,
    applyActions: applyEditorActions,
    selectContextAnchor,
    ensureEditorVisible: () => {
      if (!showEditor) setPaneMode("split");
    },
    activateEditorAnchor,
    revealEditorAnchor,
    queueDocumentJump,
  });
  const { createSolutionCopyForSelectedBlock } = solutionSurfaceCopyController;
  const { setSolutionValidationOpen } = solutionValidationController;
  useEffect(
    () =>
      window.mauthDesktop?.onOpenSolutionValidation(() => {
        if (editorReady && supportsSolutionValidation) setSolutionValidationOpen(true);
      }),
    [editorReady, setSolutionValidationOpen, supportsSolutionValidation],
  );

  const { contextActionsForAnchor } = useEditorContextActionsController({
    questions,
    supportsSolutionTools,
    contextDescriptorForAnchor,
    contextReferenceText,
    canMoveAnchorTarget,
    moveAnchorTarget,
    canDuplicateAnchorTarget,
    duplicateAnchorTarget,
    canDeleteAnchorTarget,
    deleteEditorSelection,
    selectedEditorBlockFromAnchor,
    createSolutionCopyForSelectedBlock,
  });

  const contextMenuController = useEditorContextMenuController<DocumentTocItem>({
    previewPaneRef,
    contextDescriptorForAnchor,
    selectContextAnchor,
    contextActionsForAnchor,
    previewAnchorFromEventTarget,
  });
  const { closeContextMenu, openContextMenu } = contextMenuController;

  const actionProposalController = useMauthActionProposalController<QuestionBlock, FrontMatterConfig, FormattingConfig>({
    parseActions: parseMauthDocumentActionProposal,
    previewActions: previewEditorDocumentActions,
    applyActions: applyEditorDocumentActions,
  });
  const sectionHeadingLifecycleController = useEditorSectionHeadingController({
    activeRailItemId,
    activeTocItemId,
    questionsRef,
    sectionHeadingsRef,
    documentFlowRef,
    normalizeDocumentFlow,
    createId: id,
    setSectionFlowWithHistory,
    setActiveTocItemId,
    setActiveRailItemId,
    setActiveQuestionId,
    revealEditorAnchor,
    queueDocumentJump,
  });
  const { removeSectionHeading, moveSectionHeadingByKeyboard } = sectionHeadingLifecycleController;

  const frontMatterLogoActions = createFrontMatterLogoActions({
    logos: () => logosRef.current,
    frontMatter: () => frontMatterRef.current,
    createId: id,
    applyDocumentAction: applyEditorDocumentAction,
    updateLogoAsset,
    appendLogoAsset,
    removeLogoAsset,
    writeLogoToDisk,
    deleteLogoFromDisk,
  });

  const selectInvestigationAnchor = (anchor: string) => {
    setActiveTocItemId(anchor);
    setActiveRailItemId(anchor);
    revealEditorAnchor(anchor);
    queueDocumentJump(anchor, anchor, { preservePaneMode: true });
  };
  const investigationNavigationLifecycle = {
    addPage: () => {
      const change = addInvestigationStudentPage(frontMatterRef.current.investigation, id);
      frontMatterLogoActions.updateFrontMatter({ investigation: change.investigation });
      selectInvestigationAnchor(change.anchor);
    },
  };
  const formulaSheetNavigationLifecycle = {
    add: () => {
      const formulaSheet = normalizeFormulaSheet(frontMatterRef.current.formulaSheet);
      frontMatterLogoActions.updateFrontMatter({ formulaSheet: { ...formulaSheet, enabled: true } });
      setActiveTocItemId(SCROLL_ANCHOR_FORMULA_SHEET);
      setActiveRailItemId(SCROLL_ANCHOR_FORMULA_SHEET);
      revealEditorAnchor(SCROLL_ANCHOR_FORMULA_SHEET);
      queueDocumentJump(SCROLL_ANCHOR_FORMULA_SHEET, SCROLL_ANCHOR_FORMULA_SHEET);
    },
  };

  const { createNewDocumentFromTemplate: createNewTestFromTemplate } = useNewDocumentController<TitlePageTemplate, EditorDocumentState>({
    createTemplateDocument: (template) => {
      return createTemplateEditorDocumentPlan({
        template,
        formatPresetId: NEW_TEST_TEMPLATES.find((item) => item.id === template)?.formatPresetId,
        id,
        logos: logosRef.current,
        currentFrontMatter: frontMatterRef.current,
        editorDocumentFingerprint,
      });
    },
    setDocument: setEditorDocument,
    setDocumentOpen: setEditorDocumentOpenState,
    setCleanUnsavedDocumentFingerprint: (fingerprint) => {
      cleanUnsavedDocumentFingerprintRef.current = fingerprint;
    },
    clearActiveProjectFileState,
    setActiveQuestionId,
    setActiveTocItemId,
    setActiveRailItemId,
    clearHistory: editorDocumentStateController.clearEditorHistory,
    clearTransientEditorState: clearEditorTransientState,
    closeNewDocumentDialog: () => setNewTestDialogOpen(false),
    closeFileManager: () => setFileManagerOpen(false),
    queueDocumentJump,
  });

  const { applySavedProjectDocument: applySavedProjectDocumentToEditor } = useSavedProjectDocumentApplier({
    logosRef,
    normalizeQuestionBlocks,
    normalizeSectionHeadings,
    normalizeDocumentFlow,
    editorDocumentFingerprint,
    clearEditorHistory: editorDocumentStateController.clearEditorHistory,
    setEditorDocument,
    setEditorDocumentOpenState,
    setActiveQuestionId,
    setActiveTocItemId,
    setActiveRailItemId,
    clearEditorTransientState,
    setActiveProject,
    setActiveProjectFileState,
    setProjectSaveConflict,
    updateLastProjectSaveFingerprint,
    importLogo,
  });

  function createNewTestFromTemplateInTab(template: TitlePageTemplate) {
    documentTabsController.captureActiveTab();
    createNewTestFromTemplate(template);
    documentTabsController.addCurrentDocumentAsTab(draftDocumentTabId(() => id("document")));
  }

  function applySavedProjectDocument(project: ProjectSummary, filePath: string, savedDocument: SavedTest, revision: number | null) {
    documentTabsController.captureActiveTab();
    applySavedProjectDocumentToEditor(project, filePath, savedDocument, revision);
    documentTabsController.addCurrentDocumentAsTab(savedDocumentTabId(project.documentsPath ?? project.id, filePath), {
      project,
      filePath,
      revision,
      title: testFileDisplayName(testPathBasename(testPathFromProjectPath(filePath) ?? filePath)),
    });
  }

  const documentSessionController = useDocumentSessionController<EditorDocumentState, SavedTest, AutosavedEditorSnapshot>({
    isOtherDocumentOpen: (absolutePath) =>
      documentTabsController.tabsRef.current.some(
        (tab) =>
          tab.id !== documentTabsController.activeTabIdRef.current && desktopDocumentPath(tab.project, tab.filePath) === absolutePath,
      ),
    storageHydrated: editorReady,
    activeProject,
    projectFiles,
    activeProjectFilePath,
    activeProjectFilePathRef,
    activeProjectFileRevisionRef,
    editorDocumentOpenRef,
    lastProjectSaveFingerprintRef,
    fileOperationBusy,
    projectSaveConflict: activeProjectRevisionIssue,
    hasUnsavedProjectChanges,
    hasUnsavedDraftChanges,
    currentProjectFileName,
    draftAutosaveStatus: diskBackupEnabled ? draftAutosaveStatus : "unavailable",
    revisionMissingErrorMessage: PROJECT_FILE_REVISION_MISSING_ERROR,
    activeFileSyncIntervalMs: ACTIVE_PROJECT_FILE_SYNC_INTERVAL_MS,
    currentDocument: currentEditorDocument,
    createClosedSnapshot: () => ({
      ...currentDraftSnapshotForStorage(),
      activeProject: undefined,
      activeProjectFilePath: undefined,
      activeProjectFileRevision: undefined,
      documentOpen: false,
    }),
    persistLocalDraft: persistCurrentDraft,
    saveDiskAutosave: (snapshot) => saveStorageAutosave<AutosavedEditorSnapshot>(snapshot).then((response) => response.autosave),
    defaultProjectFileName: () => defaultProjectFileNameForDocument(activeProjectFilePath, frontMatter),
    serializeProjectDocument: ({ filePath, testName, document }) =>
      serializeProjectDocumentSnapshot({
        filePath,
        testName,
        document,
        logos: logosRef.current,
        runtime: { createSavedTestSnapshot, editorDocumentFingerprint },
      }),
    parseSavedDocument: (content) => parseProjectSavedDocument(content, normalizeSavedTest),
    applySavedProjectDocument,
    applyOpenedProjectDocument: useStableEvent(
      async (project: ProjectSummary, filePath: string, document: SavedTest, revision: number | null) => {
        documentTabsController.captureActiveTab();
        const existing = documentTabsController.tabForFile(project, filePath);
        if (existing) {
          await documentTabsController.activateTab(existing.id);
        } else {
          applySavedProjectDocument(project, filePath, document, revision);
        }
      },
    ),
    currentDocumentIdentity: () => documentTabsController.activeTabIdRef.current,
    onDocumentSaved: useStableEvent((result) => {
      documentTabsController.reconcileSavedDocument(result, (tab) =>
        fingerprintProjectDocument({
          document: tab.document,
          logos: logosRef.current,
          runtime: { editorDocumentFingerprint },
        }),
      );
    }),
    onOpenFailed: (request) => {
      const absolutePath =
        !request.external && activeProject?.documentsPath
          ? `${activeProject.documentsPath}/${testPathFromProjectPath(request.path) ?? request.path}`
          : null;
      const failure = absolutePath ? { ...request, path: absolutePath, external: true } : request;
      setFailedDocumentOpens((previous) =>
        previous.some((item) => item.path === failure.path)
          ? previous.map((item) => (item.path === failure.path ? failure : item))
          : [...previous, failure],
      );
      setFileManagerOpen(false);
    },
    currentEditorDocumentFingerprint,
    projectFileConflictFromError,
    missingProjectRevisionConflict,
    setActiveProject,
    setProjectFiles,
    setActiveProjectFileState,
    clearActiveProjectFileState,
    setProjectSaveConflict,
    updateLastProjectSaveFingerprint,
    setEditorDocumentOpenState,
    setNewTestDialogOpen,
    setFileManagerOpen,
    closeContextMenu,
    setDraftAutosaveStatus,
    setDraftAutosaveMessage,
    setProjectFilesStatus,
    setProjectFilesMessage,
    refreshProjectFiles,
    prepareOpenProjectFileTransition: async () => {
      documentTabsController.captureActiveTab();
      return "unchanged";
    },
    dialogs: mauthDialogs,
    onOpened: () => setFileManagerOpen(false),
  });
  const {
    writeEditorDocumentToProjectFile,
    writeCurrentTestProjectFile,
    prepareCurrentProjectFileTransition,
    saveCurrentTestToProjectFile,
    startNewTest,
    openProjectFile,
    openExternalProjectDocument,
    syncActiveProjectFileFromDisk,
    closeEditorDocument,
    confirmCurrentDocumentClose,
  } = documentSessionController;
  useDesktopDocumentOpenController(useStableEvent(openExternalProjectDocument), editorReady && !fileOperationBusy);

  const activateDocumentTab = useStableEvent(async (tabId: string) => {
    await documentTabsController.activateTab(tabId);
    setFileManagerOpen(false);
  });
  const confirmActiveDocumentTabClose = useStableEvent(confirmCurrentDocumentClose);
  const saveActiveDocumentFile = useStableEvent(writeCurrentTestProjectFile);

  async function openProjectFileInTab(filePath: string, throwErrors = false) {
    const openTab = documentTabsController.tabForFile(activeProject, filePath);
    if (openTab) {
      await activateDocumentTab(openTab.id);
      return true;
    }
    return await openProjectFile(filePath, { throwErrors });
  }

  async function removeDocumentTabWithoutPrompt(tabId: string) {
    const closingActive = documentTabsController.activeTabIdRef.current === tabId;
    const nextTabId = documentTabsController.removeTab(tabId);
    if (!closingActive) return;
    if (nextTabId) {
      await activateDocumentTab(nextTabId);
      return;
    }
    documentTabsController.clearTabs();
    closeEditorDocument();
  }

  async function closeDocumentTab(tabId: string) {
    if (tabId !== documentTabsController.activeTabIdRef.current) {
      const target = documentTabsController.tabsRef.current.find((tab) => tab.id === tabId);
      if (!target || fileOperationBusy) return;
      if (!target.dirty) return removeDocumentTabWithoutPrompt(tabId);
      await activateDocumentTab(tabId);
      await afterEditorStateSettles();
    }
    if (documentTabsController.activeTabIdRef.current !== tabId) return;
    if (!(await confirmActiveDocumentTabClose())) return;
    if (documentTabsController.activeTabIdRef.current !== tabId) return;
    await removeDocumentTabWithoutPrompt(tabId);
  }

  function closeCurrentDocumentTab() {
    const activeTabId = documentTabsController.activeTabIdRef.current;
    if (!activeTabId) {
      closeEditorDocument();
      return;
    }
    void closeDocumentTab(activeTabId);
  }

  const handleDesktopCloseActiveDocument = useStableEvent(() => {
    if (!editorReady) return;
    const activeTabId = documentTabsController.activeTabIdRef.current;
    if (activeTabId) {
      void closeDocumentTab(activeTabId);
      return;
    }
    if (editorDocumentOpenRef.current) {
      void documentSessionController.closeCurrentDocument();
      return;
    }
    void window.mauthDesktop?.requestWindowClose();
  });
  useEffect(() => window.mauthDesktop?.onCloseActiveDocument(handleDesktopCloseActiveDocument), [handleDesktopCloseActiveDocument]);

  const projectFileManagementController = useEditorProjectFileManagementController({
    currentRestoreContext: useStableEvent(() => ({
      tabId: documentTabsController.activeTabIdRef.current,
      folder: activeProject?.documentsPath ?? activeProject?.id,
      filePath: activeProjectFilePathRef.current,
      revision: activeProjectFileRevisionRef.current,
      fingerprint: currentEditorDocumentFingerprint(),
    })),
    onFileOperation: useStableEvent((operation) => {
      documentTabsController.reconcileFileOperation(operation);
      const activeTab = documentTabsController.tabsRef.current.find((tab) => tab.id === documentTabsController.activeTabIdRef.current);
      if (activeTab) {
        setActiveProjectFileState(activeTab.filePath, activeTab.revision);
        setProjectSaveConflict(activeTab.conflict);
        updateLastProjectSaveFingerprint(activeTab.lastSaveFingerprint);
        cleanUnsavedDocumentFingerprintRef.current = activeTab.cleanUnsavedFingerprint;
      }
    }),
    activeProject,
    projectFiles,
    activeProjectFilePath,
    fileOperationBusy,
    hasUnsavedProjectChanges,
    currentProjectFileName,
    currentEditorDocument,
    currentLogos: () => logosRef.current,
    prepareCurrentProjectFileTransition,
    applySavedProjectDocument,
    clearActiveProjectFile: clearActiveProjectFileState,
    writeCurrentTestProjectFile,
    saveCurrentTestToProjectFile,
    refreshLogoLibraryFromDisk,
    setActiveProjectFileState,
    setActiveProject,
    setProjectFiles,
    setProjectFilesStatus,
    setProjectFilesMessage,
    setProjectSaveConflict,
    updateLastProjectSaveFingerprint,
    dialogs: mauthDialogs,
  });

  const currentAgentOpenDocuments = () => {
    const activeTabId = documentTabsController.activeTabIdRef.current;
    return currentDocumentTabsSnapshot().map((tab) => agentDocumentTabSummary(tab, activeTabId));
  };

  useDesktopFileCommands({
    ready: editorReady && !fileOperationBusy,
    documentOpen: editorDocumentOpen,
    documentId: documentTabsController.activeTabId,
    project: activeProject,
    filePath: activeProjectFilePath,
    startNew: startNewTest,
    open: openFileManager,
    save: () => saveCurrentTestToProjectFile(),
    saveAs: documentSessionController.saveCurrentTestAs,
    backup: projectFileManagementController.exportCurrentProjectBackup,
    restore: projectFileManagementController.importProjectBackupFile,
    versions: projectFileManagementController.loadProjectFileVersions,
    restoreVersion: projectFileManagementController.restoreProjectFileFromVersion,
    dialogs: mauthDialogs,
  });

  const agentLifecycleError = (status: number, code: string, error: string, extra: Record<string, unknown> = {}) => ({
    status,
    body: { success: false, code, error, ...extra },
  });

  const agentDocumentLifecycle = {
    list: async (payload: Record<string, unknown>) => {
      const folderPath = normalizeMauthAgentFolderPath(payload.folderPath);
      if (folderPath === null) return agentLifecycleError(400, "INVALID_REQUEST", "folderPath must be relative to the documents folder.");
      const recursive = payload.recursive !== false;
      try {
        const project = activeProject ?? (await getDefaultProject());
        const filesResponse = await listProjectFiles(project);
        return {
          status: 200,
          body: listMauthAgentDocuments({
            project,
            files: filesResponse.files,
            openDocuments: currentDocumentTabsSnapshot()
              .filter((tab) => (tab.project?.documentsPath ?? tab.project?.id) === (project.documentsPath ?? project.id))
              .map((tab) => agentDocumentTabSummary(tab, documentTabsController.activeTabIdRef.current)),
            folderPath,
            recursive,
          }),
        };
      } catch (error) {
        return {
          ...agentStorageError(error),
          body: {
            ...agentStorageError(error).body,
            activeDocumentId: documentTabsController.activeTabIdRef.current,
            openDocuments: currentAgentOpenDocuments(),
          },
        };
      }
    },
    create: async (payload: Record<string, unknown>) => {
      const title = typeof payload.title === "string" ? payload.title.trim() : "";
      const template = titlePageTemplateFromValue(payload.template) ?? "standard";
      const folderPath = normalizeMauthAgentFolderPath(payload.folderPath);
      const onConflict = payload.onConflict === "unique" ? "unique" : "error";
      const idempotencyKey = typeof payload.idempotencyKey === "string" ? payload.idempotencyKey : "";
      if (!title) return agentLifecycleError(400, "INVALID_REQUEST", "Document title is required.");
      if (folderPath === null) return agentLifecycleError(400, "INVALID_REQUEST", "folderPath must be relative to the documents folder.");

      try {
        const project = activeProject ?? (await getDefaultProject());
        const filesResponse = await listProjectFiles(project);
        const replayedFile = idempotencyKey
          ? filesResponse.files.find(
              (file) => file.kind === "file" && file.metadata.agentCreateIdempotencyKey === idempotencyKey && isProjectTestFile(file),
            )
          : undefined;
        if (replayedFile) {
          const opened = await openProjectFileInTab(replayedFile.path, true);
          await afterEditorStateSettles();
          return {
            status: opened ? 200 : 500,
            body: opened
              ? {
                  success: true,
                  replayed: true,
                  path: testPathFromProjectPath(replayedFile.path),
                  projectPath: replayedFile.path,
                  revision: replayedFile.revision,
                  documentId:
                    documentTabsController.tabForFile(project, replayedFile.path)?.id ??
                    savedDocumentTabId(project.documentsPath ?? project.id, replayedFile.path),
                }
              : { success: false, code: "ACTION_FAILED", error: "The created document could not be reopened." },
          };
        }

        const requestedTestPath = joinTestPath(folderPath, ensureTestFileName(title));
        const requestedProjectPath = projectPathForTestPath(requestedTestPath);
        const existingPath = filesResponse.files.find((file) => file.path === requestedProjectPath);
        if (existingPath && onConflict === "error") {
          return agentLifecycleError(409, "FILE_EXISTS", `A Mauth document already exists at ${requestedTestPath}.`, {
            path: requestedTestPath,
            revision: existingPath.revision,
          });
        }
        const testPath =
          existingPath && onConflict === "unique" ? uniqueTestPath(filesResponse.files, folderPath, title, "file") : requestedTestPath;
        const filePath = projectPathForTestPath(testPath);
        const plan = createTemplateEditorDocumentPlan({
          template,
          formatPresetId: NEW_TEST_TEMPLATES.find((item) => item.id === template)?.formatPresetId,
          id,
          logos: logosRef.current,
          currentFrontMatter: frontMatterRef.current,
          editorDocumentFingerprint,
        });
        const document = {
          ...plan.document,
          frontMatter: { ...plan.document.frontMatter, assessmentTitle: title },
        };
        const serialized = serializeProjectDocumentSnapshot({
          filePath,
          testName: title,
          document,
          logos: logosRef.current,
          runtime: { createSavedTestSnapshot, editorDocumentFingerprint },
        });
        const savedDocument = await saveProjectFile(project, filePath, {
          content: serialized.content,
          kind: "file",
          fileType: serialized.fileType,
          metadata: {
            format: "mauth-document",
            source: "mauth-agent",
            agentCreateIdempotencyKey: idempotencyKey,
          },
          baseRevision: null,
        });
        const parsedDocument = parseProjectSavedDocument(savedDocument.content, normalizeSavedTest);
        if (!parsedDocument) throw new Error("The new Mauth document could not be parsed after saving.");
        const refreshedFiles = await listProjectFiles(project);
        setActiveProject(project);
        setProjectFiles(refreshedFiles.files);
        applySavedProjectDocument(project, filePath, parsedDocument, savedDocument.revision);
        await afterEditorStateSettles();
        return {
          status: 200,
          body: {
            success: true,
            path: testPath,
            projectPath: filePath,
            revision: savedDocument.revision,
            documentId:
              documentTabsController.tabForFile(project, filePath)?.id ?? savedDocumentTabId(project.documentsPath ?? project.id, filePath),
            template,
          },
        };
      } catch (error) {
        return {
          ...agentStorageError(error),
          body: {
            ...agentStorageError(error).body,
            activeDocumentId: documentTabsController.activeTabIdRef.current,
            openDocuments: currentAgentOpenDocuments(),
          },
        };
      }
    },
    open: async (payload: Record<string, unknown>) => {
      const filePath = mauthAgentProjectFilePath(payload.path);
      if (!filePath) return agentLifecycleError(400, "INVALID_REQUEST", "path must name a relative .mauth document.");
      try {
        const project = activeProject ?? (await getDefaultProject());
        const filesResponse = await listProjectFiles(project);
        const summary = filesResponse.files.find((file) => file.path === filePath && isProjectTestFile(file));
        if (!summary) return agentLifecycleError(404, "DOCUMENT_NOT_FOUND", `Mauth document not found: ${String(payload.path)}`);
        setActiveProject(project);
        setProjectFiles(filesResponse.files);
        const opened = await openProjectFileInTab(filePath, true);
        if (!opened) return agentLifecycleError(500, "ACTION_FAILED", `Could not open ${String(payload.path)}.`);
        await afterEditorStateSettles();
        return {
          status: 200,
          body: {
            success: true,
            path: testPathFromProjectPath(filePath),
            projectPath: filePath,
            revision: summary.revision,
            documentId:
              documentTabsController.tabForFile(project, filePath)?.id ?? savedDocumentTabId(project.documentsPath ?? project.id, filePath),
          },
        };
      } catch (error) {
        return {
          ...agentStorageError(error),
          body: {
            ...agentStorageError(error).body,
            activeDocumentId: documentTabsController.activeTabIdRef.current,
            openDocuments: currentAgentOpenDocuments(),
          },
        };
      }
    },
    close: async (payload: Record<string, unknown>) => {
      const targetId =
        typeof payload.documentId === "string" && payload.documentId ? payload.documentId : documentTabsController.activeTabIdRef.current;
      const policy = payload.policy === "save" || payload.policy === "discard" ? payload.policy : "require-clean";
      if (!targetId) return agentLifecycleError(404, "DOCUMENT_NOT_FOUND", "There is no open Mauth document to close.");
      let target = currentDocumentTabsSnapshot().find((tab) => tab.id === targetId);
      if (!target) return agentLifecycleError(404, "DOCUMENT_NOT_FOUND", `Open document tab not found: ${targetId}`);
      if (fileOperationBusy) return agentLifecycleError(409, "DOCUMENT_CHANGED", "Wait for the file operation to finish, then retry.");
      // Only saving needs the live editor. Refusing a dirty close or closing
      // a clean background document must not change the teacher's selection.
      if (target.dirty && target.filePath && policy === "save" && target.id !== documentTabsController.activeTabIdRef.current) {
        await activateDocumentTab(target.id);
        await afterEditorStateSettles();
        target = currentDocumentTabsSnapshot().find((tab) => tab.id === targetId);
        if (!target || documentTabsController.activeTabIdRef.current !== targetId) {
          return agentLifecycleError(409, "DOCUMENT_CHANGED", "The active tab changed. Check the open documents and retry.");
        }
      }
      if (target.dirty && policy === "require-clean") {
        return agentLifecycleError(409, "UNSAVED_CHANGES", "The document has unsaved changes; use policy save or discard explicitly.", {
          documentId: target.id,
          path: target.filePath,
        });
      }
      if (target.dirty && policy === "save") {
        if (!target.filePath) {
          return agentLifecycleError(
            409,
            "UNSAVED_CHANGES",
            "This is an unsaved draft. Save it from the app or create a saved document before closing it through MCP.",
            { documentId: target.id },
          );
        }
        try {
          const fingerprint = currentEditorDocumentFingerprint();
          await saveActiveDocumentFile(target.filePath, target.title);
          if (
            documentTabsController.activeTabIdRef.current !== targetId ||
            activeProjectFilePathRef.current !== target.filePath ||
            lastProjectSaveFingerprintRef.current !== fingerprint ||
            currentEditorDocumentFingerprint() !== fingerprint
          ) {
            return agentLifecycleError(409, "DOCUMENT_CHANGED", "The document changed while saving. The tab has not been closed.");
          }
        } catch (error) {
          return agentLifecycleError(409, "SAVE_CONFLICT", error instanceof Error ? error.message : "The document could not be saved.", {
            documentId: target.id,
            path: target.filePath,
          });
        }
      }
      await removeDocumentTabWithoutPrompt(target.id);
      await afterEditorStateSettles();
      return {
        status: 200,
        body: {
          success: true,
          closedDocumentId: target.id,
          policy,
          activeDocumentId: documentTabsController.activeTabIdRef.current,
          openDocuments: currentAgentOpenDocuments(),
        },
      };
    },
  };

  useEditorAgentBridgeController({
    enabled: editorReady,
    activeProject,
    activeProjectFilePathRef,
    activeProjectFileRevisionRef,
    lastProjectSaveFingerprintRef,
    logosRef,
    questionsRef,
    frontMatterRef,
    fileOperationBusy,
    hasRevisionIssue: Boolean(activeProjectRevisionIssue),
    autosaveStatus: draftAutosaveStatus,
    autosaveMessage: draftAutosaveMessage,
    previewWarnings: previewReadinessController.warnings,
    currentDocument: currentEditorDocument,
    previewActions: previewEditorDocumentActions,
    applyActionsWithoutCommit: evaluateEditorDocumentActions,
    commitDocument: setEditorDocumentWithHistory,
    writeEditorDocumentToProjectFile,
    currentProjectFileName,
    activeDocumentId: () => documentTabsController.activeTabIdRef.current,
    openDocuments: () => {
      return currentAgentOpenDocuments();
    },
    activateDocument: async (documentId) => {
      if (!documentTabsController.tabsRef.current.some((tab) => tab.id === documentId)) return false;
      await activateDocumentTab(documentId);
      return true;
    },
    documentLifecycle: agentDocumentLifecycle,
    pdfExport: pdfExportController.exportPdf,
    pdfRead: pdfExportController.readPdf,
  });

  function isActiveEditorAnchor(anchor: string) {
    return anchor === activeTocItemId;
  }

  const nestedEditorDragController = useNestedEditorDragController({
    questionsRef,
    editorPaneRef,
    isNotesTemplate,
    showEditor,
    ...nestedEditorDragState,
    clearQuestionPageBreakDrag,
    applyEditorAction,
    applyEditorActions,
    selectContextAnchor,
  });
  const { readSubsectionDrag, moveSubsectionByKeyboard, setEditorPageBreak, editorPageBreakDestinationHasBreak } =
    nestedEditorDragController;

  const contentMutationController = createEditorContentMutationActions({
    questions,
    activeAnchor: activeTocItemId,
    createId: id,
    insertedBlockVisibilityForKind: solutionInsertedBlockVisibilityForKind,
    contentBlockForKind,
    diagramBlockForType,
    applyAction: applyEditorAction,
    activateAnchor: activateEditorAnchor,
    revealAnchor: revealEditorAnchor,
    editorPageBreakDestinationHasBreak,
    setEditorPageBreak,
  });
  const { updatePreviewGraphConfig, removeQuestionBlock, removePart, removeSubpart, removePartBlock, removeSubpartBlock } =
    contentMutationController;
  const handlePreviewGraphConfigChange = useStableEvent(updatePreviewGraphConfig);
  const selectedInvestigationDiagram = selectedInvestigationDiagramFromAnchor(frontMatter.investigation, activeTocItemId);
  const selectedWorkspaceBlock = selectedInvestigationDiagram ?? editorSelectionController.selectedEditorBlock;
  const inspectorPresentation = editorWorkspaceInspectorPresentation(showInspectorPane, Boolean(selectedWorkspaceBlock));
  const selectionInspectorVisible = inspectorPresentation.showSelection;
  const activeWorkspaceStyle = editorWorkspaceGridStyle(paneMode, inspectorPresentation.showPane);
  const workspaceContentMutationController = {
    ...contentMutationController,
    updateSelectedBlock: (selection: SelectedEditorBlock, patch: Parameters<typeof contentMutationController.updateSelectedBlock>[1]) => {
      if (selection.scope.kind === "investigationDiagram") {
        frontMatterLogoActions.updateFrontMatter({
          investigation: updateInvestigationDiagramFromInspector(frontMatterRef.current.investigation, selection, patch),
        });
        return;
      }
      contentMutationController.updateSelectedBlock(selection, patch);
    },
  };

  const questionPageBreakDragController = useQuestionPageBreakDragController({
    questions,
    pageBreakQuestionIds,
    draggedQuestionId,
    setDraggedQuestionId,
    dragOverQuestion,
    setDragOverQuestion,
    draggedPageBreakQuestionId,
    setDraggedPageBreakQuestionId,
    dragOverPageBreak,
    setDragOverPageBreak,
    applyEditorAction,
    setQuestionsWithHistory,
    readSubsectionDrag,
    dragPlacementFromEvent,
    setModuleDragImage: setEditorDragImage,
    clearNestedEditorDrag,
    selectQuestionInEditor,
    setActiveTocItemId,
    setActiveRailItemId,
    queueDocumentJump,
    clearPendingDocumentJumps,
  });
  const { moveQuestionByKeyboard } = questionPageBreakDragController;

  // A cached snapshot can precede the disk draft and tab list. Never let
  // the user edit a document that is about to be replaced by recovery.
  if (!editorReady) {
    return (
      <RecoveryStart
        blocked={recoveryMode === "blocked"}
        onRetry={() => {
          startupSession.current = null;
          setStorageHydrated(false);
          setRecoveryMode("disk");
          setRecoveryAttempt((previous) => previous + 1);
        }}
        onContinue={() => setRecoveryMode("browser")}
      />
    );
  }

  return (
    <>
      {failedDocumentOpens[0] ? (
        <DocumentOpenErrorDialog
          key={failedDocumentOpens[0].path}
          request={failedDocumentOpens[0]}
          onRetry={() =>
            failedDocumentOpens[0].external
              ? openExternalProjectDocument(failedDocumentOpens[0].path)
              : openProjectFile(failedDocumentOpens[0].path)
          }
          onDismiss={() => setFailedDocumentOpens((previous) => previous.filter((item) => item.path !== failedDocumentOpens[0].path))}
        />
      ) : null}
      <div className="app-shell min-h-screen bg-background text-foreground">
        <AppHeaderWorkspace
          pane={{ paneMode, showInspectorPane, ...editorNavigationController }}
          document={{
            editorDocumentOpen,
            ...projectFileStatusController,
            ...documentSessionController,
            ...projectFilesController,
            documentTabs: visibleDocumentTabs,
            activeDocumentTabId: documentTabsController.activeTabId,
            activateDocumentTab: (tabId) => void activateDocumentTab(tabId),
            closeDocumentTab: (tabId) => void closeDocumentTab(tabId),
            reorderDocumentTab: documentTabsController.reorderTab,
            closeCurrentDocument: closeCurrentDocumentTab,
          }}
          systemStatus={{ ...systemStatusController, openPanel: () => setSystemStatusPanelOpen(true) }}
          theme={themeController}
          solutions={{ ...solutionModeController, ...solutionValidationController }}
          printDocument={printDocument}
          history={editorDocumentStateController}
        />

        <main className="app-main grid h-[calc(100vh-4rem)] min-h-0 bg-background" style={editorDocumentOpen ? appShellStyle : undefined}>
          {editorDocumentOpen ? (
            <>
              <DocumentNavigationWorkspace
                open={tocOpen}
                items={documentTocItems}
                activeRailItemId={activeRailItemId}
                activeTocItemId={activeTocItemId}
                pageBreakQuestionIds={pageBreakQuestionIds}
                isNotesTemplate={isNotesTemplate}
                isStandardTestTemplate={frontMatter.titlePageTemplate === "standard"}
                isInvestigationTemplate={frontMatter.titlePageTemplate === "investigation"}
                dragState={questionPageBreakDragState}
                navigation={{
                  ...editorNavigationController,
                  jumpToTocItem: (item) => {
                    if (documentNavigationShowsTeacherRubric(frontMatter.titlePageTemplate === "investigation", item)) {
                      setShowSolutions(true);
                    }
                    editorNavigationController.jumpToTocItem(item);
                  },
                }}
                questionLifecycle={questionLifecycleController}
                sectionHeadingLifecycle={sectionHeadingLifecycleController}
                investigationLifecycle={investigationNavigationLifecycle}
                formulaSheetLifecycle={formulaSheetNavigationLifecycle}
                questionPageBreakDrag={questionPageBreakDragController}
                onOpenChange={setTocOpen}
                onContextMenu={openContextMenu}
              />
              <DocumentEditorWorkspaceBindings
                layout={{
                  style: activeWorkspaceStyle,
                  paneMode,
                  showEditor,
                  showInspectorPane,
                  showPreview,
                  editorPaneRef,
                  previewPaneRef,
                }}
                document={{ frontMatter, questions, sectionHeadings, documentFlow, logos, totalMarks }}
                selection={{
                  ...editorSelectionController,
                  activeTocItemId,
                  activePreviewAnchor,
                  isActiveEditorAnchor,
                  selectedEditorBlock: selectedWorkspaceBlock,
                  selectionInspectorVisible,
                }}
                solutions={{ ...solutionModeController, ...solutionSurfaceCopyController, ...solutionSlotController }}
                solutionValidation={solutionValidationController}
                navigation={editorNavigationController}
                contextMenu={contextMenuController}
                drag={nestedEditorDragController}
                mutations={workspaceContentMutationController}
                questionLifecycle={questionLifecycleController}
                sectionHeadings={sectionHeadingLifecycleController}
                frontMatterActions={frontMatterLogoActions}
                conflict={{ ...projectFileStatusController, ...documentSessionController }}
                factories={{
                  contentBlockForKind,
                  diagramBlockForType,
                  createTextBlock: textBlock,
                  confirmDiagramTypeChange: mauthDialogs.confirm,
                  diagramTypePatch,
                  updateGraphConfig,
                  withGraphDefaults,
                }}
                previewDocument={{
                  frontMatter: previewFrontMatter,
                  logos: previewLogos,
                  totalMarks: previewTotalMarks,
                  questions: previewQuestions,
                  sectionHeadings: previewSectionHeadings,
                  documentFlow: previewDocumentFlow,
                  normalizeDocumentFlow,
                  formattingConfig: previewFormattingConfig,
                  scale: previewLayoutScale,
                  showSolutions: previewShowSolutions,
                  onGraphConfigChange: handlePreviewGraphConfigChange,
                  onInvestigationGraphConfigChange: (anchor, graphConfig) => {
                    const selection = selectedInvestigationDiagramFromAnchor(frontMatterRef.current.investigation, anchor);
                    if (selection) workspaceContentMutationController.updateSelectedBlock(selection, { graphConfig });
                  },
                  onPaginationReport: previewReadinessController.onPaginationReport,
                }}
              />
            </>
          ) : (
            <EmptyDocumentStart onNewDocument={startNewTest} onOpenFiles={openFileManager} />
          )}
        </main>
      </div>
      <AppOverlayWorkspace
        files={{
          ...projectFilesController,
          ...projectFileManagementController,
          startNewTest,
          openProjectFile: openProjectFileInTab,
          openProjectFilePaths: visibleDocumentTabs
            .filter(
              (tab) =>
                (tab.project?.documentsPath ?? tab.project?.id) === (activeProject?.documentsPath ?? activeProject?.id) && tab.filePath,
            )
            .map((tab) => tab.filePath!),
          buildVersionPreview: projectFileVersionPreview,
        }}
        dialogNode={mauthDialogs.dialogNode}
        newDocument={{
          open: newTestDialogOpen,
          setOpen: setNewTestDialogOpen,
          create: createNewTestFromTemplateInTab,
        }}
        systemStatus={{
          ...systemStatusController,
          open: systemStatusPanelOpen,
          setOpen: setSystemStatusPanelOpen,
          onOpenAgentSetup: window.mauthDesktop ? openAgentSetup : undefined,
          activeProject,
          editorDocumentOpen,
          currentFileName: currentProjectFileName,
          activeProjectPathLabel,
          activeProjectFileRevision,
          headerStorageStatus,
          draftAutosaveStatus,
          draftAutosaveMessage,
          previewReadinessReport: previewReadinessController.activeReport,
          previewReadinessWarningCount: previewReadinessController.activeWarnings.length,
        }}
        solutionValidation={solutionValidationController}
        actionProposal={actionProposalController}
        contextMenu={contextMenuController}
        print={{
          mounted: printPreviewMounted || Boolean(pdfExportController.preview),
          editorDocumentOpen: editorDocumentOpen || Boolean(pdfExportController.preview),
          preview: pdfExportController.preview ?? {
            frontMatter,
            logos,
            totalMarks,
            questions,
            sectionHeadings,
            documentFlow,
            normalizeDocumentFlow,
            formattingConfig,
            scale: 1,
            showSolutions: effectiveShowSolutions,
          },
        }}
      />
      {agentSetupOpen ? <AgentSetupPanel onClose={() => setAgentSetupOpen(false)} /> : null}
    </>
  );
}
