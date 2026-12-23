import { getStore } from '@netlify/blobs';

const BLOBS_STORE_NAME = 'recipe-uploads';
const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+\.(webp|jpg|jpeg|png)$/;

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const url = new URL(req.url);
  const rawPath = url.pathname
    .replace(/^\/\.netlify\/functions\/media-upload-serve\/?/, '')
    .replace(/^\/media\/uploads\/?/, '');
  let filename = '';
  try {
    filename = decodeURIComponent(rawPath).trim();
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid filename encoding.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (!SAFE_FILENAME_RE.test(filename)) {
    return new Response(JSON.stringify({ error: 'Invalid recipe image filename.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const store = getStore(BLOBS_STORE_NAME);
    const data = await store.get(filename, { type: 'arrayBuffer' });
    if (!data) {
      return new Response(JSON.stringify({ error: 'Recipe image not found.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const contentType = filename.endsWith('.png')
      ? 'image/png'
      : filename.endsWith('.jpg') || filename.endsWith('.jpeg')
        ? 'image/jpeg'
        : 'image/webp';

    return new Response(req.method === 'HEAD' ? null : data, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error('[media-upload-serve] Failed to read blob:', err instanceof Error ? err.message : String(err));
    return new Response(JSON.stringify({ error: 'Unable to load recipe image.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
