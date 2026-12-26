const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png"]);

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function isValidMediaId(value: string): boolean {
  return /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

function isAllowedGraphVersion(value: string): boolean {
  return /^v\d+\.\d+$/.test(value);
}

function normalizedImageType(value: string | null | undefined): string {
  return String(value ?? "").split(";")[0].trim().toLowerCase();
}

async function config(key: string): Promise<string | null> {
  const base = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !service) throw new Error("Supabase runtime configuration is unavailable");

  const url = new URL("/rest/v1/whatsmistank_configuration", base);
  url.searchParams.set("select", "config_value");
  url.searchParams.set("config_key", `eq.${key}`);
  url.searchParams.set("limit", "1");

  const response = await fetch(url, {
    headers: { apikey: service, Authorization: `Bearer ${service}` },
  });
  if (!response.ok) throw new Error("Unable to read WhatsMistank configuration");
  const rows = await response.json();
  return rows?.[0]?.config_value ?? null;
}

async function isStoredInboundImage(mediaId: string): Promise<boolean> {
  const base = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !service) throw new Error("Supabase runtime configuration is unavailable");

  const url = new URL("/rest/v1/whatsmistank_messages", base);
  url.searchParams.set("select", "payload");
  url.searchParams.set("direction", "eq.inbound");
  url.searchParams.set("message_type", "eq.image");
  url.searchParams.set("payload->image->>id", `eq.${mediaId}`);
  url.searchParams.set("limit", "1");

  const response = await fetch(url, {
    headers: { apikey: service, Authorization: `Bearer ${service}` },
  });
  if (!response.ok) throw new Error("Unable to verify stored WhatsApp media");
  const rows = await response.json();
  return rows?.[0]?.payload?.image?.id === mediaId;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);

  try {
    const requestUrl = new URL(req.url);
    const mediaId = requestUrl.searchParams.get("media_id")?.trim() ?? "";
    if (!isValidMediaId(mediaId)) return json({ error: "Invalid media_id" }, 400);

    if (!await isStoredInboundImage(mediaId)) {
      return json({ error: "Image media was not found" }, 404);
    }

    const [accessToken, phoneNumberId, graphVersion] = await Promise.all([
      config("WHATSAPP_ACCESS_TOKEN"),
      config("WHATSAPP_PHONE_NUMBER_ID"),
      config("WHATSAPP_GRAPH_API_VERSION"),
    ]);
    if (!accessToken || !phoneNumberId || !graphVersion) {
      return json({ error: "WhatsApp media configuration is incomplete" }, 503);
    }
    if (!isAllowedGraphVersion(graphVersion)) {
      return json({ error: "WhatsApp Graph API version is invalid" }, 503);
    }

    const mediaInfoUrl = new URL(
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(mediaId)}`,
    );
    mediaInfoUrl.searchParams.set("phone_number_id", phoneNumberId);

    const infoResponse = await fetch(mediaInfoUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const mediaInfo = await infoResponse.json().catch(() => ({}));
    if (!infoResponse.ok || typeof mediaInfo?.url !== "string") {
      return json({ error: "Meta media information could not be retrieved" }, 502);
    }

    const declaredType = normalizedImageType(mediaInfo.mime_type);
    if (!ALLOWED_IMAGE_TYPES.has(declaredType)) {
      return json({ error: "Unsupported image type" }, 415);
    }

    const declaredSize = Number(mediaInfo.file_size);
    if (Number.isFinite(declaredSize) && declaredSize > MAX_IMAGE_BYTES) {
      return json({ error: "Image exceeds the supported size limit" }, 413);
    }

    let downloadUrl: URL;
    try {
      downloadUrl = new URL(mediaInfo.url);
    } catch {
      return json({ error: "Meta returned an invalid media URL" }, 502);
    }
    if (downloadUrl.protocol !== "https:") {
      return json({ error: "Meta returned an insecure media URL" }, 502);
    }

    const downloadResponse = await fetch(downloadUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!downloadResponse.ok) {
      return json({ error: "Meta media download failed" }, 502);
    }

    const actualType = normalizedImageType(downloadResponse.headers.get("content-type"));
    if (!ALLOWED_IMAGE_TYPES.has(actualType) || actualType !== declaredType) {
      return json({ error: "Downloaded media type does not match the image metadata" }, 415);
    }

    const imageBytes = new Uint8Array(await downloadResponse.arrayBuffer());
    if (imageBytes.byteLength === 0) {
      return json({ error: "Meta returned an empty image" }, 502);
    }
    if (imageBytes.byteLength > MAX_IMAGE_BYTES) {
      return json({ error: "Image exceeds the supported size limit" }, 413);
    }

    return new Response(imageBytes, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": actualType,
        "Content-Length": String(imageBytes.byteLength),
        "Content-Disposition": "inline",
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("WhatsMistank media error:", error instanceof Error ? error.message : "unknown");
    return json({ error: "Unable to retrieve WhatsApp image" }, 500);
  }
});

export {};
