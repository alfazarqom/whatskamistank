import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("frontend and Service Worker share one valid public Supabase config", async () => {
  const [config, html, worker] = await Promise.all([
    read("../config/supabase.js"), read("../index.html"), read("../service-worker.js")
  ]);
  assert.match(config, /WHATSMISTANK_SUPABASE_CONFIG/);
  assert.ok(config.includes('url: "https://') && config.includes('.supabase.co"'));
  assert.match(config, /publishableKey: "sb_publishable_[^"]+"/);
  assert.doesNotMatch(config, /YOUR_PROJECT_REF|YOUR_SUPABASE_PUBLISHABLE_KEY|service_role|sb_secret_/i);
  assert.ok(html.includes("./config/supabase.js"));
  assert.match(html, /WHATSMISTANK_SUPABASE_CONFIG/);
  assert.ok(worker.includes('importScripts("./config/supabase.js?v=49b2f87d12feec7c44b463ddb927949448d3fdfb")'));
  assert.ok(worker.includes('"./config/supabase.js?v=49b2f87d12feec7c44b463ddb927949448d3fdfb"'));
  assert.match(worker, /WHATSMISTANK_SUPABASE_CONFIG/);
  assert.doesNotMatch(html + worker + config, /service_role|sb_secret_/i);
});

test("Inbox initializes its DOM helper before validating Supabase configuration", async () => {
  const html = await read("../index.html");
  assert.ok(
    html.indexOf('const $ = (id) => document.getElementById(id);') <
    html.indexOf("const supabaseConfig = window.WHATSMISTANK_SUPABASE_CONFIG || {};")
  );
});

test("Inbox preserves realtime rows during initial loading and deduplicates messages", async () => {
  const html = await read("../index.html");
  assert.ok(html.includes("function messageKey(message)"));
  assert.ok(html.includes("function mergeMessages(messages)"));
  assert.ok(html.includes("mergeMessages(data || [])"));
  assert.ok(html.includes("state.messages.findIndex(message => messageKey(message) === key)"));
  assert.ok(html.includes("if (recovered) loadMessages();"));
});

test("migrations bootstrap all five tables and the VAPID RPC", async () => {
  const files = [
    "../supabase/migrations/20261226000000_create_whatsmistank_core.sql",
    "../supabase/migrations/20261226010000_create_whatsmistank_vapid_vault.sql",
    "../supabase/migrations/20261227000000_create_whatsmistank_interactive_replies.sql",
    "../supabase/migrations/20261227010000_create_whatsmistank_welcome_messages.sql"
  ];
  const sql = (await Promise.all(files.map(read))).join("\n");
  for (const name of ["whatsmistank_configuration","whatsmistank_messages","whatsmistank_push_subscriptions","whatsmistank_interactive_replies","whatsmistank_welcome_messages"]) {
    assert.ok(sql.includes(name), `Missing schema object: ${name}`);
  }
  assert.match(sql, /whatsmistank_vapid_config/);
  assert.match(sql, /supabase_realtime/);
});

test("CLI config declares all five Edge Functions", async () => {
  const config = await read("../supabase/config.toml");
  for (const name of ["whatsmistank-whatsapp-send-messages","whatsmistank-whatsapp-webhook","whatsmistank-push","whatsmistank-interactive-reply","whatsmistank-media"]) {
    assert.ok(config.includes(name), `Missing function: ${name}`);
  }
});

test("README links all setup guides", async () => {
  const readme = await read("../README.md");
  for (const file of ["01-GETTING-STARTED.md","02-SUPABASE-CONNECTION.md","03-DATABASE-SETUP.md","04-EDGE-FUNCTIONS.md","05-WHATSAPP-CLOUD-API.md","06-PUSH-NOTIFICATION.md","07-GITHUB-PAGES.md","08-SECURITY.md","09-TROUBLESHOOTING.md"]) {
    assert.ok(readme.includes(file), `Missing guide link: ${file}`);
  }
});
