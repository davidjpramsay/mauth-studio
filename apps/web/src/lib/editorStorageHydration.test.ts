import assert from "node:assert/strict";
import test from "node:test";

import { type AutosavedEditorSnapshot, type SavedTest } from "./editorAppPersistence.ts";
import { normalizePersistedEditorDocumentTabsSession } from "./editorDocumentTabPersistence.ts";
import { DEFAULT_FORMATTING_CONFIG } from "./editorFormattingConfig.ts";
import { DEFAULT_FRONT_MATTER } from "./frontMatterConfig.ts";
import { STARTER_LOGOS, type LogoAsset } from "./logoLibrary.ts";
import {
  autosaveProjectFileIdentity,
  autosaveSnapshotFromSavedTest,
  autosaveWithoutProjectFile,
  mergedEditorStorageLogos,
  recoverEditorDraft,
} from "./editorStorageHydration.ts";

const customLogo: LogoAsset = {
  id: "custom",
  name: "Custom School",
  src: "data:image/png;base64,custom",
};

const legacyLogo: LogoAsset = {
  id: "legacy",
  name: "Legacy School",
  src: "data:image/png;base64,legacy",
};

function savedTest(): SavedTest {
  return {
    id: "saved-test",
    name: "Saved Test",
    frontMatter: DEFAULT_FRONT_MATTER,
    questions: [],
    sectionHeadings: [],
    documentFlow: [],
    formattingConfig: DEFAULT_FORMATTING_CONFIG,
    logo: customLogo,
    createdAt: "2026-07-10T00:00:00.000Z",
    updatedAt: "2026-07-10T01:00:00.000Z",
  };
}

test("mergedEditorStorageLogos preserves disk authority and appends missing fallback assets", () => {
  const diskLogo = { ...customLogo, name: "Disk Custom School" };
  const merged = mergedEditorStorageLogos({
    diskLogos: [diskLogo],
    localLogos: [customLogo],
    starterLogos: [STARTER_LOGOS[0]],
    legacySavedTestLogos: [legacyLogo, diskLogo],
  });

  assert.deepEqual(
    merged.map((logo) => [logo.id, logo.name]),
    [
      [diskLogo.id, diskLogo.name],
      [STARTER_LOGOS[0].id, STARTER_LOGOS[0].name],
      [legacyLogo.id, legacyLogo.name],
    ],
  );
});

test("mergedEditorStorageLogos falls back to the local library when disk is empty", () => {
  assert.deepEqual(
    mergedEditorStorageLogos({
      diskLogos: [],
      localLogos: [customLogo],
      starterLogos: [],
      legacySavedTestLogos: [],
    }),
    [customLogo],
  );
});

test("mergedEditorStorageLogos removes a legacy logo-only copy when the named image is already stored", () => {
  const src = "data:image/png;base64,grace";
  const merged = mergedEditorStorageLogos({
    diskLogos: [
      { id: "grace", name: "Grace", schoolName: "GRACE\nCHRISTIAN SCHOOL", src },
      { id: "grace-copy", name: "Grace Logo Only", src },
    ],
    localLogos: [],
    starterLogos: [],
    legacySavedTestLogos: [],
  });

  assert.deepEqual(merged, [
    {
      id: "grace",
      name: "Grace Christian College",
      schoolName: "GRACE\nCHRISTIAN COLLEGE",
      src,
    },
  ]);
});

test("autosaveSnapshotFromSavedTest carries saved content and project identity", () => {
  const source = savedTest();
  const snapshot = autosaveSnapshotFromSavedTest(source, "tests/saved.test.json", 7);

  assert.equal(snapshot.frontMatter, source.frontMatter);
  assert.equal(snapshot.logo, customLogo);
  assert.equal(snapshot.activeProjectFilePath, "tests/saved.test.json");
  assert.equal(snapshot.activeProjectFileRevision, 7);
  assert.equal(snapshot.updatedAt, source.updatedAt);
});

test("autosave identity helpers read and clear project file state", () => {
  const snapshot: AutosavedEditorSnapshot = autosaveSnapshotFromSavedTest(savedTest(), "tests/saved.test.json", 7);
  assert.deepEqual(autosaveProjectFileIdentity(snapshot), {
    filePath: "tests/saved.test.json",
    revision: 7,
  });

  const cleared = autosaveWithoutProjectFile(snapshot);
  assert.deepEqual(autosaveProjectFileIdentity(cleared), { filePath: undefined, revision: undefined });
  assert.equal(cleared.frontMatter, snapshot.frontMatter);
});

test("draft and tab capture times, not request completion times, decide interrupted recovery", () => {
  const earlier = "2026-12-12T14:10:05.000Z";
  const later = "2026-12-12T14:10:06.000Z";
  const draft = { ...savedTest(), activeTabId: "one", capturedAt: earlier, updatedAt: later };
  const document = { ...savedTest(), frontMatter: { ...DEFAULT_FRONT_MATTER, assessmentTitle: "Last edit" } };
  const session = normalizePersistedEditorDocumentTabsSession(
    { activeTabId: "one", tabs: [{ id: "one", title: "Test", updatedAt: later, document }], updatedAt: later },
    () => document,
  );
  assert.equal(recoverEditorDraft(draft, session)?.frontMatter.assessmentTitle, "Last edit");
  assert.equal(recoverEditorDraft(null, session)?.frontMatter.assessmentTitle, "Last edit");
  assert.equal(recoverEditorDraft({ ...draft, capturedAt: later }, session)?.frontMatter, draft.frontMatter);
  assert.equal(recoverEditorDraft({ ...draft, capturedAt: "invalid" }, session)?.frontMatter, draft.frontMatter);
  assert.equal(recoverEditorDraft({ ...draft, activeTabId: "two" }, session)?.frontMatter, draft.frontMatter);
});

test("a newer tab with the same filename in a different folder is not a newer draft", () => {
  const owner = { id: "local-project", name: "School", documentsPath: "/One", metadata: {} };
  const draft = { ...autosaveSnapshotFromSavedTest(savedTest(), "tests/Test.mauth", 3), activeProject: owner };
  const document = { ...savedTest(), frontMatter: { ...DEFAULT_FRONT_MATTER, assessmentTitle: "Other school" } };
  const tab = {
    id: "two",
    title: "Test",
    filePath: "tests/Test.mauth",
    revision: 3,
    updatedAt: "2026-12-12T14:10:06.000Z",
    project: { ...owner, documentsPath: "/Two" },
    document,
  };
  const session = normalizePersistedEditorDocumentTabsSession({ activeTabId: tab.id, tabs: [tab] }, () => document);
  assert.equal(recoverEditorDraft(draft, session), draft);
});
