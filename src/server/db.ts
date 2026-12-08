import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { chmodSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { profileSchema, type Profile } from '../shared/contracts.js';
import type { Config } from './config.js';
import { missing } from './config.js';

export const uuid = randomUUID;
export const now = () => new Date().toISOString();
export const isoAfter = (ms: number, epoch = Date.now()) => new Date(epoch + ms).toISOString();
export const json = (value: unknown) => JSON.stringify(value);
export function parse<T>(value: string): T { return JSON.parse(value) as T; }
export const nullable = <T>(value: string | null): T | null => value === null ? null : parse<T>(value);
export type Row = Record<string, unknown>;

export class Db {
  private db: DatabaseSync;
  constructor(cfg: Config) {
    mkdirSync(cfg.DATA_DIR, { recursive: true, mode: 0o700 });
    mkdirSync(join(cfg.DATA_DIR, 'assets'), { recursive: true, mode: 0o700 });
    const path = join(cfg.DATA_DIR,'almostsocial.sqlite');
    this.db = new DatabaseSync(path);
    try {
      chmodSync(path, 0o600);
      this.db.exec('PRAGMA busy_timeout=7000; PRAGMA foreign_keys=ON;');
      const migrations = new URL('../../migrations/', import.meta.url);
      const files = readdirSync(migrations).filter(file => /^\d+_[a-z_]+\.sql$/.test(file)).sort();
      this.transaction(() => {
        this.db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
        const applied = new Set(this.all<{version:string}>('SELECT version FROM schema_migrations').map(row => row.version));
        const known = new Set(files);
        if ([...applied].some(file => !known.has(file))) {
          throw new Error('This workspace has migrations that this version of AlmostSocial does not recognize. Use the version that last opened it or restore a compatible backup.');
        }
        for (const file of files) {
          if (applied.has(file)) continue;
          this.db.exec(readFileSync(new URL(file, migrations),'utf8'));
          this.run('INSERT INTO schema_migrations VALUES (?,?)',file,now());
        }
      });
      this.db.exec('PRAGMA journal_mode=WAL;');
    } catch (error) {
      this.db.close();
      throw error;
    }
  }
  close() { this.db.close(); }
  get<T = Row>(sql: string, ...args: SQLInputValue[]): T | undefined {
    return this.db.prepare(sql).get(...args) as T | undefined;
  }
  all<T = Row>(sql: string, ...args: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...args) as T[];
  }
  run(sql: string, ...args: SQLInputValue[]) {
    return this.db.prepare(sql).run(...args);
  }
  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}
export type BrandRow = { id:string; profile_json:string; inferred_style_json:string|null; inferred_at:string|null; created_at:string; updated_at:string };
export function brand(db: Db, create = true): BrandRow {
  const row = db.get<BrandRow>('SELECT * FROM brand_profiles LIMIT 1');
  if (row) return row;
  if (!create) throw missing('Brand');
  return db.transaction(() => {
    const existing = db.get<BrandRow>('SELECT * FROM brand_profiles LIMIT 1');
    if (existing) return existing;
    const timestamp = now();
    const created = { id:uuid(), profile_json:json(profileSchema.parse({name:'My brand'})), inferred_style_json:null, inferred_at:null, created_at:timestamp, updated_at:timestamp };
    db.run('INSERT INTO brand_profiles VALUES (?,?,?,?,?,?)',...Object.values(created));
    return created;
  });
}
export type Sample = { id: string; brand_id: string; platform: string; text: string; user_provided: number; created_at: string };
export type Snapshot = { profile: Profile; samples: Pick<Sample,'platform'|'text'>[]; feedback: { kind: string; details: string }[] };
export function snapshot(db: Db, row: BrandRow): Snapshot {
  return {
    profile: parse<Profile>(row.profile_json),
    samples: db.all('SELECT platform,text FROM writing_samples WHERE brand_id=? ORDER BY created_at DESC LIMIT 8',row.id),
    feedback: db.all('SELECT kind,details FROM feedback WHERE brand_id=? ORDER BY created_at DESC LIMIT 12',row.id),
  };
}
