const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png"]);

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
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
  return rows?.[0]?.config_value || null;
}

async function saveMessage(row: unknown) {
  const base = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !service) throw new Error("Supabase runtime configuration is unavailable");
  const res = await fetch(new URL("/rest/v1/whatsmistank_messages", base), {
    method: "POST",
    headers: { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(row),
  });
  if (!res.ok) console.error("Outbound message persistence failed:", res.status);
}

function normalizedImageType(value: string): string {
  return value.split(";")[0].trim().toLowerCase();
}

async function sendImage(to: string, file: File, caption: string, accessToken: string, phoneNumberId: string, graphVersion: string) {
  if (!ALLOWED_IMAGE_TYPES.has(normalizedImageType(file.type))) {
    return json({ error: "Format gambar harus JPEG atau PNG" }, 415);
  }
  if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
    return json({ error: "Ukuran gambar harus lebih dari 0 dan maksimal 5 MB" }, 413);
  }
  if (caption.length > 1024) return json({ error: "Caption maksimal 1024 karakter" }, 400);

  const uploadForm = new FormData();
  uploadForm.append("messaging_product", "whatsapp");
  uploadForm.append("file", file, file.name || "image");
  const uploadResponse = await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: uploadForm,
  });
  const uploadResult = await uploadResponse.json().catch(() => ({}));
  const mediaId = uploadResult?.id;
  if (!uploadResponse.ok || typeof mediaId !== "string" || !mediaId) {
    return json({ error: "Meta gagal menerima upload gambar", details: uploadResult }, 502);
  }

  const image: Record<string, string> = { id: mediaId };
  if (caption) image.caption = caption;
  const message = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "image",
    image,
  };
  const response = await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(message),
  });
  const result = await response.json().catch(() => ({}));
  const wamid = result.messages?.[0]?.id ?? null;
  await saveMessage({
    wamid,
    phone_number: to,
    direction: "outbound",
    message_type: "image",
    message_body: caption || null,
    status: response.ok ? (result.messages?.[0]?.message_status ?? "sent") : "failed",
    payload: { image, request: message, response: result },
    updated_at: new Date().toISOString(),
  });
  if (!response.ok) return json({ error: "Meta menolak pengiriman gambar", details: result }, 502);
  return json({ success: true, message_id: wamid, media_id: mediaId, meta: result });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const [accessToken, phoneNumberId, graphVersion] = await Promise.all([
      config("WHATSAPP_ACCESS_TOKEN"), config("WHATSAPP_PHONE_NUMBER_ID"), config("WHATSAPP_GRAPH_API_VERSION"),
    ]);
    if (!accessToken || !phoneNumberId || !graphVersion) return json({ error: "WhatsApp send configuration is incomplete" }, 503);
    if (!/^v\d+\.\d+$/.test(graphVersion)) return json({ error: "WhatsApp Graph API version is invalid" }, 503);

    const contentType = req.headers.get("content-type") || "";
    if (contentType.toLowerCase().includes("multipart/form-data")) {
      let form: FormData;
      try { form = await req.formData(); } catch { return json({ error: "Request upload tidak valid" }, 400); }
      const to = String(form.get("to") ?? "").trim();
      const type = String(form.get("type") ?? "");
      const caption = String(form.get("caption") ?? "");
      const file = form.get("file");
      if (!to || type !== "image" || !(file instanceof File)) {
        return json({ error: "Required fields: to, type=image, and file" }, 400);
      }
      return await sendImage(to, file, caption, accessToken, phoneNumberId, graphVersion);
    }

    let input: Record<string, any>;
    try { input = await req.json(); } catch { return json({ error: "Request body must be valid JSON" }, 400); }
    const to = String(input.to ?? "").trim();
    const type = input.type;
    if (!to || !["text", "template"].includes(type)) return json({ error: "Required fields: to and type (text or template)" }, 400);
    let message: Record<string, any>;
    let messageBody: string | null = null;
    if (type === "text") {
      const body = String(input.text?.body ?? "");
      if (!body) return json({ error: "text.body is required" }, 400);
      messageBody = body;
      message = { messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { preview_url: false, body } };
    } else {
      const template = input.template ?? {};
      const name = String(template.name ?? "");
      const languageCode = String(template.language?.code ?? "");
      if (!name || !languageCode) return json({ error: "template.name and template.language.code are required" }, 400);
      messageBody = JSON.stringify(template);
      message = { messaging_product: "whatsapp", recipient_type: "individual", to, type: "template", template: { name, language: { code: languageCode }, ...(Array.isArray(template.components) ? { components: template.components } : {}) } };
    }
    const response = await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify(message),
    });
    const result = await response.json().catch(() => ({}));
    const wamid = result.messages?.[0]?.id ?? null;
    await saveMessage({ wamid, phone_number: to, direction: "outbound", message_type: type, message_body: messageBody, status: response.ok ? (result.messages?.[0]?.message_status ?? "sent") : "failed", payload: { request: message, response: result }, updated_at: new Date().toISOString() });
    if (!response.ok) return json({ error: "Meta rejected the message", details: result }, 502);
    return json({ success: true, message_id: wamid, meta: result });
  } catch (error) {
    console.error("WhatsMistank send error:", error instanceof Error ? error.message : "unknown");
    return json({ error: "Message send failed" }, 500);
  }
});
export {};
