# <img src="public/mark.svg" width="36" height="36" alt=""> AlmostSocial

AlmostSocial is a local editorial workspace for technical creators. Gather evidence, choose an angle, draft and review content for LinkedIn, X, Instagram, or YouTube, then export it for manual publication. Drafts, assets, and revision history are stored on your machine.

**Current version** v0.1.4. The latest published portable build is `ff59244`. It passed all 13 CI jobs and produced six packages for Windows, macOS, and Linux. [Verified build](https://github.com/almostalok/almostsocial/actions/runs/48599898445) · [Portable downloads](https://github.com/almostalok/almostsocial/actions/runs/48599898445#artifacts)

## Preview

Open the landing page, review an approved LinkedIn draft, and see its visual brief and planned date. The walkthrough uses the built-in demo workspace and shows the current split-A branding. [Watch or download the walkthrough](docs/demo-preview.mp4)

![AlmostSocial landing page with its cobalt split-A mark, coastal artwork, and sample brief picker](docs/screenshots/landing.webp)

<details>
<summary>View the workspace and Content Studio</summary>

![AlmostSocial workspace overview showing drafts, upcoming posts, and run activity](docs/screenshots/overview.png)

![AlmostSocial Content Studio showing a LinkedIn draft with its advisory review and evidence](docs/screenshots/studio.png)

</details>

Choose **Open workspace** on the landing page to enter `/workspace`. To start with a sample, choose an idea and select **Use this example**. The sample carries through brand setup and opens as an editable brief in **New content**. Generation begins when you submit the run.

## Quick start

### Portable app

1. Sign in to GitHub, open **Artifacts** in the verified build, and choose the archive for your operating system and processor. Each artifact contains the portable ZIP and its SHA-256 checksum. Windows, macOS, and glibc-based Linux have x64 and ARM64 builds. [Portable downloads](https://github.com/almostalok/almostsocial/actions/runs/48599898445#artifacts)
2. Extract the portable ZIP to a writable folder. Run **Start-AlmostSocial.cmd** on Windows, **Start-AlmostSocial.command** on macOS, or **./Start-AlmostSocial.sh** on Linux.
3. Choose **Open workspace** in your browser. If the browser stays closed, use the address printed in the launcher window. Stop the app with Ctrl+C.

The ZIP includes Node.js, SQLite, and the application libraries. The demo works offline without Docker, npm, separately installed runtimes, accounts, or API keys. It opens with four sample drafts and saves your work in `data/` next to the launcher. Build from your checkout to package the current source and branding. [Packaging instructions](CONTRIBUTING.md#portable-packages)

### Develop from source

Use Node.js 24 and npm. Claude Code, Codex, or Antigravity can also open the checkout and follow [AGENTS.md](AGENTS.md) to install dependencies and start the app.

> Read AGENTS.md, run `npm run setup`, and tell me the local URL once `/api/health` responds.

```sh
npm run setup
```

Choose **Open workspace** and set up your brand. Demo mode starts without an `.env` file. Stop the app with Ctrl+C and use `npm run dev` next time. For a production build, run `npm run build` followed by `npm start`. [Open locally](http://localhost:3000)

The database and images are saved in `data/`. A checkout with existing data continues using that directory. Set `PORT` in `.env` to choose a different local port.

### Docker demo

With Docker and Compose v2.24 or later, run `docker compose up --build -d --remove-orphans` and open [http://localhost:3000](http://localhost:3000). Compose uses a loopback port and a persistent named volume. `--remove-orphans` stops the retired worker container when upgrading from an earlier checkout. Run `docker compose stop` to stop the app.

### Live providers

Copy `.env.example` to `.env`, set `TEXT_PROVIDER=openai-compatible`, and choose a Chat Completions model with JSON output support. Supply an API key for a hosted service. Restart the app after changing settings. The UI labels demo fixtures and shows provider readiness. See [provider setup](docs/providers.md) for local models, Brave Search, and optional OpenAI images.

### First draft

1. Enter a brand name, audience, tone and timezone. Optionally add an owned writing sample. Test the text connection explicitly if desired.
2. Open **New content** or **Discover**. Enter a topic, choose formats, and add an evidence note or select saved feeds. Turn on optional providers only when you want those requests.
3. Open evidence records and compare candidates. Select an angle, then follow the timeline until your draft is saved.
4. In Content Studio, compare hooks, edit and save a new revision. Request an advisory review if desired. Approve the saved revision, then download or copy the text.
5. In Visual Studio, choose a concept and export the prompt, upload an image you own, or request a generated image when configured.
6. Save a planned date for the Calendar. After you publish the content yourself, use **Mark as posted** to log the publication.

## Verification and scope

The published build covers both browser scenarios and native smoke tests for all six portable targets. The current mark was verified locally on the landing page, onboarding screen, workspace sidebar, and favicon. [Verification record](BUILD_STATUS.md)

| Feature | Verification |
| --- | --- |
| Brand setup, samples, RSS, manual evidence and topic selection | Automated workflows and a live RSS feed check. |
| LinkedIn, X single/thread, Instagram caption/carousel/reel and YouTube | Structured formats and validation. The browser test exercises LinkedIn, X thread, Instagram carousel and YouTube. |
| Approval, revisions, publication log, calendar, exports and deletion | Automated tests and a production browser walkthrough. |
| Visual concept export and owned images | Tested prompt export, image validation and upload, and ZIP export. |
| Local model text via llama.cpp | A live LinkedIn run used Qwen2.5-0.5B-Instruct and real RSS. See the build status for the verification profile. |
| Hosted text, Brave Search and OpenAI GPT Image | Adapter checks use fixtures. Live credentialed checks are separate. |
| Publishing automation, remote account management and analytics | Future scope. |

See [BUILD_STATUS.md](BUILD_STATUS.md) for exact commands and provider results. X uses the official weighted text library, including URL weighting. LinkedIn and Instagram use workspace character warnings. Carousel, reel and YouTube packages are text for production. Verify claims against original evidence and check the platform’s publication requirements.

## Operations

- [Provider configuration and request accounting](docs/providers.md)
- [Design system and brand assets](design.md)
- [Architecture, API and local storage](docs/architecture.md)
- [Security and data handling](SECURITY.md)
- [Release notes and Day 07 walkthrough](docs/release.md)
- [Contributing and test commands](CONTRIBUTING.md)
- [MIT license proposal](LICENSE-PROPOSAL.md)

The source is public on GitHub. The proposed MIT license is pending owner approval.
