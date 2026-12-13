import { test, expect } from "@playwright/test";
import { assessment, loadFixture } from "./fixtures.mjs";

test("native Open and Save As preserve tabs and folder ownership", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const noop = () => () => {};
    window.__nextSave = null;
    window.__pickerCount = 0;
    window.__remembered = [];
    window.mauthDesktop = {
      onOpenDocument: (listener) => {
        window.__open = listener;
        return () => {};
      },
      onFileCommand: (listener) => {
        window.__command = listener;
        return () => {};
      },
      onOpenAgentSetup: noop,
      onOpenSystemStatus: noop,
      onOpenSolutionValidation: noop,
      onCloseActiveDocument: noop,
      onToggleTheme: noop,
      openDocuments: async () => {
        window.__pickerCount++;
        return true;
      },
      chooseDocumentSavePath: async () => window.__nextSave,
      rememberDocument: async (path) => window.__remembered.push(path),
    };
  });
  await loadFixture(page, assessment(0));
  const writes = [];
  const project = (folder) => ({ id: "default", name: folder, documentsPath: folder, workspacePath: folder, fileCount: 1 });
  const sessions = [];
  await page.route("**/api/storage/editor-session", async (route) => {
    if (route.request().method() === "POST") sessions.push(route.request().postDataJSON());
    return route.fulfill({ json: { session: sessions.at(-1) ?? null } });
  });
  const pendingFolder = Promise.withResolvers();
  await page.route("**/api/storage/projects/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const body = request.method() === "GET" ? null : request.postDataJSON();
    if (url.pathname.endsWith("open-document")) {
      const folder = body.path.slice(0, body.path.lastIndexOf("/"));
      const name = body.path.split("/").at(-1);
      const content = JSON.stringify({
        ...assessment(0),
        id: name,
        name,
        frontMatter: { titlePageTemplate: "worksheet", assessmentTitle: name },
      });
      const document = { path: `tests/${name}`, revision: 1, content, kind: "file", fileType: "test" };
      return route.fulfill({ json: { project: project(folder), document } });
    }
    if (url.pathname.endsWith("/documents-folder")) {
      if (body.path === "/SchoolA") await pendingFolder.promise;
      return route.fulfill({ json: project(body.path) });
    }
    if (url.pathname.endsWith("document-save-target")) {
      return route.fulfill({ json: { project: project("/Destination"), path: "tests/Copy.mauth", revision: null, contentHash: null } });
    }
    if (request.method() === "PUT" && url.pathname.includes("/files/")) {
      writes.push({ folder: url.searchParams.get("documentsPath"), path: decodeURIComponent(url.pathname.split("/files/")[1]), body });
      return route.fulfill({
        json: { path: writes.at(-1).path, revision: writes.length + 1, content: body.content, kind: "file", fileType: "test" },
      });
    }
    if (url.pathname.endsWith("file-summary")) {
      return route.fulfill({ json: { path: url.searchParams.get("path"), revision: 1, kind: "file" } });
    }
    return route.fallback();
  });
  await page.getByRole("button", { name: "Open files", exact: true }).first().click();
  expect(await page.evaluate(() => window.__pickerCount)).toBe(1);
  await expect(page.getByRole("heading", { name: "Files", exact: true })).toHaveCount(0);
  await page.evaluate(() => window.__open("/SchoolA/First.mauth"));
  await expect(page.locator("[data-document-tab-id]")).toHaveCount(2);
  await page.evaluate(() => window.__open("/SchoolB/Second.mauth"));
  await expect(page.locator("[data-document-tab-id]")).toHaveCount(3);
  await expect.poll(() => page.evaluate(() => window.__remembered.length)).toBe(2);
  await page.evaluate(() => window.__command("save-as"));
  await page.waitForTimeout(100);
  expect(writes).toHaveLength(0);
  await page.evaluate(() => {
    window.__nextSave = "/SchoolA/First.mauth";
    window.__command("save-as");
  });
  await expect(page.getByRole("dialog", { name: "Document could not be saved" })).toBeVisible();
  expect(writes).toHaveLength(0);
  await page.getByRole("dialog").getByRole("button", { name: "OK" }).click();
  await page.evaluate(() => {
    window.__nextSave = "/Destination/Copy.mauth";
    window.__command("save-as");
  });
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0].folder).toBe("/Destination");
  expect(writes[0].body.baseRevision).toBeNull();
  expect(writes[0].body.expectedContentHash).toBeNull();
  await expect(page.locator("[data-document-tab-id]")).toHaveCount(3);
  await expect.poll(() => page.evaluate(() => window.__remembered.at(-1))).toBe("/Destination/Copy.mauth");
  await page.evaluate(() => window.__command("save"));
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1].folder).toBe("/Destination");
  expect(writes[1].body.baseRevision).toBe(2);
  const tabs = page.locator("[data-document-tab-id]");
  const selected = tabs.filter({ has: page.getByRole("button", { name: "Open First", exact: true }) });
  const copyId = await tabs.filter({ hasText: "Copy" }).getAttribute("data-document-tab-id");
  await tabs.filter({ hasText: "First" }).click();
  try {
    // The editor and its recoverable session must already agree while the cloud folder is slow.
    await expect(selected).toHaveAttribute("aria-selected", "true", { timeout: 2000 });
    await expect
      .poll(() => sessions.at(-1)?.tabs.find((tab) => tab.id === sessions.at(-1).activeTabId)?.filePath)
      .toBe("tests/First.mauth");
    expect(sessions.at(-1).tabs.find((tab) => tab.id === copyId)?.filePath).toBe("tests/Copy.mauth");
  } finally {
    pendingFolder.resolve();
  }
  await page.evaluate(() => window.__command("save"));
  await expect.poll(() => writes.length).toBe(3);
  expect(writes[2].folder).toBe("/SchoolA");
  expect(writes[2].path).toBe("tests/First.mauth");
  await page.evaluate(() => window.__open("/SchoolB/Second.mauth"));
  await expect(tabs).toHaveCount(4);
  await expect(tabs.filter({ hasText: "Second" })).toHaveAttribute("aria-selected", "true");
  await expect(tabs.filter({ hasText: "Copy" })).toHaveAttribute("data-document-tab-id", copyId);
  await page.evaluate(() => window.__command("save"));
  await expect.poll(() => writes.length).toBe(4);
  expect(writes[3]).toMatchObject({ folder: "/SchoolB", path: "tests/Second.mauth", body: { baseRevision: 1 } });
  await tabs.filter({ hasText: "Copy" }).click();
  await page.evaluate(() => window.__command("save"));
  await expect.poll(() => writes.length).toBe(5);
  expect(writes[4]).toMatchObject({ folder: "/Destination", path: "tests/Copy.mauth", body: { baseRevision: 3 } });
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "mauth-editor-open-documents-v1") {
        window.__quotaHit = true;
        throw new DOMException("Storage full", "QuotaExceededError");
      }
      return write.call(this, key, value);
    };
    window.__open("/SchoolB/First.mauth");
  });
  await expect(tabs).toHaveCount(5);
  await expect(page.getByRole("button", { name: "Open First (SchoolB)", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open First (SchoolA)", exact: true }).click();
  await expect.poll(() => sessions.at(-1)?.tabs.length).toBe(5);
  await expect
    .poll(() => sessions.at(-1)?.tabs.find((tab) => tab.id === sessions.at(-1).activeTabId)?.project?.documentsPath)
    .toBe("/SchoolA");
  expect(await page.evaluate(() => window.__quotaHit)).toBe(true);
  await page.evaluate(() => window.__command("save"));
  await expect.poll(() => writes.length).toBe(6);
  expect(writes[5]).toMatchObject({ folder: "/SchoolA", path: "tests/First.mauth", body: { baseRevision: 4 } });
  await page.getByRole("button", { name: "Show open documents" }).click();
  await page.getByTitle("First (SchoolB)", { exact: true }).click();
  await page.evaluate(() => window.__command("save"));
  await expect.poll(() => writes.length).toBe(7);
  expect(writes[6]).toMatchObject({ folder: "/SchoolB", path: "tests/First.mauth", body: { baseRevision: 1 } });
  const restore = Promise.withResolvers();
  const requests = [];
  await page.route("**/api/storage/projects/*/versions?**", (route) =>
    route.fulfill({ json: { versions: [{ id: "previous", revision: 1, createdAt: "2026-11-10T08:00:00Z" }] } }),
  );
  await page.route("**/api/storage/projects/*/versions/previous/restore?**", async (route) => {
    requests.push(Object.fromEntries(new URL(route.request().url()).searchParams));
    await restore.promise;
    await route.fulfill({ json: { path: "tests/First.mauth", revision: 9, content: writes[6].body.content } });
  });
  await page.evaluate(() => window.__command("versions"));
  await page.getByRole("button", { name: /^Revision 1 - / }).click();
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  const refreshed = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith("/files") && url.searchParams.get("documentsPath") === "/SchoolB";
  });
  try {
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toMatchObject({ documentsPath: "/SchoolB", path: "tests/First.mauth", baseRevision: "8" });
    await page.getByRole("button", { name: "Open First (SchoolA)", exact: true }).click();
    await expect(tabs.filter({ has: page.getByRole("button", { name: "Open First (SchoolA)", exact: true }) })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  } finally {
    restore.resolve();
  }
  await refreshed;
  await page.evaluate(() => window.__command("save"));
  await expect.poll(() => writes.length).toBe(8);
  expect(writes[7]).toMatchObject({ folder: "/SchoolA", path: "tests/First.mauth", body: { baseRevision: 7 } });
  expect(errors).toEqual([]);
});
