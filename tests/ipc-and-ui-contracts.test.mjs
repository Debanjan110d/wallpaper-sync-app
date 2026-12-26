import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function walkFiles(dir, ext) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, ext));
    else if (entry.name.endsWith(ext)) out.push(full);
  }
  return out;
}

test("all desktop UI JS modules pass syntax check", () => {
  const jsFiles = walkFiles(path.join(ROOT, "ui"), ".js");
  assert.ok(jsFiles.length >= 10, `Expected at least 10 UI JS files, got ${jsFiles.length}`);
  for (const f of jsFiles) {
    execFileSync(process.execPath, ["--check", f], { stdio: "pipe" });
  }
});

test("every invoke() command in tauri-bridge.js is registered in Rust lib.rs", () => {
  const bridgeSrc = fs.readFileSync(path.join(ROOT, "ui", "tauri-bridge.js"), "utf8");
  const libSrc = fs.readFileSync(path.join(ROOT, "src-tauri", "src", "lib.rs"), "utf8");

  const invoked = new Set([...bridgeSrc.matchAll(/invoke\("([a-z0-9_]+)"/g)].map((m) => m[1]));
  const registered = new Set([...libSrc.matchAll(/commands::([a-z0-9_]+)/g)].map((m) => m[1]));

  assert.ok(invoked.size >= 40, `Expected >=40 IPC invocations, found ${invoked.size}`);
  const missing = [...invoked].filter((cmd) => !registered.has(cmd));
  assert.deepEqual(missing, [], `Unregistered Tauri commands invoked by UI: ${missing.join(", ")}`);
});

test("every window.api.<method> call across UI exists in tauri-bridge.js", () => {
  const bridgeSrc = fs.readFileSync(path.join(ROOT, "ui", "tauri-bridge.js"), "utf8");
  const exportedMethods = new Set(
    [...bridgeSrc.matchAll(/^\s{8}([a-zA-Z0-9_]+)\s*:/gm)].map((m) => m[1])
  );

  const uiFiles = walkFiles(path.join(ROOT, "ui"), ".js").filter(
    (f) => !f.endsWith("tauri-bridge.js")
  );
  const missing = [];
  for (const f of uiFiles) {
    const src = fs.readFileSync(f, "utf8");
    for (const m of src.matchAll(/window\.api\.([a-zA-Z0-9_]+)\s*\(/g)) {
      if (!exportedMethods.has(m[1])) {
        missing.push(`${path.basename(f)}: window.api.${m[1]}()`);
      }
    }
  }
  assert.deepEqual(missing, [], `UI calls missing window.api methods: ${missing.join(", ")}`);
});

test("critical v6/enhancement/download DOM IDs exist in ui/index.html", () => {
  const html = fs.readFileSync(path.join(ROOT, "ui", "index.html"), "utf8");
  const requiredIds = [
    "downloadQueueBar",
    "dqSummaryText",
    "dqPercentBadge",
    "dqActiveFileText",
    "dqProgressFill",
    "dqDownloadRemainingBtn",
    "dqToggleFailedBtn",
    "dqClearFailedBtn",
    "dqFailedDetails",
    "dqRetryBtn",
    "dqPauseBtn",
    "dqResumeBtn",
    "dqCancelBtn",
    "downloadAllRemainingBtn",
    "onboardingModal",
    "onboardingCategoryGrid",
    "onboardingLoadingBar",
    "onboardingPresetMixBtn",
    "onboardingSelectAllBtn",
    "onboardingClearBtn",
    "drawerEnhanceCard",
    "drawerEnhancePresets",
    "drawerEnhanceSliders",
    "drawerCompareOrigBtn",
    "drawerToggleFineTuneBtn",
    "enhSharpInput",
    "enhContrastInput",
    "enhVibranceInput",
    "enhBrightInput",
    "enhUpscaleCheck",
    "enhSaveDefaultCheck",
    "drawerClearEnhanceCacheBtn",
    "drawerMonitorSelect",
    "drawerFitSelect",
    "drawerRotationGroup",
    "offlineLibraryBanner",
    "bannerDownloadRemainingBtn",
    "bannerOpenStarterBtn",
    "starterCollectionsGrid",
    "rightDownloadAllRemainingBtn",
    "rightStarterPackBtn",
    "settingDownloadRemainingBtn",
    "settingOpenStarterPackBtn",
    "settingOfflineCountLabel",
    "notifFooterVersion",
    "sidebarVersionBadge",
  ];
  const missing = requiredIds.filter((id) => !html.includes(`id="${id}"`));
  assert.deepEqual(missing, [], `Missing DOM IDs in ui/index.html: ${missing.join(", ")}`);

  // Guard against stray closing </div> tags breaking modal/layout hierarchy
  const opens = (html.match(/<div\b/g) || []).length;
  const closes = (html.match(/<\/div>/g) || []).length;
  assert.equal(opens, closes, `Unbalanced <div> tags in ui/index.html: opens=${opens}, closes=${closes}`);
});

test("web collectionHelpers.ts pure logic works accurately", async () => {
  const mod = await import("../web/utils/collectionHelpers.ts");
  assert.equal(mod.slugify("  Solo Leveling: 4K!  "), "solo-leveling-4k");
  assert.equal(mod.slugify("F1 --- Monza"), "f1-monza");
  assert.ok(Array.isArray(mod.CURATED_CATEGORIES) && mod.CURATED_CATEGORIES.length >= 12);

  assert.equal(
    mod.inferPrimaryCategory({ collections: [{ name: "Anime Art" }], tags: [] }),
    "Anime"
  );
  assert.equal(
    mod.inferPrimaryCategory({ explicitCategory: "Space", collections: [{ name: "Anime Art" }] }),
    "Space"
  );
  assert.equal(
    mod.inferPrimaryCategory({ collections: [{ name: "Formula Racing" }], tags: [{ name: "ferrari" }] }),
    "Automotive"
  );
  assert.equal(mod.inferPrimaryCategory({ title: "" }), null);

  const high = mod.computeQualityScore({
    quality: "4K UHD",
    orientation: "landscape",
    title: "Mount Fuji",
    collectionsCount: 1,
    tagsCount: 3,
  });
  const low = mod.computeQualityScore({});
  assert.equal(high, 95);
  assert.equal(low, 35);
});

test("web imageRotate.ts normalizeRotation handles edge angles", async () => {
  const mod = await import("../web/utils/imageRotate.ts");
  assert.equal(mod.normalizeRotation(0), 0);
  assert.equal(mod.normalizeRotation(90), 90);
  assert.equal(mod.normalizeRotation(-90), 270);
  assert.equal(mod.normalizeRotation(450), 90);
  assert.equal(mod.normalizeRotation(180), 180);
  assert.equal(mod.normalizeRotation(45), 0);
});
