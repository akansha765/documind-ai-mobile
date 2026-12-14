import pg from 'pg';
import type { Config } from '../config.js';
import { migrate } from './migrations.js';

/** The tiny database surface the app needs. Implemented by node-postgres and PGlite. */
export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
  readonly kind: 'postgres' | 'pglite';
}

class PgDb implements Db {
  readonly kind = 'postgres' as const;
  constructor(private readonly pool: pg.Pool) {}
  async query<T>(sql: string, params: unknown[] = []) {
    const res = await this.pool.query(sql, params);
    return { rows: res.rows as T[] };
  }
  close() {
    return this.pool.end();
  }
}

class PgliteDb implements Db {
  readonly kind = 'pglite' as const;
  constructor(private readonly db: import('@electric-sql/pglite').PGlite) {}
  async query<T>(sql: string, params: unknown[] = []) {
    const res = await this.db.query<T>(sql, params);
    return { rows: res.rows };
  }
  close() {
    return this.db.close();
  }
}

/** Connects (or starts the embedded database) and runs migrations. */
export async function createDb(cfg: Pick<Config, 'DATABASE_URL' | 'PGLITE_DATA_DIR' | 'EMBEDDING_DIMS'>): Promise<Db> {
  let db: Db;
  if (cfg.DATABASE_URL) {
    db = new PgDb(new pg.Pool({ connectionString: cfg.DATABASE_URL, max: 10 }));
  } else {
    // Loaded lazily so production installs that use real Postgres never touch WASM.
    const { PGlite } = await import('@electric-sql/pglite');
    const { vector } = await import('@electric-sql/pglite-pgvector');
    db = new PgliteDb(new PGlite({ dataDir: cfg.PGLITE_DATA_DIR || undefined, extensions: { vector } }));
  }
  await migrate(db, cfg.EMBEDDING_DIMS);
  return db;
}

/** pgvector accepts vectors as '[1,2,3]' text literals. */
export function toVectorLiteral(v: number[]): string {
  return `[${v.map((x) => (Number.isFinite(x) ? x : 0)).join(',')}]`;
}
