# AlmostSocial

AlmostSocial is a local editorial workspace for technical creators. Gather evidence, choose an angle, draft and review content for LinkedIn, X, Instagram, or YouTube, then export it for manual publication. Drafts, assets, and revision history are stored on your machine.

The landing page is at `/`. Choose **Open workspace** to enter the app or use a sample brief to start a draft. The visual system and component guidance live in [design.md](design.md).

## Quick start

### Portable app

Extract the full ZIP for your operating system and processor to a writable folder. Run **Start-AlmostSocial.cmd** on Windows, **Start-AlmostSocial.command** on macOS, or **./Start-AlmostSocial.sh** on Linux. AlmostSocial opens in your default browser. If you prefer to open it yourself, use the local address shown in the launcher window.

The ZIP includes Node.js, SQLite, and the application libraries. The demo works offline without Docker, npm, separately installed runtimes, accounts, or API keys. It opens with four sample drafts and saves your work in `data/` next to the launcher. Stop the app with Ctrl+C. See `START-HERE.txt` in the ZIP for blank workspaces and optional live generation. [Build a portable ZIP](CONTRIBUTING.md)

### Develop from source

Use Node.js 24 and npm. Claude Code, Codex, or Antigravity can also open the checkout and follow [AGENTS.md](AGENTS.md) to install dependencies and start the app.

> Read AGENTS.md, run `npm run setup`, and tell me the local URL once `/api/health` responds.

```sh
npm run setup
```

Open [http://localhost:3000](http://localhost:3000) and set up your brand. Demo mode is built in and starts without an `.env` file. Stop the app with Ctrl+C and use `npm run dev` next time. For a production build, run `npm run build` followed by `npm start`.

The database and images are saved in `data/`. A checkout with existing data continues using that directory. Set `PORT` in `.env` to choose a different local port.

### Docker demo

With Docker and Compose v2.24 or later, run `docker compose up --build -d --remove-orphans` and open [http://localhost:3000](http://localhost:3000). Compose uses a loopback port and a persistent named volume. `--remove-orphans` stops the retired worker container when upgrading from an earlier checkout. Run `docker compose stop` to stop the app.

### Live providers

Copy `.env.example` to `.env`, set `TEXT_PROVIDER=openai-compatible`, and choose a Chat Completions model with JSON output support. Supply an API key for a hosted service. Restart the app after changing settings. The UI labels demo fixtures and shows provider readiness. See [provider setup](docs/providers.md) for local models, Brave Search, and optional OpenAI images.

### First draft

![AlmostSocial overview showing drafts, upcoming posts and run activity in demo mode](docs/screenshots/overview.png)

1. Enter a brand name, audience, tone and timezone. Optionally add an owned writing sample. Test the text connection explicitly if desired.
2. Open **New content** or **Discover**. Enter a topic, choose formats, and add an evidence note or select saved feeds. Turn on optional providers only when you want those requests.
3. Open evidence records and compare candidates. Select an angle, then follow the timeline until your draft is saved.
4. In Content Studio, compare hooks, edit and save a new revision. Request an advisory review if desired. Approve the saved revision, then download or copy the text.
5. In Visual Studio, choose a concept and export the prompt, upload an image you own, or request a generated image when configured.
6. Save a planned date for the Calendar. After you publish the content yourself, use **Mark as posted** to log the publication.

## Verification and scope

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
- [Architecture, API and local storage](docs/architecture.md)
- [Security and data handling](SECURITY.md)
- [Release notes and Day 07 walkthrough](docs/release.md)
- [Contributing and test commands](CONTRIBUTING.md)
- [MIT license proposal](LICENSE-PROPOSAL.md)

The source is public on GitHub. The proposed MIT license is pending owner approval.
