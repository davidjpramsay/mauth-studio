/// <reference types="vite/client" />

declare const __MAUTH_WEB_BUILD_ID__: string;
declare const __MAUTH_WEB_VERSION__: string;

interface Window {
  mauthDesktop?: {
    exportPdf?: (payload: {
      title: string;
    }) => Promise<{ id: string; path: string; filename: string; mimeType: string; bytes: number; sha256: string }>;
    readPdf?: (id: string) => Promise<{ id: string; filename: string; mimeType: string; blob: string }>;
    openDocuments?: () => Promise<boolean>;
    chooseDocumentSavePath?: (defaultPath: string) => Promise<string | null>;
    revealDocument?: (filePath: string) => Promise<void>;
    rememberDocument?: (filePath: string) => Promise<void>;
    onFileCommand?: (listener: (command: string) => void) => () => void;
    getAgentConnectorInfo: () => Promise<MauthAgentConnectorInfo>;
    chooseDocumentsFolder: () => Promise<MauthDocumentsFolderSelection>;
    requestWindowClose: () => Promise<boolean>;
    onOpenAgentSetup: (listener: () => void) => () => void;
    onOpenSystemStatus: (listener: () => void) => () => void;
    onOpenSolutionValidation: (listener: () => void) => () => void;
    onCloseActiveDocument: (listener: () => void) => () => void;
    onOpenDocument: (listener: (filePath: string) => void) => () => void;
    onToggleTheme: (listener: () => void) => () => void;
  };
}

type MauthAssistant = "codex" | "claudeCode" | "claudeDesktop";

type MauthAssistantStatus =
  | { state: "not-found" }
  | { state: "not-configured"; manual?: boolean }
  | { state: "ready" }
  | {
      state: "not-ready";
      reason: "missing" | "path" | "arguments" | "disabled" | "invalid" | "unreadable" | "overrides" | "restricted" | "check";
    };

interface MauthAgentConnectorInfo {
  assistants: Record<MauthAssistant, MauthAssistantStatus> | null;
  available: boolean;
  bundled: boolean;
  version: string;
  connectorPath: string | null;
  launchCommand: string;
  launchArgs: string[];
  codexSetupCommand: string;
  codexConfiguration: string;
  claudeCodeSetupCommand: string;
  claudeDesktopConfiguration: string;
  doctorCommand: string;
}

interface MauthDocumentsFolderSelection {
  cancelled: boolean;
  path: string | null;
}

declare module "*.css";

declare module "plotly.js-dist-min" {
  const Plotly: {
    newPlot: (element: HTMLElement, data: unknown[], layout: Record<string, unknown>, config?: Record<string, unknown>) => Promise<unknown>;
    react: (element: HTMLElement, data: unknown[], layout: Record<string, unknown>, config?: Record<string, unknown>) => Promise<unknown>;
    purge: (element: HTMLElement) => void;
    Plots?: {
      resize: (element: HTMLElement) => void;
    };
  };
  export default Plotly;
}
