# Contributing

Use `TEXT_PROVIDER=demo` during ordinary development. Use fixtures in tests and keep private samples, credentials and local database files out of Git.

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install --with-deps chromium
npm run test:e2e
npm audit --omit=dev --audit-level=moderate
```

If a compatible Chromium is installed, set `CHROMIUM_PATH` to its binary before running Playwright. Browser tests launch the built Next.js app and its job runner against a temporary database. Set `CAPTURE_DIR` to capture walkthrough screenshots.

For visual changes, check the landing page at `/`, first-run setup at `/workspace`, and the workspace at `/dashboard`. The shared logo and favicon use `public/mark.svg`. [Design system](design.md)

## Portable packages

To build portable runtime ZIPs on Linux, run `bash scripts/package-portable.sh`. The script uses the lockfile and verifies the bundled Node.js binaries against upstream checksums. Pass one or more targets such as `linux-x64` to build only those ZIPs. Output goes to `portable-output/` unless `ALMOSTSOCIAL_PORTABLE_OUTPUT` is set. Compiling packages requires npm and internet access. Running an extracted ZIP uses its bundled runtime.

Run `node tests/portable-smoke.mjs PATH-TO-ZIP` on the archive’s target platform. The test exercises the bundled runtime with an empty `PATH`, checks recovery after an interrupted demo setup, generates and exports a draft, and verifies restart and backup restore. Add `--browser` after installing Playwright Chromium to check that the bundled UI loads. You can also set `CHROMIUM_PATH` to use an installed Chromium.

Run `node tests/compose-smoke.mjs` with Docker running and port 3000 free to verify container startup, approval, export, and persistence across container recreation. The test creates and removes its own Compose project and volume.

GitHub Actions builds portable ZIPs for six targets and checks them on the corresponding runners. Each packaging job attaches the ZIP and its SHA-256 checksum to the workflow run.

Keep provider requests in server adapters and persistent schema changes in numbered migrations. Verify provider capabilities against official documentation and mark fixture and live tests separately. Contributions are subject to the final repository license. See the [license proposal](LICENSE-PROPOSAL.md).
