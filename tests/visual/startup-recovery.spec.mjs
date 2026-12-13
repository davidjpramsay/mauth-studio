import { test, expect } from "@playwright/test";
import { assessment, prepareFixture } from "./fixtures.mjs";

const firstQuestion = (page) => page.getByRole("button", { name: /^Question 1\. Click/ });
const cachedText = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("mauth-studio.current-draft.v1")).questions[0].text);

async function startup(page, read) {
  const draft = assessment(1);
  draft.questions[0].contentBlocks = [];
  draft.questions[0].text = "Cached question";
  await prepareFixture(page, draft);
  const writes = [];
  const opened = [];
  const registered = [];
  await page.addInitScript(() => {
    const noop = () => () => {};
    window.mauthDesktop = {
      onOpenDocument: (listener) => {
        window.openFromFinder = listener;
        return () => {};
      },
      onCloseActiveDocument: (listener) => {
        window.closeActive = listener;
        return () => {};
      },
      onOpenAgentSetup: noop,
      onOpenSystemStatus: noop,
      onOpenSolutionValidation: noop,
      onToggleTheme: noop,
      onFileCommand: noop,
    };
    window.print = () => (window.printed = true);
  });
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/browser/register")) registered.push(true);
    if (path.endsWith("/open-document")) {
      opened.push(request.postDataJSON().path);
      return route.fulfill({ status: 503, json: { detail: "Offline file" } });
    }
    if (path.endsWith("/editor-session") || path.endsWith("/tests/autosave")) {
      if (request.method() === "GET") return read(path, route);
      if (request.method() === "POST") writes.push(request.postDataJSON());
    }
    return route.fallback();
  });
  await page.goto("/");
  return { opened, registered, writes };
}

for (const endpoint of ["tests/autosave", "editor-session"]) {
  test("no cached edits or actions before " + endpoint + " returns", async ({ page }) => {
    const gate = Promise.withResolvers();
    const started = Promise.withResolvers();
    const { opened, registered, writes } = await startup(page, async (path, route) => {
      if (path.endsWith(endpoint)) {
        started.resolve();
        await gate.promise;
      }
      return route.fallback();
    });
    await started.promise;
    await expect(page.getByRole("status")).toContainText("Restoring workspace");
    await expect(firstQuestion(page)).toHaveCount(0);
    await expect(page.locator("[data-document-tab-id]")).toHaveCount(0);
    await page.evaluate(() => {
      window.openFromFinder("/Offline/Example.mauth");
      window.closeActive();
    });
    await page.keyboard.press("Delete");
    await page.keyboard.press("Control+p");
    await page.waitForTimeout(950);
    expect(await page.evaluate(() => Boolean(window.printed))).toBe(false);
    expect([opened.length, writes.length, registered.length]).toEqual([0, 0, 0]);
    gate.resolve();
    await expect(page.getByRole("alert")).toContainText("Example.mauth");
    expect(opened).toEqual(["/Offline/Example.mauth"]);
    await page.getByRole("button", { name: "Keep current documents" }).click();
    await firstQuestion(page).dblclick();
    const wording = page.getByRole("textbox").filter({ visible: true }).first();
    await expect(wording).toHaveValue("Cached question");
    await wording.fill("New wording");
    await expect.poll(() => cachedText(page)).toBe("New wording");
    await expect.poll(() => writes.some((w) => w.questions?.[0].text === "New wording")).toBe(true);
    await expect.poll(() => writes.some((w) => w.tabs?.[0].document.questions[0].text === "New wording")).toBe(true);
    expect(registered.length).toBeGreaterThan(0);
  });
}

test("Retry reads both backups again and preserves a queued Finder request", async ({ page }, info) => {
  let unavailable = true;
  const { opened, registered, writes } = await startup(page, (path, route) => {
    if (path.endsWith("editor-session") && unavailable) return route.fulfill({ status: 503, json: {} });
    if (path.endsWith("tests/autosave")) {
      const autosave = assessment(1);
      autosave.questions[0].text = unavailable ? "Old draft" : "Latest unsaved edit";
      return route.fulfill({ json: { autosave } });
    }
    return route.fallback();
  });
  await expect(page.getByRole("alert")).toContainText("backups");
  await page.evaluate(() => window.openFromFinder("/Offline/Example.mauth"));
  await page.setViewportSize({ width: 800, height: 610 });
  await page.screenshot({ path: info.outputPath("recovery-retry.png") });
  expect([opened.length, writes.length, registered.length]).toEqual([0, 0, 0]);
  unavailable = false;
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Example.mauth");
  expect(opened).toEqual(["/Offline/Example.mauth"]);
  await page.getByRole("button", { name: "Keep current documents" }).click();
  await expect.poll(() => cachedText(page)).toBe("Latest unsaved edit");
  const paper = page.locator(".preview-pane .a4-page").first();
  await expect(paper).toBeVisible();
  const width = async () => Math.round((await paper.boundingBox()).width);
  const compact = await width();
  expect(compact).toBeLessThan(760);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(width).toBeGreaterThan(compact);
  await page.setViewportSize({ width: 800, height: 610 });
  await expect.poll(width).toBe(compact);
  await expect.poll(() => writes.some((w) => w.questions?.[0].text === "Latest unsaved edit")).toBe(true);
  expect(writes.filter((w) => w.questions).every((w) => w.questions[0].text === "Latest unsaved edit")).toBe(true);
});

test("a slow cloud check cannot hold local backups or replace a recovered edit", async ({ page }) => {
  const project = { id: "local-project", name: "Cloud", documentsPath: "/Cloud", workspacePath: "/Cloud", fileCount: 1 };
  const autosave = {
    ...assessment(1),
    activeProject: project,
    activeProjectFilePath: "tests/Waiting.mauth",
    activeProjectFileRevision: 2,
  };
  autosave.questions[0].text = "Unsaved local edit";
  autosave.questions[0].contentBlocks = [];
  const cloud = Promise.withResolvers();
  const checked = [];
  const writes = [];
  await prepareFixture(page, autosave);
  await page.route("**/api/storage/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith("/tests/autosave") && request.method() === "POST") writes.push(request.postDataJSON());
    if (url.pathname.endsWith("/files/tests/Waiting.mauth")) {
      checked.push(url.searchParams.get("documentsPath"));
      await cloud.promise;
      return route.fulfill({ status: 503, json: { detail: "Folder offline" } });
    }
    if (url.pathname.endsWith("/file-summary")) return route.fulfill({ status: 503, json: { detail: "Folder offline" } });
    return route.fallback();
  });
  await page.goto("/");
  await expect.poll(() => checked.length).toBeGreaterThan(0);
  await expect(firstQuestion(page)).toBeVisible({ timeout: 10000 });
  expect(checked[0]).toBe("/Cloud");
  await firstQuestion(page).dblclick();
  const wording = page.getByRole("textbox").filter({ visible: true }).first();
  await expect(wording).toHaveValue("Unsaved local edit");
  await wording.fill("New local edit");
  await expect.poll(() => writes.at(-1)?.questions[0].text).toBe("New local edit");
  expect(writes.at(-1).activeProject.documentsPath).toBe("/Cloud");
  cloud.resolve();
  await expect.poll(() => cachedText(page)).toBe("New local edit");
  await expect(wording).toHaveValue("New local edit");
});

test("an interruption between the tab and draft writes keeps the latest wording", async ({ page }) => {
  const draft = { ...assessment(1), updatedAt: "2026-12-12T14:10:05.000Z" };
  draft.questions[0].contentBlocks = [];
  draft.questions[0].text = "Previous wording";
  const edited = structuredClone(draft);
  edited.questions[0].text = "Last edit before interruption";
  const session = {
    activeTabId: "draft:active",
    updatedAt: "2026-12-12T14:10:06.410Z",
    tabs: [
      { id: "draft:background", title: "Background", dirty: true, document: draft },
      { id: "draft:active", title: "Edited", dirty: true, document: edited, updatedAt: "2026-12-12T14:10:06.400Z" },
    ],
  };
  const { writes } = await startup(page, (path, route) =>
    route.fulfill({ json: path.endsWith("editor-session") ? { session } : { autosave: draft } }),
  );
  await expect(page.locator("[data-document-tab-id]")).toHaveCount(2);
  await firstQuestion(page).dblclick();
  await expect(page.getByRole("textbox").filter({ visible: true }).first()).toHaveValue("Last edit before interruption");
  await expect.poll(() => writes.find((w) => w.questions)?.questions[0].text).toBe("Last edit before interruption");
  await expect.poll(() => writes.some((w) => w.tabs)).toBe(true);
  const next = writes.find((w) => w.tabs);
  expect(next.activeTabId).toBe("draft:active");
  expect(next.tabs.map((t) => t.document.questions[0].text)).toEqual(["Previous wording", "Last edit before interruption"]);
});

test("a delayed tab write cannot displace a newer draft from another unsaved tab", async ({ page }) => {
  const autosave = {
    ...assessment(1),
    activeTabId: "draft:b",
    capturedAt: "2026-12-12T14:10:08.000Z",
  };
  autosave.questions[0].text = "Newest wording for B";
  const tab = (id) => {
    const document = assessment(1);
    document.questions[0].text = "Old wording for " + id;
    return { id: "draft:" + id, title: "Test", dirty: true, document, updatedAt: "2026-12-12T14:10:06.000Z" };
  };
  const session = { activeTabId: "draft:a", tabs: [tab("a"), tab("b")], updatedAt: "2026-12-12T14:10:10.000Z" };
  const { writes } = await startup(page, (path, route) =>
    route.fulfill({ json: path.endsWith("editor-session") ? { session } : { autosave } }),
  );
  await expect(page.locator("[data-document-tab-id]")).toHaveCount(2);
  await expect(page.locator('[data-document-tab-id="draft:b"]')).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => writes.find((w) => w.questions)?.activeTabId).toBe("draft:b");
  await expect
    .poll(() => writes.find((w) => w.tabs)?.tabs.map((t) => t.document.questions[0].text))
    .toEqual(["Old wording for a", "Newest wording for B"]);
  expect(Number.isFinite(Date.parse(writes.find((w) => w.questions).capturedAt))).toBe(true);
});

test("an unreadable tab cannot be dropped and backed up over the full session", async ({ page }) => {
  const { writes } = await startup(page, (path, route) =>
    path.endsWith("editor-session") ? route.fulfill({ json: { session: { tabs: [{ id: "broken" }] } } }) : route.fallback(),
  );
  await page.getByRole("button", { name: "Continue without disk backup" }).click();
  await firstQuestion(page).dblclick();
  const wording = page.getByRole("textbox").filter({ visible: true }).first();
  await wording.fill("Fallback draft");
  await expect.poll(() => cachedText(page)).toBe("Fallback draft");
  await page.waitForTimeout(1200);
  expect(writes).toHaveLength(0);
});
