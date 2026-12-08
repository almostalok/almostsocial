# AlmostSocial v0.1 release notes

First-run brand setup, source-backed topic discovery, editable and approved revisions for four platforms, visual briefs and image attachments, a planned-post calendar, persistent jobs, workspace export and deletion, and a loopback Docker deployment are included.

The portable packages bundle the application and runtime for x64 and ARM64 on Windows, macOS, and glibc-based Linux. The launcher serves the app on loopback. Its first-run demo stores four example drafts, an evidence source, a sample image, and an upcoming calendar entry on the operator's computer.

## v0.1.4

First-run demo data is installed only after all sample drafts and assets are ready. An interrupted demo setup can be retried without changing an existing workspace. An older app refuses a database with migrations it cannot read. GitHub Actions packages and tests the portable app on the supported targets, and the Docker check saves and approves a draft before recreating the container and verifying its export.

## v0.1.3

The portable ZIP is the quick start. Extract it and run the launcher to open the offline demo in a browser. The launcher falls back to a free local port when port 3000 is in use. The ZIP includes the runtime and native image libraries. Build and test tools are left out.

## v0.1.2

AlmostSocial runs on Next.js. `npm run setup` installs dependencies and starts the app in demo mode. Claude Code, Codex, and Antigravity can run the same command using `AGENTS.md`. The job runner starts with the web app. Existing SQLite databases and asset directories can be reused.

## v0.1.1

The overview prioritizes work ready for a decision. Content Studio keeps draft actions in view, prompts before leaving unsaved edits, and offers separate writing and review panes on small screens. Route loading reduced the initial overview JavaScript by 47% in the local browser measurement.

To upgrade a portable workspace, stop the older app, extract the new ZIP to a separate folder, and copy the old `data` folder beside the new launcher. Copy your `.env` too if you set local provider preferences.

## Day 07 walkthrough

1. Set up a brand with a public or owned writing sample.
2. Use Discover to gather evidence, check freshness, and choose an angle. Compare the LinkedIn hooks.
3. Edit and approve the LinkedIn revision. Show the advisory review and source links, then export the text.
4. Open Visual Studio, switch concepts, and download the image brief or show an owned image. A paid image request requires owner approval and verified credentials.
5. Show the X, Instagram and YouTube versions and set a planned date. Publication takes place manually on the chosen platform.

The [original Day 07 recording](day-07-demo.mp4) shows v0.1.0. The [screenshots](screenshots) show the updated workspace. Both use the fixture text provider. See the [demo draft](demo-linkedin.txt) and [verification record](../BUILD_STATUS.md).

## Owner review

- Review the MIT proposal and copyright line. Approve the final license and update the package metadata before public distribution.
- Verify the Day 07 provider configuration and authorize any paid API checks. The demo mode uses no paid text requests.
- Set up a private vulnerability reporting channel and review the feature matrix before tagging or announcing a release.
