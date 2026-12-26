import { buildWelcomePayload, getInteractiveReply, isButtonReply, isWithinCustomerServiceWindow } from "./_shared/interactive-reply.mjs";
const cors = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type", "Access-Control-Allow-Methods":"POST, OPTIONS" };
function json(data, status=200){ return new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}}); }
function env(name){ const v=Deno.env.get(name); if(!v) throw new Error("Missing runtime configuration: "+name); return v; }
async function rest(path,method,body,prefer){
 const key=env("SUPABASE_SERVICE_ROLE_KEY");
 const headers={apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"};
 if(prefer) headers.Prefer=prefer;
 return fetch(new URL("/rest/v1/"+path,env("SUPABASE_URL")),{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
}
async function config(key){
 const u=new URL("/rest/v1/whatsmistank_configuration",env("SUPABASE_URL"));
 u.searchParams.set("select","config_value");u.searchParams.set("config_key","eq."+key);u.searchParams.set("limit","1");
 const r=await fetch(u,{headers:{apikey:env("SUPABASE_SERVICE_ROLE_KEY"),Authorization:"Bearer "+env("SUPABASE_SERVICE_ROLE_KEY")}});
 if(!r.ok) throw new Error("Unable to read WhatsApp configuration");
 return (await r.json())?.[0]?.config_value??null;
}
async function sendMeta(payload){
 const [token,phoneId,version]=await Promise.all([config("WHATSAPP_ACCESS_TOKEN"),config("WHATSAPP_PHONE_NUMBER_ID"),config("WHATSAPP_GRAPH_API_VERSION")]);
 if(!token||!phoneId||!version||!/^v\d+\.\d+$/.test(version)) throw new Error("WhatsApp send configuration is incomplete");
 const response=await fetch("https://graph.facebook.com/"+version+"/"+phoneId+"/messages",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});
 const data=await response.json().catch(()=>({}));
 if(!response.ok) throw Object.assign(new Error("WhatsApp API rejected message"),{httpStatus:response.status});
 const id=data.messages?.[0]?.id;
 if(typeof id!=="string"||!id) throw new Error("WhatsApp response did not include message ID");
 return {id,data};
}
async function saveOutbound(to,id,type,body,payload){
 const r=await rest("whatsmistank_messages","POST",{wamid:id,phone_number:to,direction:"outbound",message_type:type,message_body:body,status:"sent",payload,updated_at:new Date().toISOString()},"return=minimal");
 if(!r.ok) throw new Error("Could not persist outbound WhatsApp message");
}
async function updateAuto(phone,status,outboundWamid=null){
 const q=new URLSearchParams({phone_number:"eq."+phone});
 const r=await rest("whatsmistank_welcome_messages?"+q,"PATCH",{status,outbound_wamid:outboundWamid,updated_at:new Date().toISOString()},"return=minimal");
 if(!r.ok) throw new Error("Could not update welcome delivery state");
}
async function autoWelcome(message){
 if(!message?.from||!message?.id) return {status:"ignored_invalid_message"};
 const priorQuery=new URLSearchParams({select:"wamid",phone_number:"eq."+message.from,direction:"eq.inbound",wamid:"neq."+message.id,limit:"1"});
 const prior=await rest("whatsmistank_messages?"+priorQuery,"GET");
 if(!prior.ok) throw new Error("Could not check customer message history");
 if((await prior.json()).length) return {status:"existing_customer"};
 const claim=await rest("whatsmistank_welcome_messages?on_conflict=phone_number","POST",{phone_number:message.from,inbound_wamid:message.id,status:"processing"},"resolution=ignore-duplicates,return=representation");
 if(!claim.ok) throw new Error("Could not claim first-contact welcome");
 if(!(await claim.json()).length) return {status:"already_processed"};
 if(!isWithinCustomerServiceWindow(message.timestamp)){await updateAuto(message.from,"failed");return {status:"outside_customer_service_window"};}
 const payload=buildWelcomePayload(message.from);
 try{
   const sent=await sendMeta(payload);
   try{await saveOutbound(message.from,sent.id,"interactive",payload.interactive.body.text,{request:payload,response:sent.data});}
   catch(e){console.error("Welcome sent but message history persistence failed:",e.message);}
   await updateAuto(message.from,"sent",sent.id);
   return {status:"sent",message_id:sent.id};
 }catch(e){
   await updateAuto(message.from,e.httpStatus&&e.httpStatus<500?"failed":"unknown");
   throw e;
 }
}
async function manualWelcome(to){
 if(typeof to!=="string"||!/^\+?\d{7,15}$/.test(to)) throw new Error("Nomor WhatsApp tidak valid");
 const q=new URLSearchParams({select:"wamid",phone_number:"eq."+to,direction:"eq.inbound",limit:"1"});
 const existing=await rest("whatsmistank_messages?"+q,"GET");
 if(!existing.ok||!(await existing.json()).length) throw new Error("Percakapan pelanggan tidak ditemukan di Inbox");
 const payload=buildWelcomePayload(to);
 const sent=await sendMeta(payload);
 try{await saveOutbound(to,sent.id,"interactive",payload.interactive.body.text,{request:payload,response:sent.data,source:"manual_inbox"});}
 catch(e){console.error("Manual welcome sent but history persistence failed:",e.message);}
 return {status:"sent",message_id:sent.id};
}
async function interactiveReply(message){
 if(!isButtonReply(message)||!message.id||!message.from) return {status:"ignored_invalid_message"};
 const body=getInteractiveReply(message.interactive.button_reply.id);
 if(!body) return {status:"ignored_unknown_button"};
 const claim=await rest("whatsmistank_interactive_replies?on_conflict=inbound_wamid","POST",{inbound_wamid:message.id,phone_number:message.from,button_id:message.interactive.button_reply.id,status:"processing"},"resolution=ignore-duplicates,return=representation");
 if(!claim.ok) throw new Error("Could not claim interactive reply");
 if(!(await claim.json()).length) return {status:"duplicate"};
 if(!isWithinCustomerServiceWindow(message.timestamp)){
  await rest("whatsmistank_interactive_replies?inbound_wamid=eq."+encodeURIComponent(message.id),"PATCH",{status:"skipped",updated_at:new Date().toISOString()},"return=minimal");
  return {status:"outside_customer_service_window"};
 }
 const payload={messaging_product:"whatsapp",recipient_type:"individual",to:message.from,type:"text",text:{preview_url:false,body}};
 try{
  const sent=await sendMeta(payload);
  try{await saveOutbound(message.from,sent.id,"text",body,{request:payload,response:sent.data,interactive_reply:{inbound_wamid:message.id,button_id:message.interactive.button_reply.id}});}
  catch(e){console.error("Interactive reply sent but history persistence failed:",e.message);}
  await rest("whatsmistank_interactive_replies?inbound_wamid=eq."+encodeURIComponent(message.id),"PATCH",{status:"sent",outbound_wamid:sent.id,updated_at:new Date().toISOString()},"return=minimal");
  return {status:"sent",message_id:sent.id};
 }catch(e){
  await rest("whatsmistank_interactive_replies?inbound_wamid=eq."+encodeURIComponent(message.id),"PATCH",{status:e.httpStatus&&e.httpStatus<500?"failed":"unknown",updated_at:new Date().toISOString()},"return=minimal");
  throw e;
 }
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
 if(req.method!=="POST") return json({error:"Method not allowed"},405);
 try{
  const input=await req.json();
  const action=input?.action;
  if(action==="auto_welcome"||action==="interactive_reply"){
   if(req.headers.get("authorization")!=="Bearer "+env("SUPABASE_SERVICE_ROLE_KEY")) return json({error:"Forbidden"},403);
   const result=action==="auto_welcome"?await autoWelcome(input.message):await interactiveReply(input.message);
   return json({success:true,...result});
  }
  if(action==="manual_welcome"){
   const result=await manualWelcome(input.to);
   return json({success:true,...result});
  }
  return json({error:"Unknown action"},400);
 }catch(e){
  console.error("WhatsMistank welcome/reply error:",e instanceof Error?e.message:"unknown");
  return json({error:e instanceof Error?e.message:"Message could not be sent"},e.httpStatus?502:400);
 }
});
