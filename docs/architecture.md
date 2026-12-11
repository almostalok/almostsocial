# Architecture and operation

Node.js 24, Next.js App Router, React, strict TypeScript, Zod, SQLite and Sharp power the workspace. One Node process serves Next.js pages, mounts the existing Express API at `/api`, and runs the persisted queue. npm versions are pinned in the lockfile.

The landing page is served at `/`, with the application entry at `/workspace`. A sample selection passes a predefined identifier into the app and prefills a brief after onboarding if setup is needed. The landing assets and shared SVG mark are served locally. [Routes and visual conventions](../design.md)

```mermaid
flowchart LR
  Browser --> Pages[Next.js pages]
  Browser --> API[Same-origin API]
  API --> DB[(SQLite)]
  Queue[Job runner] --> DB
  Queue --> Providers[RSS, text, search, image]
  API --> Assets[Local asset directory]
  Queue --> Assets
```

The API and job runner share `DATA_DIR` and apply numbered migrations under an immediate SQLite transaction. SQLite uses foreign keys, WAL and a busy timeout. Use local storage. The runner claims jobs atomically with a renewable lease. It checkpoints each completed platform output and commits results and downstream enqueues together. Provider requests can complete shortly before a local failure, so external execution cannot be guaranteed exactly once.

Research stores evidence and ranks topics, then pauses for selection. The brief, writing and review steps operate per platform. Reviewed drafts are saved before visual concepts. A visual failure can leave a partially complete run with accessible drafts. Each run preserves the brand snapshot and the workflow version that identifies its contracts and prompts. Planned dates are UTC instants with the timezone used for planning. Ambiguous or skipped local times at DST changes are rejected.

## API conventions

- Reads return JSON, except exports and media. Lists accept `limit` and `offset`. Queued operations return HTTP 202.
- Read `GET /api/bootstrap` first. Mutations send its cookie, the `X-CSRF-Token` header, and a same-origin `Origin`. Generation submits accept an `Idempotency-Key`. A reused key with different data returns HTTP 409.
- Errors use `{error:{code,message,requestId,retryable}}`. Poll `GET /api/runs/:id` for workflow state and `GET /api/jobs/:id` for standalone jobs.
- `/api/brand`, `/api/brand/samples`, `/api/brand/feedback`, and `/api/sources` manage workspace inputs. `/api/brand/style` and `/api/providers/test` enqueue explicit jobs.
- `/api/runs/:id/select-topic`, `/cancel` and `/retry` operate on existing runs. Retry is available for eligible failed steps within the remaining request budget.
- `/api/drafts/:id` reads and edits persisted revisions. Dedicated actions review and regenerate a revision, restore history, approve, plan, log manual publication and export text.
- `/api/assets/upload` takes `application/octet-stream`, a `draftId` query parameter, a URI-encoded `X-Asset-Alt` value and `X-Asset-Rights: owned`.
- `GET /api/export` streams a ZIP with a JSON manifest and attached files. Automatic import is outside v0.1.

## Backup and deletion

Stop the app and copy the full `DATA_DIR` or named volume for a restorable backup. Include the database and `assets/` folder. Keep a copy before upgrading. To restore, stop the app, save the current data directory separately, and copy the backup into its place with the app user's permissions. Start the app, check `/api/health`, and open a saved draft and an attachment. A workspace with unknown migrations needs a compatible app version or a compatible backup.

The workspace export ZIP contains a JSON manifest and media files. Run it with the workspace idle to avoid removing files while the export streams. Use the full data-directory backup for restores.

Deleting a draft or attachment removes asset files after the last reference. Deleting a run also deletes its drafts. Workspace deletion removes brand data, tracked assets, history and drafts. A deleted profile sample may remain in historical run snapshots until those runs are deleted. Old backups and disk-level recovery are governed separately. A process interruption between an asset write and database commit can leave an orphan file. Compare the UUID-named files against the assets table with the app stopped.

## Failure recovery

Check the server log and data-directory permissions if a job stays queued. App restart recovers expired leases. A failed eligible step exposes a retry action. An invalid structured output can indicate a model that does not support the requested schema. Feed errors appear with run evidence and source settings.
