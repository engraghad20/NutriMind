import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const TRANSIENT_POOL_CODES = new Set([
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNABORTED',
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now
  '08000', // connection_exception
  '08003', // connection_does_not_exist
  '08006', // connection_failure
]);

export function isTransientSqlConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  if (e.code && TRANSIENT_POOL_CODES.has(e.code)) return true;
  const msg = String(e.message || '');
  return (
    msg.includes('Connection terminated unexpectedly') ||
    msg.includes('Client has encountered a connection error') ||
    msg.includes('terminating connection due to administrator command') ||
    msg.includes('ECONNRESET')
  );
}

function resolveSslConfig(connectionString: string | undefined): { rejectUnauthorized: boolean } | undefined {
  if (!connectionString) return undefined;
  const lower = connectionString.toLowerCase();
  if (lower.includes('sslmode=disable') || process.env.PGSSLMODE === 'disable') {
    return undefined;
  }
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return undefined;
    }
    if (
      lower.includes('sslmode=require') ||
      lower.includes('sslmode=verify-') ||
      process.env.NODE_ENV === 'production' ||
      process.env.NETLIFY
    ) {
      return {
        rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
      };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const isServerless = Boolean(
      process.env.NETLIFY ||
        process.env.AWS_LAMBDA_FUNCTION_NAME ||
        process.env.LAMBDA_TASK_ROOT
    );

    const poolConfig = process.env.SQL_HOST
      ? {
          host: process.env.SQL_HOST,
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
        }
      : process.env.DATABASE_URL
        ? {
            connectionString: process.env.DATABASE_URL,
            ssl: resolveSslConfig(process.env.DATABASE_URL),
          }
        : {
            host: process.env.PGHOST,
            port: process.env.PGPORT ? Number(process.env.PGPORT) : undefined,
            user: process.env.PGUSER,
            password: process.env.PGPASSWORD,
            database: process.env.PGDATABASE,
          };

    const configuredMax = Number(process.env.DB_POOL_MAX);
    const defaultMax = isServerless ? 3 : 10;
    const maxConnections =
      Number.isInteger(configuredMax) && configuredMax >= 1 && configuredMax <= 20
        ? configuredMax
        : defaultMax;

    global._postgresPool = new Pool({
      ...poolConfig,
      min: 0,
      max: maxConnections,
      idleTimeoutMillis: isServerless ? 10000 : 15000,
      connectionTimeoutMillis: 15000,
      statement_timeout: 15000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      allowExitOnIdle: true,
    });

    global._postgresPool.on('error', (err) => {
      // pg.Pool automatically evicts errored idle clients and opens fresh ones on demand.
      // Avoid dumping raw Error/socket internals to stderr for routine idle/scale-to-zero drops.
      if (isTransientSqlConnectionError(err)) {
        console.warn(
          '[SQL Pool] Recycled idle connection after server/network close:',
          err instanceof Error ? err.message : String(err)
        );
        return;
      }
      console.error(
        'Unexpected SQL pool error:',
        err instanceof Error ? err.message : String(err)
      );
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });

export async function closePoolGracefully(): Promise<void> {
  if (global._postgresPool) {
    const activePool = global._postgresPool;
    global._postgresPool = undefined;
    try {
      await activePool.end();
    } catch {
      // Ignore errors while draining on shutdown
    }
  }
}
