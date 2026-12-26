const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-hub-signature-256",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function config(key: string): Promise<string | null> {
  const base = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !service) throw new Error("Supabase runtime configuration is unavailable");
  const url = new URL("/rest/v1/whatsmistank_configuration", base);
  url.searchParams.set("select", "config_value");
  url.searchParams.set("config_key", `eq.${key}`);
  url.searchParams.set("limit", "1");
  const res = await fetch(url, { headers: { apikey: service, Authorization: `Bearer ${service}` } });
  if (!res.ok) throw new Error("Unable to read WhatsMistank configuration");
  const rows = await res.json();
  return rows?.[0]?.config_value ?? null;
}

async function rest(path: string, method: string, body?: unknown, prefer?: string): Promise<Response> {
  const base = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !service) throw new Error("Supabase runtime configuration is unavailable");
  const headers: Record<string, string> = { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json" };
  if (prefer) headers.Prefer = prefer;
  return fetch(new URL(`/rest/v1/${path}`, base), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

async function verifySignature(raw: string, header: string | null, secret: string): Promise<boolean> {
  if (!header?.startsWith("sha256=")) return false;
  const supplied = header.slice(7).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(supplied)) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const expected = Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
  return constantTimeEqual(expected, supplied);
}

function bodyText(m: Record<string, any>): string | null {
  return m.text?.body ?? m.image?.caption ?? m.video?.caption ?? m.document?.caption ??
    m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? m.button?.text ?? null;
}

async function saveInbound(m: Record<string, any>) {
  const row = { wamid: m.id ?? null, phone_number: m.from, direction: "inbound", message_type: m.type ?? "unknown", message_body: bodyText(m), status: "received", payload: m, updated_at: new Date().toISOString() };
  const r = await rest("whatsmistank_messages?on_conflict=wamid", "POST", row, "resolution=merge-duplicates,return=minimal");
  if (!r.ok) throw new Error("Could not persist inbound message");
}


async function dispatchPush(m: Record<string, any>, contacts: Record<string, any>[]) {
  if (!m.id || !m.from) return;
  const base = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !service) throw new Error("Supabase runtime configuration is unavailable");
  const contact = contacts.find(c => c.wa_id === m.from);
  const response = await fetch(new URL("/functions/v1/whatsmistank-push", base), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: service,
      Authorization: `Bearer ${service}`,
    },
    body: JSON.stringify({
      action: "dispatch",
      message: {
        wamid: m.id,
        phoneNumber: m.from,
        senderName: contact?.profile?.name ?? null,
        body: bodyText(m) ?? (m.type ? `Pesan ${m.type}` : "Pesan WhatsApp baru"),
      },
    }),
  });
  if (!response.ok) throw new Error("Push notification dispatch failed");
}

async function dispatchInteractiveReply(action: "auto_welcome" | "interactive_reply", m: Record<string, any>) {
  if (!m.id || !m.from) return;
  const base = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !service) throw new Error("Supabase runtime configuration is unavailable");
  const response = await fetch(new URL("/functions/v1/whatsmistank-interactive-reply", base), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: service,
      Authorization: "Bearer " + service,
    },
    body: JSON.stringify({ action, message: m }),
  });
  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error("Interactive Reply dispatch failed: " + response.status + " " + details.slice(0, 200));
  }
}

async function updateStatus(s: Record<string, any>) {
  if (!s.id) return;
  const q = new URLSearchParams({ wamid: `eq.${s.id}` });
  const r = await rest(`whatsmistank_messages?${q}`, "PATCH", { status: s.status ?? "unknown", updated_at: new Date().toISOString() }, "return=minimal");
  if (!r.ok) throw new Error("Could not update message status");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    if (req.method === "GET") {
      const url = new URL(req.url);
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");
      const verifyToken = await config("WHATSAPP_VERIFY_TOKEN");
      if (mode === "subscribe" && token && verifyToken && constantTimeEqual(token, verifyToken) && challenge !== null) {
        return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
      }
      return new Response("Forbidden", { status: 403 });
    }
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    const appSecret = await config("WHATSAPP_APP_SECRET");
    const businessAccountId = await config("WHATSAPP_BUSINESS_ACCOUNT_ID");
    if (!appSecret || !businessAccountId) return json({ error: "Webhook configuration is incomplete" }, 503);
    const raw = await req.text();
    if (!await verifySignature(raw, req.headers.get("X-Hub-Signature-256"), appSecret)) return json({ error: "Invalid webhook signature" }, 401);
    let payload: Record<string, any>;
    try { payload = JSON.parse(raw); } catch { return json({ error: "Invalid JSON payload" }, 400); }
    for (const entry of payload.entry ?? []) {
      if (entry.id && entry.id !== businessAccountId) continue;
      for (const change of entry.changes ?? []) {
        const value = change.value ?? {};
        for (const message of value.messages ?? []) {
          await saveInbound(message);
          if (message.type === "interactive" && message.interactive?.type === "button_reply" && typeof message.interactive.button_reply?.id === "string") {
            EdgeRuntime.waitUntil(dispatchInteractiveReply("interactive_reply", message).catch(replyError => {
              console.error("WhatsMistank interactive reply dispatch skipped:", replyError instanceof Error ? replyError.message : "unknown");
            }));
          }
          EdgeRuntime.waitUntil(dispatchInteractiveReply("auto_welcome", message).catch(welcomeError => {
            console.error("WhatsMistank automatic welcome dispatch skipped:", welcomeError instanceof Error ? welcomeError.message : "unknown");
          }));
          EdgeRuntime.waitUntil(dispatchPush(message, value.contacts ?? []).catch(pushError => {
            console.error("WhatsMistank push dispatch skipped:", pushError instanceof Error ? pushError.message : "unknown");
          }));
        }
        for (const status of value.statuses ?? []) await updateStatus(status);
      }
    }
    return json({ received: true });
  } catch (error) {
    console.error("WhatsMistank webhook error:", error instanceof Error ? error.message : "unknown");
    return json({ error: "Webhook processing failed" }, 500);
  }
});

export {};
