# Windows Code Signing & Tauri Updater Keys

This document explains how to sign the Tauri v2 Windows installer (NSIS / MSI) and auto-updater bundles.

## 1. Local Self-Signed Testing

1. Create or import a local test certificate using `.\scripts\create-self-signed-cert.ps1` if testing signed executables locally on Windows Smart App Control.
2. Build the local bundle via `npm run build` (`npx @tauri-apps/cli@^2 build`). Output installers are placed under `src-tauri\target\release\bundle\nsis\` and `msi\`.

## 2. Tauri Auto-Updater Signing Keys

Tauri v2 verifies update packages cryptographically using Minisign Ed25519 keys:

1. Generate a signing keypair:
   ```bash
   npx @tauri-apps/cli@^2 signer generate -w ~/.tauri/wallpaper-sync.key
   ```
2. Put the **public key** into `src-tauri/tauri.conf.json` -> `plugins.updater.pubkey` when enabling signed OTA releases.
3. Add GitHub Actions secrets for CI/CD releases:
   - `TAURI_SIGNING_PRIVATE_KEY`
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`

## 3. Production Code Signing (OV / EV / Azure Trusted Signing)

For public Windows distribution without SmartScreen warnings, configure Windows Authenticode signing (`signCommand` in `tauri.conf.json` or EV certificate / Azure Trusted Signing in CI).
