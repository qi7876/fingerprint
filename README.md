# fingerprint

A small Manifest V3 browser extension for Chrome only.

## Features

- IP Module: sets the page timezone, browser languages, and `Accept-Language` header. You can edit the timezone and languages manually, or fetch them from `ip-api.com`.
- WebRTC Protection: sets Chrome's `webRTCIPHandlingPolicy` to `disable_non_proxied_udp` and removes WebRTC peer-connection APIs at `document_start` across frames (including `about:blank` and `srcdoc` iframes) while keeping ordinary media APIs available.
- Fast Injection: injects timezone and language overrides early through Chrome's `userScripts` API, with a compatibility mode fallback.

Chrome startup keeps your saved timezone and languages. The extension fetches data from `ip-api.com` only when you click **Fetch from IP**, or when you enable the IP Module with no saved values.

## Local development and build

Chrome 120+, Node.js 24.21.0 LTS, and pnpm 12.8.1 are required. The Node.js version is pinned in `.nvmrc` (run `nvm install` and `nvm use` if you use nvm), and the pnpm version is pinned in `package.json`.

If pnpm is not installed, install it using [pnpm's installation guide](https://pnpm.io/installation). With Corepack installed, run `corepack enable pnpm` to use the project's pinned version.

```bash
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm test
pnpm run build
pnpm run package:chrome
```

The build is written to `dist/`. Enable developer mode at `chrome://extensions`, choose “Load unpacked,” and select that directory.

`pnpm run package:chrome` performs a clean production build and creates `fingerprint-chrome.zip` in the project root.

Fast injection requires Chrome support and the optional `userScripts` permission.
