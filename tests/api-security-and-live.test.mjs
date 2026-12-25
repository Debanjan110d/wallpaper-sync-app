import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, "..", "web");
const LIVE_BASE = "https://wallpaper-sync-app.vercel.app";
const SYNC_TOKEN = process.env.SYNC_TOKEN || "sync_secret_token_123";

let localServer = null;
let localBaseUrl = "";

async function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on("error", reject);
  });
}

async function waitForServer(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/login`, { redirect: "manual" });
      if (res.status >= 200 && res.status < 500) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Local Next.js server did not respond within ${timeoutMs}ms`);
}

before(async () => {
  const port = await findFreePort();
  localBaseUrl = `http://127.0.0.1:${port}`;
  const nextBin = path.join(WEB_DIR, "node_modules", "next", "dist", "bin", "next");
  localServer = spawn(process.execPath, [nextBin, "start", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: WEB_DIR,
    stdio: "ignore",
  });
  await waitForServer(localBaseUrl);
});

after(() => {
  if (localServer && !localServer.killed) {
    localServer.kill("SIGTERM");
  }
});

test("local server: public routes render 200 OK", async () => {
  const loginRes = await fetch(`${localBaseUrl}/login`);
  assert.equal(loginRes.status, 200);
  const docsRes = await fetch(`${localBaseUrl}/docs`);
  assert.equal(docsRes.status, 200);
});

test("local server: protected pages redirect unauthenticated users and preserve ?next=/inbox", async () => {
  const rootRes = await fetch(`${localBaseUrl}/`, { redirect: "manual" });
  assert.ok([302, 307, 308].includes(rootRes.status), `Expected redirect for /, got ${rootRes.status}`);
  assert.match(rootRes.headers.get("location") || "", /\/login/);

  const inboxRes = await fetch(`${localBaseUrl}/inbox`, { redirect: "manual" });
  assert.ok([302, 307, 308].includes(inboxRes.status), `Expected redirect for /inbox, got ${inboxRes.status}`);
  assert.match(inboxRes.headers.get("location") || "", /\/login\?next=%2Finbox/);
});

test("local server: admin mutation and inbox API routes reject unauthenticated calls with 401", async () => {
  const checks = [
    ["GET", "/api/inbox"],
    ["GET", "/api/inbox?file=../../etc/passwd"],
    ["POST", "/api/inbox"],
    ["PATCH", "/api/inbox"],
    ["DELETE", "/api/inbox"],
    ["POST", "/api/upload"],
    ["POST", "/api/wallpapers/bulk-update"],
    ["DELETE", "/api/wallpapers"],
  ];

  for (const [method, route] of checks) {
    const res = await fetch(`${localBaseUrl}${route}`, {
      method,
      headers: method === "POST" || method === "PATCH" || method === "DELETE"
        ? { "Content-Type": "application/json" }
        : undefined,
      body: method === "POST" || method === "PATCH" || method === "DELETE"
        ? JSON.stringify({})
        : undefined,
    });
    assert.equal(res.status, 401, `${method} ${route} should return 401 without auth, got ${res.status}`);
  }
});

test("local server: /api/inbox rejects path traversal even with x-sync-token", async () => {
  const res = await fetch(`${localBaseUrl}/api/inbox?file=../../secret.json`, {
    headers: { "x-sync-token": SYNC_TOKEN },
  });
  // 400 if token matched local env and traversal guard blocked it, or 401 if local env uses different token
  assert.ok([400, 401].includes(res.status), `Expected 400/401 for traversal probe, got ${res.status}`);
});

test("live API (read-only): core metadata and wallpaper sync endpoints respond with valid schemas", async () => {
  const headers = { "x-sync-token": SYNC_TOKEN };

  const [catsRes, colsRes, tagsRes, wpsRes, spRes, diagRes] = await Promise.all([
    fetch(`${LIVE_BASE}/api/categories`, { headers }),
    fetch(`${LIVE_BASE}/api/collections`, { headers }),
    fetch(`${LIVE_BASE}/api/tags`, { headers }),
    fetch(`${LIVE_BASE}/api/wallpapers?limit=5`, { headers }),
    fetch(`${LIVE_BASE}/api/starter-pack`, { headers }),
    fetch(`${LIVE_BASE}/api/diagnostics`, { headers }),
  ]);

  assert.equal(catsRes.status, 200, "categories should return 200");
  assert.equal(colsRes.status, 200, "collections should return 200");
  assert.equal(tagsRes.status, 200, "tags should return 200");
  assert.equal(wpsRes.status, 200, "wallpapers should return 200");
  assert.equal(spRes.status, 200, "starter-pack should return 200");
  assert.equal(diagRes.status, 200, "diagnostics should return 200");

  const cols = await colsRes.json();
  const tags = await tagsRes.json();
  const wps = await wpsRes.json();
  assert.ok(Array.isArray(cols.collections) && cols.collections.length > 0, "Expected non-empty collections");
  assert.ok(Array.isArray(tags.tags) && tags.tags.length > 0, "Expected non-empty tags");
  assert.ok(Array.isArray(wps.wallpapers) && wps.wallpapers.length > 0, "Expected non-empty wallpapers");
  assert.ok(wps.wallpapers[0].hash, "Wallpaper item must include hash");
  assert.ok(wps.wallpapers[0].url, "Wallpaper item must include url");
});

test("live storage: previously ImageKit-400 assets are reachable on Supabase origin fallback", async () => {
  const files = [
    "234274d6d284a6dae53a5fb1da8d7d8ff56802e28ff63ca848a0826996929fce.jpg",
    "a7afd4a6d62f2268150b625b763dee5e9a04f036761b9964129cc6636d31f82a.jpg",
  ];
  for (const name of files) {
    const sbUrl = `https://mqfkjmpeilbdlovxxvxe.supabase.co/storage/v1/object/public/wallpapers/${name}`;
    const res = await fetch(sbUrl, { method: "HEAD" });
    assert.equal(res.status, 200, `Expected Supabase origin 200 OK for ${name}, got ${res.status}`);
  }
});
