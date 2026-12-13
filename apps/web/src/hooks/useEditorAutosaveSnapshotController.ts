import { useCallback, type MutableRefObject } from "react";
import type { ProjectSummary } from "@mauth-studio/shared";

import { buildEditorAutosaveSnapshot, type EditorAutosaveSnapshot } from "@/lib/editorSessionSnapshots";

interface UseEditorAutosaveSnapshotControllerOptions<TFrontMatter, TQuestion, TSectionHeading, TDocumentFlow, TFormatting, TLogo> {
  frontMatterRef: MutableRefObject<TFrontMatter>;
  questionsRef: MutableRefObject<TQuestion[]>;
  sectionHeadingsRef: MutableRefObject<TSectionHeading[]>;
  documentFlowRef: MutableRefObject<TDocumentFlow[]>;
  formattingConfigRef: MutableRefObject<TFormatting>;
  logosRef: MutableRefObject<TLogo[]>;
  activeProject: ProjectSummary | null;
  activeProjectFilePathRef: MutableRefObject<string | null>;
  activeProjectFileRevisionRef: MutableRefObject<number | null>;
  editorDocumentOpenRef: MutableRefObject<boolean>;
  selectLogo: (logos: TLogo[], frontMatter: TFrontMatter) => TLogo | undefined;
}

export function useEditorAutosaveSnapshotController<TFrontMatter, TQuestion, TSectionHeading, TDocumentFlow, TFormatting, TLogo>({
  frontMatterRef,
  questionsRef,
  sectionHeadingsRef,
  documentFlowRef,
  formattingConfigRef,
  logosRef,
  activeProject,
  activeProjectFilePathRef,
  activeProjectFileRevisionRef,
  editorDocumentOpenRef,
  selectLogo,
}: UseEditorAutosaveSnapshotControllerOptions<TFrontMatter, TQuestion, TSectionHeading, TDocumentFlow, TFormatting, TLogo>) {
  return useCallback(
    (): EditorAutosaveSnapshot<TFrontMatter, TQuestion, TSectionHeading, TDocumentFlow, TFormatting, TLogo> =>
      buildEditorAutosaveSnapshot({
        document: {
          frontMatter: frontMatterRef.current,
          questions: questionsRef.current,
          sectionHeadings: sectionHeadingsRef.current,
          documentFlow: documentFlowRef.current,
          formattingConfig: formattingConfigRef.current,
          logo: selectLogo(logosRef.current, frontMatterRef.current),
        },
        file: {
          activeProject,
          activeProjectFilePath: activeProjectFilePathRef.current,
          activeProjectFileRevision: activeProjectFileRevisionRef.current,
          documentOpen: editorDocumentOpenRef.current,
        },
      }),
    [
      activeProject,
      activeProjectFilePathRef,
      activeProjectFileRevisionRef,
      documentFlowRef,
      editorDocumentOpenRef,
      formattingConfigRef,
      frontMatterRef,
      logosRef,
      questionsRef,
      sectionHeadingsRef,
      selectLogo,
    ],
  );
}
