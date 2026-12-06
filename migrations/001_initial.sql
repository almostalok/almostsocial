CREATE TABLE brand_profiles (
 id TEXT PRIMARY KEY, profile_json TEXT NOT NULL CHECK(json_valid(profile_json)),
 inferred_style_json TEXT CHECK(inferred_style_json IS NULL OR json_valid(inferred_style_json)),
 inferred_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE writing_samples (
 id TEXT PRIMARY KEY, brand_id TEXT NOT NULL REFERENCES brand_profiles(id) ON DELETE CASCADE,
 platform TEXT NOT NULL, text TEXT NOT NULL, user_provided INTEGER NOT NULL DEFAULT 1 CHECK(user_provided=1), created_at TEXT NOT NULL
);
CREATE INDEX samples_brand ON writing_samples(brand_id);
CREATE TABLE sources (
 id TEXT PRIMARY KEY, brand_id TEXT NOT NULL REFERENCES brand_profiles(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('rss','manual')), title TEXT NOT NULL, url TEXT, normalized_url TEXT, note TEXT,
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), last_checked_at TEXT, error TEXT, created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX sources_unique_rss ON sources(brand_id, normalized_url) WHERE kind='rss';
CREATE TABLE runs (
 id TEXT PRIMARY KEY, brand_id TEXT NOT NULL REFERENCES brand_profiles(id) ON DELETE CASCADE,
 state TEXT NOT NULL CHECK(state IN ('queued','researching','ranking','awaiting_topic','briefing','drafting','reviewing','preparing_visual','completed','partial_complete','failed','cancelled')),
 input_json TEXT NOT NULL CHECK(json_valid(input_json)), brand_snapshot_json TEXT NOT NULL CHECK(json_valid(brand_snapshot_json)),
 selected_topic_id TEXT REFERENCES topic_candidates(id) ON DELETE SET NULL,
 workflow_version TEXT NOT NULL, cancellation_requested INTEGER NOT NULL DEFAULT 0, calls_used INTEGER NOT NULL DEFAULT 0,
 calls_limit INTEGER NOT NULL, created_at TEXT NOT NULL, finished_at TEXT, deleted_at TEXT,
 UNIQUE(brand_id,id)
);
CREATE INDEX runs_state ON runs(state, created_at);
CREATE TABLE evidence (
 id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
 source_id TEXT REFERENCES sources(id) ON DELETE SET NULL, canonical_url TEXT, title TEXT NOT NULL,
 excerpt TEXT NOT NULL, published_at TEXT, retrieved_at TEXT NOT NULL,
 evidence_type TEXT NOT NULL CHECK(evidence_type IN ('rss','manual','search','demo')),
 metadata_json TEXT NOT NULL CHECK(json_valid(metadata_json)), hash TEXT NOT NULL,
 UNIQUE(run_id,hash)
);
CREATE UNIQUE INDEX evidence_urls ON evidence(run_id,canonical_url) WHERE canonical_url IS NOT NULL;
CREATE TABLE topic_candidates (
 id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
 title TEXT NOT NULL, angle TEXT NOT NULL, rationale TEXT NOT NULL, score_json TEXT NOT NULL CHECK(json_valid(score_json)),
 evidence_ids_json TEXT NOT NULL CHECK(json_valid(evidence_ids_json)), limitations TEXT NOT NULL
);
CREATE INDEX candidates_run ON topic_candidates(run_id);
CREATE TABLE drafts (
 id TEXT PRIMARY KEY, brand_id TEXT NOT NULL REFERENCES brand_profiles(id) ON DELETE CASCADE,
 run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE, platform TEXT NOT NULL, format TEXT NOT NULL,
 title TEXT NOT NULL, current_revision_id TEXT REFERENCES revisions(id) ON DELETE SET NULL,
 approved_revision_id TEXT REFERENCES revisions(id) ON DELETE SET NULL,
 status TEXT NOT NULL CHECK(status IN ('review','approved','posted')), planned_at TEXT, planned_timezone TEXT,
 external_post_url TEXT, posted_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 UNIQUE(run_id,platform)
);
CREATE INDEX drafts_planned ON drafts(brand_id,planned_at);
CREATE INDEX drafts_status ON drafts(brand_id,status,updated_at);
CREATE TABLE revisions (
 id TEXT PRIMARY KEY, draft_id TEXT NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
 parent_revision_id TEXT REFERENCES revisions(id) ON DELETE SET NULL,
 content_json TEXT NOT NULL CHECK(json_valid(content_json)), brief_json TEXT NOT NULL CHECK(json_valid(brief_json)),
 review_json TEXT CHECK(review_json IS NULL OR json_valid(review_json)), source_refs_json TEXT NOT NULL CHECK(json_valid(source_refs_json)),
 author_type TEXT NOT NULL CHECK(author_type IN ('ai','user','restore')), created_at TEXT NOT NULL
);
CREATE INDEX revisions_draft ON revisions(draft_id,created_at);
CREATE TABLE step_jobs (
 id TEXT PRIMARY KEY, run_id TEXT REFERENCES runs(id) ON DELETE CASCADE,
 brand_id TEXT NOT NULL REFERENCES brand_profiles(id) ON DELETE CASCADE,
 draft_id TEXT REFERENCES drafts(id) ON DELETE CASCADE,
 step_key TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE,
 state TEXT NOT NULL CHECK(state IN ('queued','running','succeeded','failed','retry_wait','cancelled')),
 attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL, available_at TEXT NOT NULL,
 lease_owner TEXT, lease_until TEXT, started_at TEXT, finished_at TEXT,
 input_json TEXT NOT NULL CHECK(json_valid(input_json)), output_json TEXT CHECK(output_json IS NULL OR json_valid(output_json)),
 error_json TEXT CHECK(error_json IS NULL OR json_valid(error_json)), usage_json TEXT CHECK(usage_json IS NULL OR json_valid(usage_json)),
 calls_used INTEGER NOT NULL DEFAULT 0, calls_limit INTEGER NOT NULL,
 cancellation_requested INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX jobs_claim ON step_jobs(state,available_at);
CREATE INDEX jobs_run ON step_jobs(run_id);
CREATE INDEX jobs_draft ON step_jobs(draft_id);
CREATE INDEX jobs_brand ON step_jobs(brand_id);
CREATE TABLE assets (
 id TEXT PRIMARY KEY, brand_id TEXT NOT NULL REFERENCES brand_profiles(id) ON DELETE CASCADE,
 storage_key TEXT NOT NULL UNIQUE, mime TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL,
 bytes INTEGER NOT NULL, sha256 TEXT NOT NULL, origin TEXT NOT NULL CHECK(origin IN ('upload','generated')),
 prompt TEXT, alt_text TEXT NOT NULL, provider_metadata_json TEXT NOT NULL CHECK(json_valid(provider_metadata_json)),
 created_at TEXT NOT NULL
);
CREATE INDEX assets_brand ON assets(brand_id,created_at);
CREATE TABLE draft_assets (
 draft_id TEXT NOT NULL REFERENCES drafts(id) ON DELETE CASCADE, asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
 sort_order INTEGER NOT NULL, PRIMARY KEY(draft_id,asset_id)
);
CREATE INDEX draft_assets_asset ON draft_assets(asset_id);
CREATE TABLE feedback (
 id TEXT PRIMARY KEY, brand_id TEXT NOT NULL REFERENCES brand_profiles(id) ON DELETE CASCADE,
 draft_revision_id TEXT REFERENCES revisions(id) ON DELETE SET NULL,
 kind TEXT NOT NULL CHECK(kind IN ('accept','reject','edit')), details TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX feedback_brand ON feedback(brand_id,created_at);
CREATE TABLE events (
 id TEXT PRIMARY KEY, run_id TEXT REFERENCES runs(id) ON DELETE CASCADE,
 job_id TEXT REFERENCES step_jobs(id) ON DELETE CASCADE, type TEXT NOT NULL, public_message TEXT NOT NULL,
 metadata_json TEXT NOT NULL CHECK(json_valid(metadata_json)), created_at TEXT NOT NULL
);
CREATE INDEX events_run ON events(run_id,created_at);
CREATE TABLE submissions (
 brand_id TEXT NOT NULL REFERENCES brand_profiles(id) ON DELETE CASCADE, scope TEXT NOT NULL, key TEXT NOT NULL,
 resource_id TEXT NOT NULL, request_hash TEXT NOT NULL, created_at TEXT NOT NULL,
 PRIMARY KEY(brand_id,scope,key)
);
