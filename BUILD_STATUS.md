# AlmostSocial v0.1 build status

The handoff was read in full. The main workflow started with a persisted LinkedIn draft and was extended to the other P0 screens and contracts. Next.js, React, strict TypeScript, npm, and Node’s SQLite library now run the local application.

The project’s development history is tracked on `main`. The MIT license proposal and a tagged release are pending. [GitHub repository](https://github.com/almostalok/almostsocial)

## Landing page and design system

- The home page introduces the editorial workflow and links to the app at `/workspace`. Sample briefs carry through brand setup and open in New content before any generation starts.
- The reference-informed landing design uses original coastal imagery, a real Studio screenshot, and locally bundled fonts. [Design system](design.md)
- The production browser suite checks mobile overflow and exercises an example from the landing page through onboarding, then runs the existing LinkedIn workflow.

## v0.1.4 production verification

- The portable launcher installs a fully seeded demo directory in one operation. The Linux x64 smoke test removed the sample image to force startup to fail, confirmed the partial data was cleaned up, then launched the same ZIP successfully. It also tested the occupied-port fallback, offline browser loading, drafting, export, restart, and restoration from a copy of the complete data directory.
- Older builds reject unknown SQLite migrations. Asset data is flushed before the attachment commits, and a failed attachment write rolls back its database record and removes the file. The unit and integration suite covers both guarantees.
- Lint, type checking, 16 unit and integration tests, the optimized production build, both Chromium browser scenarios, and the Linux x64 portable smoke test passed locally. `npm audit --omit=dev --audit-level=moderate` reported zero vulnerabilities. Docker Compose configuration validation passed locally.
- GitHub Actions builds and attaches six portable packages and checks each on its target operating system and architecture. The container smoke test verifies that a complete LinkedIn draft, its approval, and its export survive container recreation. [GitHub Actions](https://github.com/almostalok/almostsocial/actions/workflows/checks.yml)

## v0.1.3 portable launch

- The portable ZIP is the default quick start. It includes Node.js, SQLite, the Next.js production build, Sharp, agent instructions and a launcher. It starts in demo mode without account or provider configuration. The launcher uses port 3000 when free and chooses another loopback port if needed. An explicit `PORT` setting is honored.
- The Linux x64 ZIP shrank from 159 MiB to 113 MiB after dropping build and test dependencies. Its smoke test used an empty `PATH`, no provider settings, and an occupied port 3000. It loaded all four sample drafts and an image, generated and exported a LinkedIn draft, and verified persistence after restart on a fixed port. Browser requests stayed on loopback.
- Built all six Windows, macOS, and glibc-based Linux archives for x64 and ARM64. ZIP integrity, SHA-256 checksums, launcher files, and Node.js and Sharp binary architectures passed verification for every archive. Native Windows, macOS, and Linux ARM64 launches require testing on those platforms.
- Lint, type checking, 14 unit and API tests, the Next.js production build, and both production browser scenarios passed.

## v0.1.2 Next.js setup

- `npm run setup` installs the lockfile and launches one local Node process. It serves the Next.js App Router workspace, mounts the existing API and runs the SQLite job queue. The app reuses existing databases and assets.
- `AGENTS.md` documents a shared setup flow for Codex, Claude Code and Antigravity. `CLAUDE.md` imports it. A fresh launch uses the built-in demo provider with no `.env` file or account. Live providers remain optional.
- Verified the setup command with no `.env` file, `/api/health`, Next.js onboarding, and a completed demo connection job. Lint, strict type checking, 14 unit and API tests, the production build, and both Playwright scenarios passed. The browser suite now covers Back and Forward between Calendar and a saved draft.
- The new development server opened a copy of an earlier SQLite workspace, returned its saved drafts, and exited cleanly after `SIGTERM`. The production dependency audit reported zero vulnerabilities.
- The v0.1.2 Linux x64 portable ZIP passed checksum verification and its smoke test with an empty `PATH`. The test loaded all four examples and an image, generated and exported a new draft, and found the saved draft after restart. The other platform archives require fresh builds and native launch testing.
- The default listener is local. The Docker Compose configuration passed validation. A container build passed dependency installation with the Cloud CA mounted as a build secret and then ran out of space in the Cloud Docker daemon.

## v0.1.1 usability and performance

- The overview now leads with an actionable draft or research decision, with upcoming posts and recent work beside it. The editor puts the review first in its supporting column and keeps Save and revision status visible. On narrow screens, Write and Review & plan share one workspace. Keyboard focus stays inside open mobile navigation and returns to its trigger when dismissed.
- Navigation asks before discarding unsaved text. Restoring an earlier revision and attaching evidence wait until local edits are saved. The editor omits downloads of stale saved content while the current text has edits.
- Cold overview JavaScript measured 484,063 bytes before and 256,025 bytes after in Chromium. Editor, run, and configuration screens load on demand. Built assets with content hashes use immutable caching. The draft response supplies its variant links directly and avoids a second full run request.
- Lint, type checking, 14 unit and API tests, two browser scenarios, and the production build passed. The browser suite includes narrow-screen editing, keyboard navigation, the unsaved-edits prompt, clipboard feedback, and exports. Axe reported no violations in the seven desktop and mobile views tested.
- The portable ZIPs omit browser-only packages already compiled into the assets and retain their notices. The Linux x64 ZIP shrank from 68,916,136 to 59,993,812 bytes. The v0.1.1 portable smoke test passed on Linux x64 with an empty PATH, including generation, image loading, export, and restart persistence. All six ZIPs passed archive verification. The other operating system and architecture combinations still need native launch tests.

## Implemented

| P0 scope | Result |
| --- | --- |
| Onboarding and brand voice | Persisted profile, timezone, language, brand facts, writing sample management, editable confirmed style, separate generated suggestions, and explicit feedback. |
| Evidence and topic selection | Public RSS/Atom with pinned DNS, manual notes and link-only records, optional Brave snippets, deduplication, freshness and editorial limits, source selection and deterministic scoring. |
| LinkedIn drafting | Candidate gating, content brief, three hooks, writing, source-ID validation, advisory review, editable revisions, exact-revision approval, text export, and manual publication log. |
| Multi-platform | X single/thread, Instagram caption/carousel/reel, and YouTube video text packages with format and length checks. |
| Visuals | Multiple generated concepts per platform, prompt copy/export, normalized owned image upload and attachment, and an optional OpenAI GPT Image job. |
| Planning and history | Draft filtering, revision comparison/restoration, planned-date agenda with timezone, durable job timeline and usage, lease recovery, retry, and cancellation. |
| Local operation | SQLite migrations and WebP files, ZIP export, deletion, loopback Compose, local scripts, tests, CI, and launch docs. |

## Verification record

- A clean source archive installed with `npm ci` and built with `npm run build` using Node 24.22.3 and npm 11.19.1.
- `npm run lint`, `npm run typecheck` and `npm test` passed. The 14 unit and API tests cover feed handling, SSRF rejection, evidence integrity, the provider contract, timeout/rate limit handling, SQLite recovery, exact-revision approval, deletion, UTC planning and the additional platform formats.
- `CHROMIUM_PATH=/usr/bin/chromium RECORD_DEMO=1 CAPTURE_DIR=docs/screenshots DEMO_TEXT_PATH=docs/demo-linkedin.txt npm run test:e2e` passed both production browser scenarios. The desktop walkthrough used the demo adapter and tested setup, discovery, review, editing, approval, export, calendar, owned-image upload/download, and publication logging. The narrow viewport checked navigation and overflow.
- `npm audit --omit=dev --audit-level=moderate` reported zero vulnerabilities at check time. npm reports a legacy `core-js` warning through `twitter-text` and install-script notices for `core-js` and `esbuild`. Clean install, build, and tests succeeded.
- `docker compose config --quiet` passed. A Compose image built with the Cloud CA mounted only as a BuildKit secret. Demo smoke runs saved, edited, approved and exported LinkedIn drafts using the default loopback mapping and an alternate loopback verification port. `docker compose down` followed by `up --no-build -d --wait` retained the approved draft and profile in the original named volume.
- The application fetched a real public feed at `https://blog.cloudflare.com/rss/` through a trusted CONNECT proxy. A demo-text run stored 12 dated RSS records and one supplied note, selected a topic, and exported an approved LinkedIn draft. Direct outbound sockets in this Cloud environment are restricted, so the temporary environment uses `RSS_PROXY_URL`.
- The [22-second demo recording](docs/day-07-demo.mp4), [screenshots](docs/screenshots), and [sample text export](docs/demo-linkedin.txt) came from a real browser run of the built app using the labeled deterministic text adapter.

## Provider verification

- **Live LinkedIn verified.** llama.cpp b13032 with Qwen2.5-0.5B-Instruct Q4_K_M completed the workflow with three dated RSS records and one supplied note. It generated ranked topics, a brief, hooks, the draft, an advisory review, and visual concepts. The verification edited, approved, and exported the saved draft. After fixing two writer contract incompatibilities, the isolated verification resumed from the original persisted brief. Seven text requests were recorded on the run, including the two early invalid-output responses. The provider configuration used `TEXT_JSON_MODE=json_schema`, `TEXT_TIMEOUT_MS=240000`, and `MAX_SOURCE_ITEMS=4`. The basic connection check also passed with Qwen2.5-1.5B-Instruct.
- Hosted OpenAI-compatible text, Ollama, Brave Search, and OpenAI GPT Image have adapter or documentation checks as applicable. No live account credentials were available. No paid tests were submitted. The text-only visual workflow, safe image ingest, and partial result on a failed image stage were exercised independently.

## Portable app

- Built standalone ZIPs for Windows, macOS, and glibc-based Linux on x64 and ARM64. Each includes a verified Node.js 24.22.3 binary, platform-matched Sharp libraries, the built app, and a launcher. Running the ZIP requires no separate Docker or Node.js installation.
- The launcher serves the app and runs the job queue in one process bound to `127.0.0.1`. The first demo launch creates examples for four platforms with evidence, reviews, visual concepts, an attached sample image, and an approved LinkedIn revision with a planned date.
- `CHROMIUM_PATH=/usr/bin/chromium node tests/portable-smoke.mjs /workspace/AlmostSocial-Portable/AlmostSocial-0.1.0-linux-x64.zip` passed against the packaged ZIP with an empty PATH for the launcher. It verified all four drafts, the sample image and reviewed revision, a new generation and export, and persistence after restart. Page loading stayed on the local origin.
- Archive integrity, checksums, launch files, and native binary architectures were checked across all six ZIPs. Linux x64 was exercised end to end. Native Windows, macOS, and Linux ARM64 launch tests remain unverified.

## Fixes and environment limits

- The local writer produced display labels in the hashtag field and tried to include structured blocks in a LinkedIn post. The adapter now normalizes generated hashtags and includes format-specific constraints in the provider schema. Contract tests cover both. The larger CPU-only model timed out at ranking on 13 evidence records.
- The first browser pass found a stale review panel after a save-and-review operation. The Studio refreshes after enqueueing, and the production E2E passed after the fix.
- The first GitHub Actions browser run could select the sidebar’s Visual studio link while the draft loaded. The browser test now waits for the draft’s link in the main content before checking the visual concepts and export.
- The managed Docker daemon needed its proxy CA supplied as a build secret. A restart with overlapping container layers exceeded the test machine’s disk capacity. Removing only verification build cache and recreating the containers sequentially allowed the persistence test to finish. The shipped image uses one runtime copy layer.
- JSON conformance varies by text model. Reading an excerpt or a generated advisory review cannot establish every claim. The score estimates research opportunity and uses a publisher-host heuristic. It does not measure engagement.
- Visual Studio uses text prompts and verified still-image assets. Reference images, video rendering, scheduled generation, analytics, social posting integrations, and a multi-user account system are outside v0.1.

## Owner actions before launch

1. Review the candidate and approve the [MIT license and copyright proposal](LICENSE-PROPOSAL.md). The package currently remains UNLICENSED.
2. Verify the provider account and model you intend to demo. Use explicit authorization before any paid provider check.
3. Configure a private security reporting channel and choose the release tag.
