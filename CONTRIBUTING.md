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

To build portable runtime ZIPs on Linux, run `bash scripts/package-portable.sh`. The script uses the lockfile and verifies the bundled Node.js binaries against upstream checksums. Pass one or more targets such as `linux-x64` to build only those ZIPs. Output goes to `portable-output/` unless `ALMOSTSOCIAL_PORTABLE_OUTPUT` is set. Compiling packages requires npm and internet access. Running an extracted ZIP uses its bundled runtime.

Run `CHROMIUM_PATH=/usr/bin/chromium node tests/portable-smoke.mjs portable-output/AlmostSocial-0.1.3-linux-x64.zip` to verify the Linux x64 ZIP. The smoke test starts and restarts the bundled application with an empty `PATH` and port 3000 occupied.

Keep provider requests in server adapters and persistent schema changes in numbered migrations. Verify provider capabilities against official documentation and mark fixture and live tests separately. Contributions are subject to the final repository license. See the [license proposal](LICENSE-PROPOSAL.md).
