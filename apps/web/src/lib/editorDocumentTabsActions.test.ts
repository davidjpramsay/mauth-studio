import assert from "node:assert/strict";
import test from "node:test";

import {
  availableDocumentTabId,
  documentTabFolderHints,
  documentTabIdentity,
  documentTabsPersistencePlan,
  hydratedDocumentTabId,
  nextActiveDocumentTabId,
  documentTabDropPlacement,
  persistedDocumentTabsSession,
  reorderDocumentTabs,
  savedDocumentTabId,
  settledDocumentTab,
  upsertDocumentTab,
  type EditorDocumentTab,
} from "./editorDocumentTabs.ts";

function tab(id: string, filePath: string | null = null): EditorDocumentTab {
  return {
    id,
    title: id,
    project: null,
    filePath,
    revision: null,
    document: {
      frontMatter: {},
      questions: [],
      sectionHeadings: [],
      documentFlow: [],
      formattingConfig: {},
    } as EditorDocumentTab["document"],
    history: { undo: [], redo: [] },
    navigation: { activeQuestionId: "", activeTocItemId: "front-matter", activeRailItemId: "front-matter" },
    lastSaveFingerprint: null,
    cleanUnsavedFingerprint: null,
    conflict: null,
    saveStatus: "saved",
    statusMessage: "Saved",
    statusTitle: "Saved",
    dirty: false,
    updatedAt: "2026-07-28T00:00:00.000Z",
  };
}

test("background and restored tabs do not inherit a pending operation on another file", () => {
  const filePath = "tests/Exam.mauth";
  const busy: EditorDocumentTab = {
    ...tab("exam", filePath),
    revision: 3,
    saveStatus: "saving",
    statusTitle: "Opening another file",
    statusMessage: "Opening another file",
  };
  const saved = settledDocumentTab(busy);
  assert.equal(saved.saveStatus, "saved");
  assert.equal(saved.statusMessage, "Saved to file");
  assert.equal(saved.statusTitle, filePath + "\nSaved to file");
  assert.equal(saved.history, busy.history);
  assert.equal(settledDocumentTab({ ...busy, dirty: true, saveStatus: "loading" }).saveStatus, "dirty");
  assert.equal(settledDocumentTab({ ...busy, filePath: null, dirty: true }).saveStatus, "draft");
  assert.equal(settledDocumentTab({ ...busy, revision: null }).saveStatus, "conflict");
  const conflict = { filePath, message: "Changed on disk", localRevision: 3 };
  assert.equal(settledDocumentTab({ ...busy, dirty: true, conflict }).statusMessage, conflict.message);
  const unavailable = { ...busy, saveStatus: "unavailable" as const };
  assert.equal(settledDocumentTab(unavailable), unavailable);
  assert.equal(persistedDocumentTabsSession([busy], busy.id).tabs[0]?.saveStatus, "saved");
  assert.equal(busy.saveStatus, "saving");
});

test("saved tab identities are stable by project and path", () => {
  assert.equal(savedDocumentTabId("project-1", "tests/Exam.mauth"), "file:project-1:tests/Exam.mauth");
  assert.equal(documentTabIdentity(tab("other", "tests/Exam.mauth")), "file:default:tests/Exam.mauth");
});

test("only duplicate tab titles need a folder cue, even in equally named subfolders", () => {
  const first = { ...tab("one", "tests/SchoolOne/Tests/Exam.mauth"), title: "Exam" };
  const second = { ...tab("two", "tests/SchoolTwo/Tests/Exam.mauth"), title: "Exam" };
  assert.deepEqual(
    [...documentTabFolderHints([first, second, tab("Other", "tests/Other.mauth")])],
    [
      ["one", "SchoolOne"],
      ["two", "SchoolTwo"],
    ],
  );
});

test("upsert replaces the same saved document without duplicating its tab", () => {
  const first = tab("old-id", "tests/Exam.mauth");
  const replacement = { ...tab("new-id", "tests/Exam.mauth"), title: "Updated" };
  const result = upsertDocumentTab([first, tab("draft")], replacement);

  assert.equal(result.length, 2);
  assert.equal(result[0]?.title, "Updated");
});

test("reopening a path freed by Save As never replaces its former tab", () => {
  const preferred = savedDocumentTabId("/folder", "Exam.mauth");
  const copy = { ...tab(preferred, "Copy.mauth"), dirty: true };
  const reopened = availableDocumentTabId([copy], preferred, () => "reopened");
  assert.equal(reopened, "draft:reopened");
  assert.equal(
    hydratedDocumentTabId(persistedDocumentTabsSession([copy], copy.id), {
      documentsPath: "/folder",
      filePath: "Exam.mauth",
      createDraftId: () => "reopened",
    }),
    reopened,
  );
  assert.deepEqual(upsertDocumentTab([copy], tab(reopened, "Exam.mauth")), [copy, tab(reopened, "Exam.mauth")]);
});

test("restoring over a saved session keeps tab order, folder and the more recent active draft", () => {
  const first = { ...tab("first", "Exam.mauth"), project: { id: "local-project", name: "Year 10", documentsPath: "/10", metadata: {} } };
  const second = { ...tab("second", "Exam.mauth"), project: { ...first.project, name: "Year 11", documentsPath: "/11" } };
  const tabs = [first, second, tab("third")];
  const session = persistedDocumentTabsSession(tabs, second.id);
  const id = hydratedDocumentTabId(session, { filePath: "Exam.mauth" });
  assert.equal(id, second.id);
  const fresh = { ...tab(id, "Exam.mauth"), dirty: true, title: "Latest" };
  const plan = documentTabsPersistencePlan(tabs, second.id, fresh);
  assert.equal(plan.activeTabId, second.id);
  assert.deepEqual(plan.tabs, [first, { ...fresh, project: second.project }, tabs[2]]);
  assert.equal(plan.restoreActiveTab, true);
  assert.equal(documentTabsPersistencePlan(tabs, second.id, second).restoreActiveTab, false);
});

test("a hydrated draft never borrows the active saved tab id", () => {
  const saved = {
    ...tab("file:workspace:tests/Exam.mauth", "tests/Exam.mauth"),
    project: { id: "local-project", documentsPath: "/workspace" } as EditorDocumentTab["project"],
  };
  const session = persistedDocumentTabsSession([saved], saved.id);

  assert.equal(
    hydratedDocumentTabId(session, {
      filePath: null,
      documentsPath: "/workspace",
      createDraftId: () => "fresh",
    }),
    "draft:fresh",
  );
  assert.equal(
    hydratedDocumentTabId(session, {
      filePath: saved.filePath,
      documentsPath: "/workspace",
      createDraftId: () => "unused",
    }),
    saved.id,
  );
});

test("a draft restores to its own tab even when the selected tab changed or its id is now saved", () => {
  const session = persistedDocumentTabsSession([tab("draft:a"), tab("draft:b"), tab("draft:c", "Copy.mauth")], "draft:a");
  const recover = (draftTabId: string) => hydratedDocumentTabId(session, { filePath: null, draftTabId, createDraftId: () => "new" });
  assert.equal(recover("draft:b"), "draft:b");
  assert.equal(recover("draft:c"), "draft:new");
  assert.equal(recover("draft:d"), "draft:d");
});

test("persisted active tabs are restored and reject a mismatched id collision", () => {
  const saved = tab("file:workspace:tests/Exam.mauth", "tests/Exam.mauth");
  const staleDraft = { ...tab(saved.id), title: "Stale starter" };
  const plan = documentTabsPersistencePlan([saved], saved.id, staleDraft);

  assert.deepEqual(
    plan.tabs.map((item) => item.title),
    [saved.title],
  );
  assert.equal(plan.activeTabId, saved.id);
  assert.equal(plan.restoreActiveTab, true);
});

test("closing selection prefers the following tab then the preceding tab", () => {
  const tabs = [tab("one"), tab("two"), tab("three")];
  assert.equal(nextActiveDocumentTabId(tabs, "two"), "three");
  assert.equal(nextActiveDocumentTabId(tabs, "three"), "two");
  assert.equal(nextActiveDocumentTabId([tab("one")], "one"), null);
});

test("tab drop placement follows the horizontal midpoint", () => {
  const rect = { left: 100, width: 80 };
  assert.equal(documentTabDropPlacement(rect, 139), "before");
  assert.equal(documentTabDropPlacement(rect, 140), "after");
});

test("reorders document tabs without changing their state", () => {
  const one = tab("one");
  const two = tab("two");
  const three = tab("three");

  const moved = reorderDocumentTabs([one, two, three], "three", "one", "before");
  assert.deepEqual(
    moved.map((item) => item.id),
    ["three", "one", "two"],
  );
  assert.equal(moved[0], three);
  assert.equal(reorderDocumentTabs(moved, "three", "one", "before"), moved);
  assert.equal(reorderDocumentTabs(moved, "missing", "one", "after"), moved);
});

test("persisted sessions omit undo and redo history", () => {
  const active = { ...tab("one"), history: { undo: [tab("snapshot").document], redo: [] } };
  const persisted = persistedDocumentTabsSession([active], active.id);
  assert.equal(persisted.activeTabId, "one");
  assert.equal("history" in persisted.tabs[0]!, false);
});
