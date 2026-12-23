import crypto from 'crypto';
import { runReminderSweep } from '../../src/lib/reminderScheduler.ts';

/**
 * Netlify Background Function (15-minute async limit, 256 KB payload cap).
 * Used when manual/external cron triggers or larger user batches exceed the 30s
 * Scheduled Function window. Protected by CRON_SECRET.
 */
export default async function handler(req: Request): Promise<Response> {
  const configuredSecret = (process.env.CRON_SECRET || '').trim();
  if (!configuredSecret) {
    return new Response(JSON.stringify({ error: 'CRON_SECRET is not configured.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const authHeader = req.headers.get('authorization') || '';
  const provided = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const expectedBuf = Buffer.from(configuredSecret);
  const providedBuf = Buffer.from(provided);
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return new Response(JSON.stringify({ error: 'Unauthorized.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const summary = await runReminderSweep();
    console.log('[reminders-worker-background] Sweep completed:', JSON.stringify(summary));
    return new Response(JSON.stringify({ ok: true, ...summary }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[reminders-worker-background] Failed:', err instanceof Error ? err.message : String(err));
    return new Response(JSON.stringify({ ok: false }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
