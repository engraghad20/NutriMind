import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../src/db/index.ts';
import { aiAnalyses, aiMessages, users } from '../../src/db/schema.ts';
import { adminAuth } from '../../src/lib/firebase-admin.ts';
import {
  parseCookieHeader,
  sanitizePublicUser,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from '../../src/lib/localAuth.ts';
import { evaluateGuardrails } from '../../src/lib/ai/guardrails.ts';
import { retrieveAuthorizedContext } from '../../src/lib/ai/retrieval.ts';
import { streamNutritionAssistant } from '../../src/lib/gemini.ts';
import {
  consumeSharedRateLimit,
  extractSafeClientIp,
} from '../../src/middleware/security.ts';

const assistantSchema = z.object({
  message: z.string().min(1).max(1500),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().max(4000),
      })
    )
    .max(20)
    .default([]),
  lang: z.enum(['ar', 'en']).default('ar'),
  sharePersonalContext: z.boolean().default(true),
});

function jsonResponse(body: Record<string, unknown>, status: number, extraHeaders?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff',
      ...(extraHeaders || {}),
    },
  });
}

function hasSameOriginOrAjaxHeader(req: Request): boolean {
  const xrw = (req.headers.get('x-requested-with') || '').toLowerCase();
  if (xrw === 'xmlhttprequest' || xrw === 'nutrimind') return true;
  const origin = req.headers.get('origin') || '';
  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').split(',')[0].trim();
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

async function authenticateRequest(req: Request): Promise<{ id: number; displayName: string } | { error: string; status: number }> {
  const authHeader = req.headers.get('authorization') || '';
  let token = '';
  let fromCookie = false;

  if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookieHeader(req.headers.get('cookie') || undefined);
    if (cookies[SESSION_COOKIE_NAME]) {
      if (!hasSameOriginOrAjaxHeader(req)) {
        return { error: 'Cross-origin session check failed.', status: 403 };
      }
      token = cookies[SESSION_COOKIE_NAME];
      fromCookie = true;
    }
  }

  if (!token) {
    return { error: 'Authentication required.', status: 401 };
  }

  if (token.startsWith('nm1.')) {
    const verified = verifySessionToken(token);
    if (!verified) {
      return { error: 'Invalid or expired authentication session.', status: 401 };
    }
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.id, verified.userId))
      .limit(1);
    if (rows.length === 0 || rows[0].uid !== verified.uid) {
      return { error: 'Account no longer exists.', status: 401 };
    }
    if ((rows[0].tokenVersion ?? 1) !== (verified.tokenVersion ?? 1)) {
      return { error: 'Session has been revoked. Please sign in again.', status: 401 };
    }
    const pub = sanitizePublicUser(rows[0]);
    return { id: pub.id, displayName: pub.displayName };
  }

  if (fromCookie) {
    return { error: 'Invalid session cookie.', status: 401 };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);
    if (rows.length === 0) {
      return { error: 'User profile not initialized yet. Refresh and try again.', status: 401 };
    }
    const pub = sanitizePublicUser(rows[0]);
    return { id: pub.id, displayName: pub.displayName };
  } catch {
    return { error: 'Invalid authentication token.', status: 401 };
  }
}

/**
 * Netlify Functions v2 true streaming SSE endpoint for /api/ai/assistant.
 * Uses ReadableStream (60s execution limit, 20 MB streamed cap, zero buffering).
 */
export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const headerObj: Record<string, string> = {};
  req.headers.forEach((v, k) => {
    headerObj[k] = v;
  });
  const ip = extractSafeClientIp(headerObj);
  const rl = await consumeSharedRateLimit({
    key: `ai:${ip}`,
    windowMs: 10 * 60 * 1000,
    maxRequests: 30,
  });
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Too many requests. Please wait a moment and try again.', retryAfterSec: rl.retryAfterSec },
      429,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  let authUser: { id: number; displayName: string };
  try {
    const authRes = await authenticateRequest(req);
    if ('error' in authRes) {
      return jsonResponse({ error: authRes.error }, authRes.status);
    }
    authUser = authRes;
  } catch (err) {
    console.error('[ai-assistant-stream] Auth failed:', err instanceof Error ? err.message : String(err));
    return jsonResponse({ error: 'Authentication check failed.' }, 500);
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const parsed = assistantSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse({ error: 'Please enter a valid message.' }, 400);
  }

  const guardrails = evaluateGuardrails({
    message: parsed.data.message,
    history: parsed.data.history,
    uiLang: parsed.data.lang,
  });

  const encoder = new TextEncoder();
  const sseHeaders = {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
    'X-Content-Type-Options': 'nosniff',
  };

  if (guardrails.action === 'short_circuit' && guardrails.directReply) {
    await Promise.all([
      db.insert(aiMessages).values([
        {
          userId: authUser.id,
          role: 'user',
          text: parsed.data.message.trim(),
          verifiedSuggestions: [],
          lang: guardrails.lang,
        },
        {
          userId: authUser.id,
          role: 'model',
          text: guardrails.directReply,
          verifiedSuggestions: [],
          lang: guardrails.lang,
        },
      ]),
      db.insert(aiAnalyses).values({
        userId: authUser.id,
        analysisType: 'assistant',
        promptOrSummary: `[${guardrails.reason}] ${guardrails.sanitizedMessage.slice(0, 160)}`,
        resultJson: {
          guardrailReason: guardrails.reason,
          intent: guardrails.intent,
          replyLength: guardrails.directReply.length,
        },
        confidence: 'high',
      }),
    ]).catch((err) => {
      console.error('[ai-assistant-stream] Short-circuit persist error:', err instanceof Error ? err.message : String(err));
    });

    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(': connected\n\n'));
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ chunk: guardrails.directReply })}\n\n`));
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              verifiedSuggestions: [],
              meta: {
                lang: guardrails.lang,
                intent: guardrails.intent,
                guardrailReason: guardrails.reason,
                clinicalBoundary: guardrails.clinicalBoundary,
              },
            })}\n\n`
          )
        );
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`));
        controller.close();
      },
    });
    return new Response(body, { status: 200, headers: sseHeaders });
  }

  if (!process.env.GEMINI_API_KEY) {
    return jsonResponse(
      { error: 'AI service is not configured on the server.', code: 'AI_NOT_CONFIGURED' },
      503
    );
  }

  let context: Awaited<ReturnType<typeof retrieveAuthorizedContext>>;
  try {
    context = await retrieveAuthorizedContext({
      uid: authUser.id,
      displayName: authUser.displayName || undefined,
      message: guardrails.sanitizedMessage,
      history: parsed.data.history,
      lang: guardrails.lang,
      intent: guardrails.intent,
      sharePersonalContext: parsed.data.sharePersonalContext,
      excludedIngredients: guardrails.excludedIngredients,
    });
    await db.insert(aiMessages).values({
      userId: authUser.id,
      role: 'user',
      text: parsed.data.message.trim(),
      verifiedSuggestions: [],
      lang: guardrails.lang,
    });
  } catch (err) {
    console.error('[ai-assistant-stream] Context prep failed:', err instanceof Error ? err.message : String(err));
    return jsonResponse({ error: 'Assistant service is temporarily unavailable.', code: 'UPSTREAM_ERROR' }, 502);
  }

  const streamAbort = new AbortController();
  const onReqAbort = () => streamAbort.abort();
  req.signal.addEventListener('abort', onReqAbort, { once: true });

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };

      const timeoutId = setTimeout(() => streamAbort.abort(), 38_000);
      const heartbeatId = setInterval(() => safeEnqueue(': ping\n\n'), 10_000);

      try {
        safeEnqueue(': connected\n\n');
        const result = await streamNutritionAssistant({
          message: guardrails.sanitizedMessage,
          history: parsed.data.history,
          context,
          clinicalBoundary: guardrails.clinicalBoundary,
          excludedIngredients: guardrails.excludedIngredients,
          signal: streamAbort.signal,
          onChunk: (chunk) => safeEnqueue(`data: ${JSON.stringify({ chunk })}\n\n`),
        });

        if (result && result.cleanText.trim().length > 0) {
          await Promise.all([
            db.insert(aiMessages).values({
              userId: authUser.id,
              role: 'model',
              text: result.cleanText,
              verifiedSuggestions: result.verifiedSuggestions as unknown as Array<Record<string, unknown>>,
              lang: guardrails.lang,
            }),
            db.insert(aiAnalyses).values({
              userId: authUser.id,
              analysisType: 'assistant',
              promptOrSummary: guardrails.sanitizedMessage.slice(0, 200),
              resultJson: {
                intent: guardrails.intent,
                lang: guardrails.lang,
                replyLength: result.cleanText.length,
                verifiedSuggestionsCount: result.verifiedSuggestions.length,
              },
              confidence: 'high',
            }),
          ]);
        }

        safeEnqueue(
          `data: ${JSON.stringify({
            verifiedSuggestions: result?.verifiedSuggestions ?? [],
            meta: {
              lang: guardrails.lang,
              intent: guardrails.intent,
              guardrailReason: guardrails.reason,
              clinicalBoundary: guardrails.clinicalBoundary,
            },
          })}\n\n`
        );
        safeEnqueue(`data: ${JSON.stringify({ done: true })}\n\n`);
      } catch (err) {
        const errText = err instanceof Error ? err.message : '';
        const isRateLimit = errText.includes('429') || errText.includes('RESOURCE_EXHAUSTED');
        console.error('[ai-assistant-stream] Stream error:', errText.slice(0, 200));
        safeEnqueue(
          `data: ${JSON.stringify({
            error: isRateLimit
              ? 'AI rate limit reached temporarily. Please wait a moment and try again.'
              : 'Assistant stream ended early. Please try again.',
            code: isRateLimit ? 'RATE_LIMIT' : 'UPSTREAM_ERROR',
          })}\n\n`
        );
      } finally {
        clearTimeout(timeoutId);
        clearInterval(heartbeatId);
        req.signal.removeEventListener('abort', onReqAbort);
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      }
    },
    cancel() {
      streamAbort.abort();
    },
  });

  return new Response(stream, { status: 200, headers: sseHeaders });
}
