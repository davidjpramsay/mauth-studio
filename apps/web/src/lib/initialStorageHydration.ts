import type { ProjectSummary } from "@mauth-studio/shared";

export interface DiskStoragePayload<TLegacySavedTest, TLogo, TAutosave> {
  legacySavedTests: TLegacySavedTest[];
  logos: TLogo[];
  autosave: TAutosave | null;
}

export type InitialStorageHydrationDraftStatus = "ready" | "unavailable";
export type InitialStorageHydrationConflict = Record<string, unknown>;

export interface InitialStorageAutosaveResolution<TAutosave, TConflict = InitialStorageHydrationConflict> {
  snapshot: TAutosave;
  project: ProjectSummary | null;
  cleanFingerprint: string | null;
  conflict: TConflict | null;
}

export interface InitialStorageHydrationRuntime<TLegacySavedTest, TLogo, TAutosave, TConflict = InitialStorageHydrationConflict> {
  loadDiskStorage: () => Promise<DiskStoragePayload<TLegacySavedTest, TLogo, TAutosave>>;
  fallbackLegacySavedTests: TLegacySavedTest[];
  currentLogos: () => TLogo[];
  starterLogos: TLogo[];
  legacySavedTestLogo: (savedTest: TLegacySavedTest) => TLogo | null | undefined;
  shouldSeedStarterLogos: () => boolean;
  mergeLegacySavedTests: (diskLegacySavedTests: TLegacySavedTest[], fallbackLegacySavedTests: TLegacySavedTest[]) => TLegacySavedTest[];
  buildMergedLogos: (args: {
    diskLogos: TLogo[];
    localLogos: TLogo[];
    starterLogos: TLogo[];
    legacySavedTestLogos: Array<TLogo | null | undefined>;
  }) => TLogo[];
  persistMergedStorage: (legacySavedTests: TLegacySavedTest[], logos: TLogo[]) => void;
  saveLogoToDisk: (logo: TLogo) => Promise<unknown>;
  logoId?: (logo: TLogo) => string | undefined;
  deleteLogoFromDisk?: (logoId: string) => Promise<unknown>;
  loadBrowserAutosave: () => TAutosave | null;
  isClosedAutosave: (autosave: TAutosave) => boolean;
  clearAutosaveProjectFile: (autosave: TAutosave) => TAutosave;
  autosaveProjectFileRevision: (autosave: TAutosave) => { filePath?: string; revision?: number };
  resolveAutosaveAgainstProjectFile: (autosave: TAutosave) => Promise<InitialStorageAutosaveResolution<TAutosave, TConflict>>;
  restoreAutosave: (args: {
    autosave: TAutosave;
    project: ProjectSummary | null;
    cleanFingerprint: string | null;
    conflict: TConflict | null;
  }) => void;
  setStorageHydrated: (hydrated: boolean) => void;
  onStorageReadFailure?: () => void;
  setDraftAutosaveStatus: (status: InitialStorageHydrationDraftStatus) => void;
  setDraftAutosaveMessage: (message: string) => void;
  isCancelled?: () => boolean;
}

function cancelled(runtime: Pick<InitialStorageHydrationRuntime<unknown, unknown, unknown, unknown>, "isCancelled">) {
  return runtime.isCancelled?.() === true;
}

export async function hydrateInitialStorage<TLegacySavedTest, TLogo, TAutosave, TConflict = InitialStorageHydrationConflict>(
  runtime: InitialStorageHydrationRuntime<TLegacySavedTest, TLogo, TAutosave, TConflict>,
) {
  let recoverableAutosave: TAutosave | null = null;
  let autosaveRestored = false;

  try {
    const diskStorage = await runtime.loadDiskStorage();
    if (cancelled(runtime)) return;

    // Desktop localhost ports change between launches. Their browser storage
    // can therefore belong to an older runtime, while disk autosave is stable.
    recoverableAutosave = diskStorage.autosave ?? runtime.loadBrowserAutosave();

    const mergedLegacySavedTests = runtime.mergeLegacySavedTests(diskStorage.legacySavedTests, runtime.fallbackLegacySavedTests);
    const localLogos = runtime.currentLogos().length ? runtime.currentLogos() : runtime.starterLogos;
    const legacySavedTestLogos = mergedLegacySavedTests.map(runtime.legacySavedTestLogo);
    const mergedLogos = runtime.buildMergedLogos({
      diskLogos: diskStorage.logos,
      localLogos,
      starterLogos: runtime.shouldSeedStarterLogos() ? runtime.starterLogos : [],
      legacySavedTestLogos,
    });
    runtime.persistMergedStorage(mergedLegacySavedTests, mergedLogos);
    const logoStorageUpdates = mergedLogos.map((logo) => runtime.saveLogoToDisk(logo));
    if (runtime.logoId && runtime.deleteLogoFromDisk) {
      const retainedLogoIds = new Set(mergedLogos.map(runtime.logoId).filter((logoId): logoId is string => Boolean(logoId)));
      for (const diskLogo of diskStorage.logos) {
        const logoId = runtime.logoId(diskLogo);
        if (logoId && !retainedLogoIds.has(logoId)) logoStorageUpdates.push(runtime.deleteLogoFromDisk(logoId));
      }
    }
    void Promise.allSettled(logoStorageUpdates).catch(() => undefined);

    let autosave = recoverableAutosave;
    let autosaveProject: ProjectSummary | null = null;
    let autosaveCleanFingerprint: string | null = null;
    let autosaveConflict: TConflict | null = null;
    let projectFileUnavailable = false;
    if (autosave && runtime.isClosedAutosave(autosave)) {
      autosave = runtime.clearAutosaveProjectFile(autosave);
    } else if (autosave) {
      const autosaveRevision = runtime.autosaveProjectFileRevision(autosave);
      if (autosaveRevision.filePath && typeof autosaveRevision.revision === "number") {
        try {
          const resolvedAutosave = await runtime.resolveAutosaveAgainstProjectFile(autosave);
          if (cancelled(runtime)) return;
          autosave = resolvedAutosave.snapshot;
          autosaveProject = resolvedAutosave.project;
          autosaveCleanFingerprint = resolvedAutosave.cleanFingerprint;
          autosaveConflict = resolvedAutosave.conflict;
        } catch {
          if (cancelled(runtime)) return;
          projectFileUnavailable = true;
        }
      }
    }

    if (autosave) {
      runtime.restoreAutosave({
        autosave,
        project: autosaveProject,
        cleanFingerprint: autosaveCleanFingerprint,
        conflict: autosaveConflict,
      });
      autosaveRestored = true;
    }

    runtime.setDraftAutosaveStatus(projectFileUnavailable ? "unavailable" : "ready");
    runtime.setDraftAutosaveMessage(
      projectFileUnavailable ? "Saved file unavailable: recovered draft without overwriting it" : "Draft autosave ready",
    );
  } catch {
    if (cancelled(runtime)) return;
    runtime.onStorageReadFailure?.();
    if (!autosaveRestored) {
      const browserAutosave = recoverableAutosave ?? runtime.loadBrowserAutosave();
      if (browserAutosave) {
        const autosave = runtime.isClosedAutosave(browserAutosave) ? runtime.clearAutosaveProjectFile(browserAutosave) : browserAutosave;
        runtime.restoreAutosave({ autosave, project: null, cleanFingerprint: null, conflict: null });
      }
    }
    runtime.setDraftAutosaveStatus("unavailable");
    runtime.setDraftAutosaveMessage("API unavailable: using browser backup only");
  } finally {
    if (!cancelled(runtime)) runtime.setStorageHydrated(true);
  }
}
