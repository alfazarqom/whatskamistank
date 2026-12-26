import { getInteractiveReply, isButtonReply, isWithinCustomerServiceWindow } from './_shared/interactive-reply.mjs';

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

async function rest(path: string, method: string, body?: unknown, prefer?: string): Promise<Response> {
  const base = Deno.env.get('SUPABASE_URL');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!base || !service) throw new Error('Supabase runtime configuration is unavailable');
  const headers: Record<string, string> = {
    apikey: service,
    Authorization: 'Bearer ' + service,
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;
  return fetch(new URL('/rest/v1/' + path, base), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function config(key: string): Promise<string | null> {
  const base = Deno.env.get('SUPABASE_URL');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!base || !service) throw new Error('Supabase runtime configuration is unavailable');
  const url = new URL('/rest/v1/whatsmistank_configuration', base);
  url.searchParams.set('select', 'config_value');
  url.searchParams.set('config_key', 'eq.' + key);
  url.searchParams.set('limit', '1');
  const response = await fetch(url, { headers: { apikey: service, Authorization: 'Bearer ' + service } });
  if (!response.ok) throw new Error('Unable to read configuration ' + key);
  const rows = await response.json();
  return rows?.[0]?.config_value ?? null;
}

async function claimInbound(message: Record<string, any>): Promise<boolean> {
  const response = await rest(
    'whatsmistank_interactive_replies?on_conflict=inbound_wamid',
    'POST',
    {
      inbound_wamid: message.id,
      phone_number: message.from,
      button_id: message.interactive.button_reply.id,
      status: 'processing',
    },
    'resolution=ignore-duplicates,return=representation',
  );
  if (!response.ok) throw new Error('Could not claim interactive reply');
  const rows = await response.json().catch(() => []);
  return Array.isArray(rows) && rows.length > 0;
}

async function updateClaim(inboundWamid: string, values: Record<string, unknown>) {
  const query = new URLSearchParams({ inbound_wamid: 'eq.' + inboundWamid });
  const response = await rest('whatsmistank_interactive_replies?' + query, 'PATCH', {
    ...values,
    updated_at: new Date().toISOString(),
  }, 'return=minimal');
  if (!response.ok) throw new Error('Could not update interactive reply state');
}

async function saveOutbound(message: Record<string, any>, request: Record<string, any>, result: Record<string, any>, replyText: string) {
  const wamid = result.messages?.[0]?.id;
  const response = await rest('whatsmistank_messages', 'POST', {
    wamid: wamid ?? null,
    phone_number: message.from,
    direction: 'outbound',
    message_type: 'text',
    message_body: replyText,
    status: result.messages?.[0]?.message_status ?? 'sent',
    payload: {
      request,
      response: result,
      interactive_reply: {
        inbound_wamid: message.id,
        button_id: message.interactive.button_reply.id,
      },
    },
    updated_at: new Date().toISOString(),
  }, 'return=minimal');
  if (!response.ok) throw new Error('Could not persist outbound interactive reply');
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!service || req.headers.get('authorization') !== 'Bearer ' + service) {
    return json({ error: 'Forbidden' }, 403);
  }

  let claimedWamid: string | null = null;
  try {
    let input: Record<string, any>;
    try {
      input = await req.json();
    } catch {
      return json({ error: 'Request body must be valid JSON' }, 400);
    }

    const message = input?.message;
    if (!isButtonReply(message) || typeof message.id !== 'string' || !message.id || typeof message.from !== 'string' || !message.from) {
      return json({ error: 'A valid WhatsApp button_reply message is required' }, 400);
    }

    const replyText = getInteractiveReply(message.interactive.button_reply.id);
    if (!replyText) return json({ success: true, status: 'ignored_unknown_button' });

    const claimed = await claimInbound(message);
    if (!claimed) return json({ success: true, status: 'duplicate' });
    claimedWamid = message.id;

    if (!isWithinCustomerServiceWindow(message.timestamp)) {
      await updateClaim(message.id, { status: 'skipped' });
      claimedWamid = null;
      return json({ success: true, status: 'outside_customer_service_window' });
    }

    const [accessToken, phoneNumberId, graphVersion] = await Promise.all([
      config('WHATSAPP_ACCESS_TOKEN'),
      config('WHATSAPP_PHONE_NUMBER_ID'),
      config('WHATSAPP_GRAPH_API_VERSION'),
    ]);
    if (!accessToken || !phoneNumberId || !graphVersion || !/^v\d+\.\d+$/.test(graphVersion)) {
      await updateClaim(message.id, { status: 'failed' });
      claimedWamid = null;
      return json({ error: 'WhatsApp send configuration is incomplete or invalid' }, 503);
    }

    const request = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: message.from,
      type: 'text',
      text: { preview_url: false, body: replyText },
    };

    let response: Response;
    let result: Record<string, any>;
    try {
      response = await fetch('https://graph.facebook.com/' + graphVersion + '/' + phoneNumberId + '/messages', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(15000),
      });
      result = await response.json().catch(() => ({}));
    } catch (error) {
      await updateClaim(message.id, { status: 'unknown' });
      claimedWamid = null;
      console.error('Interactive Reply delivery outcome is unknown:', error instanceof Error ? error.message : 'unknown');
      return json({ error: 'WhatsApp delivery outcome is unknown; automatic retry suppressed' }, 502);
    }

    if (!response.ok) {
      const status = response.status >= 500 ? 'unknown' : 'failed';
      await updateClaim(message.id, { status });
      claimedWamid = null;
      return json({ error: 'WhatsApp rejected the interactive reply', status: response.status }, 502);
    }

    const outboundWamid = result.messages?.[0]?.id;
    if (typeof outboundWamid !== 'string' || !outboundWamid) {
      await updateClaim(message.id, { status: 'unknown' });
      claimedWamid = null;
      return json({ error: 'WhatsApp response did not include a message ID' }, 502);
    }

    try {
      await saveOutbound(message, request, result, replyText);
    } catch (error) {
      console.error('Interactive Reply sent but persistence failed:', error instanceof Error ? error.message : 'unknown');
    }
    await updateClaim(message.id, { status: 'sent', outbound_wamid: outboundWamid });
    claimedWamid = null;
    return json({ success: true, status: 'sent', message_id: outboundWamid });
  } catch (error) {
    if (claimedWamid) {
      await updateClaim(claimedWamid, { status: 'unknown' }).catch(() => undefined);
    }
    console.error('Interactive Reply processing failed:', error instanceof Error ? error.message : 'unknown');
    return json({ error: 'Interactive Reply processing failed' }, 500);
  }
});
