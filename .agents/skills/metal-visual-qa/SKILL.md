---
name: metal-visual-qa
description: >-
  Verify IRON SLUG changes end-to-end: typecheck, build, Vitest suite, h5:lab server
  restart, Headless Chrome CDP screenshot capture, console/pageError assertions,
  and visual inspection via read_file.
---

# Metal Slug Visual & Build QA Workflow

## 1. Static Checks & Unit/E2E Tests

1. Run `pnpm typecheck && pnpm build:cloud` (runs inside sandbox, `BypassSandbox: false`).
2. Run `pnpm test` with `BypassSandbox: true` (Vitest e2e/fake-backend binds `127.0.0.1` loopback ports). Expect all 18 test files / 214 tests passing.

## 2. Local Dev Server Restart

- Whenever `src/cli/h5-metalslug-client.ts`, `src/cli/h5-arcade.ts`, or `assets/metal/*.png` changes, kill the previous `PORT=8790 pnpm h5:lab` daemon and start a fresh `PORT=8790 pnpm h5:lab` daemon (`BypassSandbox: true`, `IsDaemon: true`) so updated assets/JS are served.

## 3. Headless Chrome CDP Screenshot Verification

- Run a Node CDP script (`BypassSandbox: true`) against `http://127.0.0.1:8790/arcade`:
  - Click `[data-t="metal"]`, then `#metal-start`, scroll `#metal-cv` into view.
  - Capture target gameplay states (`Page.captureScreenshot`) into the conversation `scratch/` directory.
  - Assert `consoleErrors: []` and `pageErrors: []`.
- **Mandatory visual inspection**: call `read_file` on every captured PNG to verify grounding, scale, asset clarity, and absence of visual glitches before reporting completion.
- For major scene/layout overhauls, spawn a `research` subagent (`Role: "Metal Slug Scene Designer"`) to review the screenshots independently.
