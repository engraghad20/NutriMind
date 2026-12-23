import { runReminderSweep } from '../../src/lib/reminderScheduler.ts';

/**
 * Netlify Scheduled Function (Free plan friendly):
 * Runs every 15 minutes (96/day = ~2,880/mo) instead of every minute (~43,200/mo)
 * to stay comfortably within Netlify Free's 300 monthly credits while still delivering
 * timely timezone-aware reminders.
 */
export const config = {
  schedule: '*/15 * * * *',
};

export default async function handler(): Promise<Response> {
  try {
    const summary = await runReminderSweep();
    console.log('[reminders-scheduled] Sweep completed:', JSON.stringify(summary));
    return new Response(JSON.stringify({ ok: true, ...summary }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[reminders-scheduled] Sweep failed:', err instanceof Error ? err.message : String(err));
    return new Response(JSON.stringify({ ok: false, error: 'Reminder sweep failed.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
