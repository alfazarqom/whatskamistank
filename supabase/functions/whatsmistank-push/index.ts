import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { allowedPushEndpoint, validPushSubscription, createRateLimiter, runInBatches } from "./_shared/push-guards.mjs";
const allowSubscriptionRequest = createRateLimiter({ max: 30, windowMs: 60_000 });
const corsHeaders = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"GET, POST, OPTIONS"};
function json(data: unknown, status=200) { return new Response(JSON.stringify(data),{status,headers:{...corsHeaders,"Content-Type":"application/json"}}); }
function b64urlToBytes(value:string):Uint8Array { const padded=value.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-value.length%4)%4); const raw=atob(padded); return Uint8Array.from(raw,c=>c.charCodeAt(0)); }
function bytesToB64url(bytes:Uint8Array):string { let raw=""; for(const b of bytes)raw+=String.fromCharCode(b); return btoa(raw).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,""); }
function concatBytes(...parts:Uint8Array[]):Uint8Array { const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0)); let offset=0; for(const p of parts){out.set(p,offset);offset+=p.length;} return out; }
async function hmac(key:Uint8Array,data:Uint8Array):Promise<Uint8Array>{const k=await crypto.subtle.importKey("raw",key,{name:"HMAC",hash:"SHA-256"},false,["sign"]);return new Uint8Array(await crypto.subtle.sign("HMAC",k,data));}
async function hkdf(salt:Uint8Array,ikm:Uint8Array,info:Uint8Array,length:number){const prk=await hmac(salt,ikm);return(await hmac(prk,concatBytes(info,new Uint8Array([1])))).slice(0,length);}
async function encryptPayload(payload:string,clientPublic:string,clientAuth:string){
 const uaPublic=b64urlToBytes(clientPublic),auth=b64urlToBytes(clientAuth),salt=crypto.getRandomValues(new Uint8Array(16));
 const pair=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]);
 const asPublic=new Uint8Array(await crypto.subtle.exportKey("raw",pair.publicKey));
 const uaKey=await crypto.subtle.importKey("raw",uaPublic,{name:"ECDH",namedCurve:"P-256"},false,[]);
 const shared=new Uint8Array(await crypto.subtle.deriveBits({name:"ECDH",public:uaKey},pair.privateKey,256));
 const keyInfo=concatBytes(new TextEncoder().encode("WebPush: info\0"),uaPublic,asPublic);
 const ikm=await hkdf(auth,shared,keyInfo,32);
 const cek=await hkdf(salt,ikm,new TextEncoder().encode("Content-Encoding: aes128gcm\0"),16);
 const nonce=await hkdf(salt,ikm,new TextEncoder().encode("Content-Encoding: nonce\0"),12);
 const aes=await crypto.subtle.importKey("raw",cek,"AES-GCM",false,["encrypt"]);
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv:nonce},aes,concatBytes(new TextEncoder().encode(payload),new Uint8Array([2]))));
 const header=new Uint8Array(16+4+1+asPublic.length);header.set(salt,0);new DataView(header.buffer).setUint32(16,4096,false);header[20]=asPublic.length;header.set(asPublic,21);
 return concatBytes(header,cipher);
}
async function importVapidKey(publicKey:string,privateKey:string):Promise<CryptoKey>{
 const raw=b64urlToBytes(publicKey);if(raw.length!==65||raw[0]!==4)throw new Error("Invalid VAPID public key");
 return crypto.subtle.importKey("jwk",{kty:"EC",crv:"P-256",x:bytesToB64url(raw.slice(1,33)),y:bytesToB64url(raw.slice(33,65)),d:privateKey,ext:true},{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
}
async function createVapidAuth(endpoint:string,subject:string,publicKey:string,key:CryptoKey){
 const url=new URL(endpoint),head=bytesToB64url(new TextEncoder().encode(JSON.stringify({typ:"JWT",alg:"ES256"})));
 const claims=bytesToB64url(new TextEncoder().encode(JSON.stringify({aud:url.origin,exp:Math.floor(Date.now()/1000)+43200,sub:subject})));
 const unsigned=new TextEncoder().encode(head+"."+claims);
 const sig=new Uint8Array(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},key,unsigned));
 return "vapid t="+head+"."+claims+"."+bytesToB64url(sig)+", k="+publicKey;
}
async function sendWebPush(sub:any,payload:string,config:any,key:CryptoKey){
 const encrypted=await encryptPayload(payload,sub.p256dh,sub.auth);
 const authorization=await createVapidAuth(sub.endpoint,config.whatsmistank_vapid_subject,config.whatsmistank_vapid_public_key,key);
 const response=await fetch(sub.endpoint,{method:"POST",headers:{Authorization:authorization,TTL:"86400",Urgency:"high","Content-Type":"application/octet-stream","Content-Encoding":"aes128gcm"},body:encrypted});
 return {ok:response.ok,status:response.status};
}
async function loadVapidConfig(admin:any){
 const {data,error}=await admin.rpc("whatsmistank_vapid_config");if(error)throw new Error("Unable to read VAPID configuration");
 if(data?.whatsmistank_vapid_public_key&&data?.whatsmistank_vapid_private_key&&data?.whatsmistank_vapid_subject)return data;
 const pair=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
 const jwk=await crypto.subtle.exportKey("jwk",pair.privateKey);if(!jwk.x||!jwk.y||!jwk.d)throw new Error("Unable to generate VAPID keys");
 const publicKey=bytesToB64url(concatBytes(new Uint8Array([4]),b64urlToBytes(jwk.x),b64urlToBytes(jwk.y)));
 const {data:saved,error:saveError}=await admin.rpc("whatsmistank_vapid_config",{p_public:publicKey,p_private:jwk.d,p_subject:(Deno.env.get("WHATS_MISTANK_VAPID_SUBJECT") || Deno.env.get("SUPABASE_URL") || "")});
 if(saveError||!saved?.whatsmistank_vapid_public_key||!saved?.whatsmistank_vapid_private_key)throw new Error("Unable to initialize VAPID configuration");
 return saved;
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
 if(req.method!=="GET"&&req.method!=="POST")return json({error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL")||"",service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!url||!service)return json({error:"Supabase runtime is not configured"},500);
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 if(req.method==="GET"){try{const c=await loadVapidConfig(admin);return json({publicKey:c.whatsmistank_vapid_public_key});}catch{return json({error:"Push configuration unavailable"},500);}}
 const rawBody=await req.text();
 if(new TextEncoder().encode(rawBody).length>16384)return json({error:"Request too large"},413);
 let body:Record<string,any>;try{body=JSON.parse(rawBody);}catch{return json({error:"Invalid JSON"},400);}
 const action=typeof body.action==="string"?body.action:"";
 if(action==="subscribe"||action==="unsubscribe"){
  const clientKey=req.headers.get("cf-connecting-ip")||req.headers.get("x-real-ip")||req.headers.get("x-forwarded-for")?.split(",")[0].trim()||"unknown";
  if(!allowSubscriptionRequest(clientKey))return json({error:"Too many subscription requests"},429);
 }
 if(action==="dispatch"){
  if((req.headers.get("authorization")||"")!=="Bearer "+service)return json({error:"Unauthorized"},401);
  const m=body.message||{};if(!m.wamid||!m.phoneNumber)return json({error:"Invalid message payload"},400);
  try{
   const {data:subs,error}=await admin.from("whatsmistank_push_subscriptions").select("id,endpoint,p256dh,auth").eq("is_active",true);
   if(error)throw error;if(!subs?.length)return json({processed:0,sent:0});
   const c=await loadVapidConfig(admin),key=await importVapidKey(c.whatsmistank_vapid_public_key,c.whatsmistank_vapid_private_key);
   const title=m.senderName?String(m.senderName)+" · "+String(m.phoneNumber):String(m.phoneNumber);
   const payload=JSON.stringify({title,body:String(m.body||"Pesan WhatsApp baru"),tag:"whatsmistank-"+String(m.wamid),url:"./?chat="+encodeURIComponent(String(m.phoneNumber))});
   const results=await runInBatches(subs,10,async(sub:any)=>{
    const result=await sendWebPush(sub,payload,c,key);
    if(result.ok)return "sent";
    if(result.status===404||result.status===410){
     const {error:deactivateError}=await admin.from("whatsmistank_push_subscriptions").update({is_active:false,updated_at:new Date().toISOString()}).eq("id",sub.id);
     if(deactivateError)throw deactivateError;
     return "expired";
    }
    return "failed";
   });
   const sent=results.filter(r=>r.status==="fulfilled"&&r.value==="sent").length;
   const failed=results.filter(r=>r.status==="rejected"||(r.status==="fulfilled"&&r.value==="failed")).length;
   return json({processed:subs.length,sent,failed},200);
  }catch{return json({error:"Push dispatch failed"},500);}
 }
 if(action==="subscribe"){
  const s=body.subscription||{},endpoint=typeof s.endpoint==="string"?s.endpoint:"",p256dh=s.keys?.p256dh,auth=s.keys?.auth;
  if(!validPushSubscription({endpoint,keys:{p256dh,auth}}))return json({error:"Invalid push subscription"},400);
  const now=new Date().toISOString(),{error}=await admin.from("whatsmistank_push_subscriptions").upsert({endpoint,p256dh,auth,is_active:true,updated_at:now,last_seen_at:now},{onConflict:"endpoint"});
  if(error)return json({error:"Unable to save push subscription"},500);return json({subscribed:true});
 }
 if(action==="unsubscribe"){
  const endpoint=typeof body.endpoint==="string"?body.endpoint:"";if(!allowedPushEndpoint(endpoint))return json({error:"Invalid endpoint"},400);
  const {error}=await admin.from("whatsmistank_push_subscriptions").update({is_active:false,updated_at:new Date().toISOString()}).eq("endpoint",endpoint);
  if(error)return json({error:"Unable to remove push subscription"},500);return json({unsubscribed:true});
 }
 return json({error:"Unsupported action"},400);
});
