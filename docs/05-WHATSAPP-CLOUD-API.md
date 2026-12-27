# WhatsApp Cloud API

Gunakan Meta App, WhatsApp Business Account, dan nomor telepon milik Anda sendiri. Mulai di [Meta for Developers](https://developers.facebook.com/) dan ikuti [WhatsApp Cloud API docs](https://developers.facebook.com/docs/whatsapp/cloud-api/).

Buat Meta App, tambahkan WhatsApp product, hubungkan WABA/nomor, lalu siapkan App ID, App Secret, Access Token, Phone Number ID, Business Account ID, Graph API version, dan Verify Token.

Callback URL:

```text
https://YOUR_PROJECT_REF.supabase.co/functions/v1/whatsmistank-whatsapp-webhook
```

Setelah mengganti placeholder, jalankan SQL di Supabase SQL Editor:

```sql
insert into public.whatsmistank_configuration
(config_key,config_value,config_group,description,is_sensitive)
values
('WHATSAPP_GRAPH_API_VERSION','<YOUR_GRAPH_API_VERSION>','whatsapp','Meta Graph API version',false),
('WHATSAPP_VERIFY_TOKEN','<YOUR_WEBHOOK_VERIFY_TOKEN>','webhook','Webhook verify token',true),
('WHATSAPP_APP_SECRET','<YOUR_META_APP_SECRET>','whatsapp','Meta App Secret',true),
('WHATSAPP_BUSINESS_ACCOUNT_ID','<YOUR_WABA_ID>','whatsapp','WhatsApp Business Account ID',false),
('WHATSAPP_PHONE_NUMBER_ID','<YOUR_PHONE_NUMBER_ID>','whatsapp','WhatsApp Phone Number ID',false),
('WHATSAPP_APP_ID','<YOUR_META_APP_ID>','whatsapp','Meta App ID',false),
('WHATSAPP_ACCESS_TOKEN','<YOUR_WHATSAPP_ACCESS_TOKEN>','whatsapp','WhatsApp access token',true)
on conflict(config_key) do update set
config_value=excluded.config_value,config_group=excluded.config_group,
description=excluded.description,is_sensitive=excluded.is_sensitive,updated_at=now();
```

Verify Token di Meta harus sama persis. Subscribe event messages. Webhook memvalidasi `X-Hub-Signature-256` menggunakan App Secret.

`is_sensitive` hanya marker, bukan enkripsi. Tabel configuration hanya untuk server/service role. Jangan pernah commit credential atau memberi akses browser ke tabel ini.

Uji pesan inbound dan outbound menggunakan akun/nomor uji milik Anda.
