import type { APIRoute } from 'astro';

// On-demand serverless function so API credentials stay strictly server-side.
export const prerender = false;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

export const POST: APIRoute = async ({ request }) => {
  const apiKey = process.env.BEEHIIV_API_KEY || import.meta.env.BEEHIIV_API_KEY;
  const pubId = process.env.BEEHIIV_PUBLICATION_ID || import.meta.env.BEEHIIV_PUBLICATION_ID;

  let email = '';
  let honeypot = '';

  const contentType = request.headers.get('content-type') || '';
  try {
    if (contentType.includes('application/json')) {
      const data = await request.json();
      email = String(data?.email || '').trim();
      honeypot = String(data?.company || '').trim();
    } else {
      const form = await request.formData();
      email = String(form.get('email') || '').trim();
      honeypot = String(form.get('company') || '').trim();
    }
  } catch {
    return json({ ok: false, error: 'Invalid request payload.' }, 400);
  }

  // Silently swallow obvious bot submissions that fill the hidden honeypot field.
  if (honeypot) {
    return json({ ok: true });
  }

  if (!email || !EMAIL_RE.test(email) || email.length > 254) {
    return json({ ok: false, error: 'Please enter a valid email address.' }, 400);
  }

  if (!apiKey || !pubId) {
    console.error('[subscribe] Missing BEEHIIV_API_KEY or BEEHIIV_PUBLICATION_ID env var.');
    return json(
      { ok: false, error: 'Newsletter sign-ups are not configured yet. Please try again shortly.' },
      503
    );
  }

  const referer = request.headers.get('referer') || 'https://traveloldhollywood.com';

  try {
    const res = await fetch(
      `https://api.beehiiv.com/v2/publications/${encodeURIComponent(pubId)}/subscriptions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          email,
          reactivate_existing: true,
          send_welcome_email: true,
          utm_source: 'traveloldhollywood.com',
          utm_medium: 'boarding_pass',
          referring_site: referer,
        }),
      }
    );

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error('[subscribe] Beehiiv error:', res.status, detail.slice(0, 300));
      return json(
        { ok: false, error: 'Could not complete your booking just now. Please try again.' },
        502
      );
    }

    return json({ ok: true });
  } catch (err) {
    console.error('[subscribe] Network error calling Beehiiv:', err);
    return json(
      { ok: false, error: 'Could not reach the telegraph office. Please try again shortly.' },
      502
    );
  }
};
