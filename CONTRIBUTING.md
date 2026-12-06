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

If a compatible Chromium is installed, set `CHROMIUM_PATH` to its binary before running Playwright. Browser tests launch built web and worker processes against a temporary database. Set `CAPTURE_DIR` to capture walkthrough screenshots.

Keep provider requests in server adapters and persistent schema changes in numbered migrations. Verify provider capabilities against official documentation and mark fixture and live tests separately. Contributions are subject to the final repository license. See the [license proposal](LICENSE-PROPOSAL.md).
