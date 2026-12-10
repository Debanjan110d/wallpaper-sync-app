# Contributing

Thanks for your interest in contributing to **Wallpaper Sync**.

## What’s in this repo

- **Desktop app (Tauri v2 + Rust & WebView2 UI)**: `src-tauri/` and `ui/`
- **Optional server/admin dashboard (Next.js + Supabase)**: `web/`
- **Showcase website (Next.js)**: `launching_page/`

You can contribute to any part of the stack.

## Prerequisites

- [Rust](https://rustup.rs/) (`stable`) + Visual Studio C++ Build Tools (Windows)
- Node.js v20 (recommended)

## Development setup

### Desktop app

```bash
npm ci
npm run dev
```

Run Rust unit tests:
```bash
cd src-tauri
cargo test
```

### Web app (optional)

```bash
cd web
npm ci
npm run dev
```

Create `web/.env.local` (do not commit this file):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ADMIN_PASSWORD`

Security note: `SUPABASE_SERVICE_ROLE_KEY` is extremely sensitive. It must only be used server-side and must never be exposed to the client.

## Coding guidelines

- Keep changes focused and small.
- Prefer clear, descriptive names.
- Avoid adding new dependencies unless necessary.
- Update docs when behavior changes.

## Pull requests

1. Fork the repo and create a feature branch.
2. Make your changes.
3. Ensure CI passes (see “CI” below).
4. Open a PR with:
   - what you changed
   - why you changed it
   - how to test it

## CI

GitHub Actions (`release.yml` on tag `v*`) runs:

- `npm ci` + UI ES module syntax verification
- `cargo test` inside `src-tauri/`
- `npx tauri build --bundles nsis,msi` on `windows-latest`
- Publishes `src-tauri/target/release/bundle/nsis/*.exe` & `msi/*.msi` to GitHub Releases

If your change affects the desktop build, test `cd src-tauri && cargo test` and `npm run build` locally when possible.

## Changelog rules

This project uses `CHANGELOG.md` as the source of truth for GitHub Release notes.

- Every release must have a matching section heading, e.g. `## 6.0.0 (v6.0.0) — YYYY-MM-DD`.
- Keep entries user-facing (what changed, what was fixed, what was added).

## Release process (maintainers)

Releases are automated.

1. Update root `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json` versions.
2. Add the matching `## x.y.z` section to `CHANGELOG.md`.
3. Create and push a tag `vX.Y.Z`.

Pushing the tag triggers the release workflow, which builds the Windows installers (`.exe` / `.msi`), creates a non-draft GitHub Release, and uses the `CHANGELOG.md` entry as the release description.

Example:

```bash
git add -A
git commit -m "release: v2.0.1"
git tag -a v2.0.1 -m "v2.0.1"
git push origin main
git push origin v2.0.1
```
