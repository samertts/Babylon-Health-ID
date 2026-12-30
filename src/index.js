const COOKIE = "bhid_session";
const SESSION_TTL = 8 * 60 * 60;
const VERIFY_TTL = 10 * 60;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
// Cloudflare Workers WebCrypto rejects PBKDF2 iteration counts above 100,000.
// Keep this at the runtime-supported ceiling so bootstrap and login use the same KDF.

function json(data, status=200, headers={}) {
  return new Response(JSON.stringify(data), {status, headers: {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...headers}});
}
function b64url(bytes) {
  let s=""; for (const b of new Uint8Array(bytes)) s+=String.fromCharCode(b);
  return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
async function digest(value) {
  return b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}
async function hmac(value, secret) {
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return b64url(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(value)));
}
function randomToken() { const a=new Uint8Array(32); crypto.getRandomValues(a); return b64url(a); }
function normalizeName(s) {
  return String(s||"").normalize("NFKC").replace(/[\u064B-\u065F\u0670\u0640]/g,"")
    .replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه")
    .replace(/[٠-٩]/g,c=>String("٠١٢٣٤٥٦٧٨٩".indexOf(c)))
    .replace(/[۰-۹]/g,c=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(c)))
    .replace(/[^\p{L}\p{N}]/gu,"").toLowerCase();
}
function normalizeNationalId(s) {
  return String(s||"").replace(/[٠-٩]/g,c=>String("٠١٢٣٤٥٦٧٨٩".indexOf(c)))
    .replace(/[۰-۹]/g,c=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(c))).replace(/\D/g,"");
}
function cookieValue(req,name) {
  const raw=req.headers.get("Cookie")||"";
  for(const p of raw.split(";")) { const [k,...v]=p.trim().split("="); if(k===name) return v.join("="); }
  return "";
}
function safeEqual(a,b) {
  if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length) return false;
  let n=0; for(let i=0;i<a.length;i++) n|=a.charCodeAt(i)^b.charCodeAt(i); return n===0;
}
async function passwordHash(password,salt) {
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:100000,hash:"SHA-256"},key,256);
  return b64url(bits);
}
function checkOrigin(req) {
  const origin=req.headers.get("Origin");
  return !!origin && origin===new URL(req.url).origin;
}
async function validImage(file, allowed, maxBytes) {
  if(!(file instanceof File) || file.size<1 || file.size>maxBytes || !allowed.includes(file.type)) return false;
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const jpeg=bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
  const png=bytes.length>=8&&bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47&&bytes[4]===0x0d&&bytes[5]===0x0a&&bytes[6]===0x1a&&bytes[7]===0x0a;
  const webp=bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP";
  return (file.type==="image/jpeg"&&jpeg)||(file.type==="image/png"&&png)||(file.type==="image/webp"&&webp);
}

async function putPrivateFile(env,key,file) {
  if(!env.BABYLON_HEALTH_FILES) throw new Error("Cloudflare KV binding BABYLON_HEALTH_FILES is required.");
  await env.BABYLON_HEALTH_FILES.put(key,await file.arrayBuffer(),{metadata:{contentType:file.type}});
}
async function getPrivateFileResponse(env,key,{publicCache=false}={}) {
  if(!env.BABYLON_HEALTH_FILES) return null;
  const item=await env.BABYLON_HEALTH_FILES.getWithMetadata(key,{type:"arrayBuffer"});
  if(!item||item.value===null) return null;
  const contentType=typeof item.metadata?.contentType==="string" ? item.metadata.contentType : "application/octet-stream";
  const headers=new Headers({"Content-Type":contentType,"X-Content-Type-Options":"nosniff","Cache-Control":publicCache?"public, max-age=300":"private, no-store"});
  return new Response(item.value,{headers});
}
async function deletePrivateFile(env,key) {
  if(env.BABYLON_HEALTH_FILES) await env.BABYLON_HEALTH_FILES.delete(key);
}

class PayloadTooLargeError extends Error { constructor(){super("request_too_large");this.status=413;} }
async function readBoundedBody(req,maxBytes) {
  const declared=Number(req.headers.get("Content-Length")||0);
  if(Number.isFinite(declared)&&declared>maxBytes) throw new PayloadTooLargeError();
  if(!req.body) return new Uint8Array();
  const reader=req.body.getReader(),chunks=[];let total=0;
  try {
    while(true) {
      const {done,value}=await reader.read();
      if(done) break;
      total+=value.byteLength;
      if(total>maxBytes) { await reader.cancel(); throw new PayloadTooLargeError(); }
      chunks.push(value);
    }
  } finally { try { reader.releaseLock(); } catch {} }
  const body=new Uint8Array(total);let offset=0;
  for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.byteLength;}
  return body;
}
async function bodyJson(req,maxBytes=64*1024) {
  try {
    const bytes=await readBoundedBody(req,maxBytes);
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch(e) { if(e instanceof PayloadTooLargeError) throw e; return null; }
}
async function boundedFormData(req,maxBytes) {
  const bytes=await readBoundedBody(req,maxBytes);
  const headers=new Headers(req.headers);
  headers.delete("content-length");headers.delete("transfer-encoding");
  return new Request(req.url,{method:"POST",headers,body:bytes}).formData();
}
async function session(req,env) {
  const raw=cookieValue(req,COOKIE); if(!raw) return null;
  const hash=await digest(raw);
  const row=await env.DB.prepare("SELECT u.id,u.username,u.display_name,u.role,u.active,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?").bind(hash).first();
  if(!row||!row.active||row.expires_at<=Math.floor(Date.now()/1000)) return null;
  return row;
}
function requireRole(user,roles) { return !!user && roles.includes(user.role); }
async function audit(env,user,action,type,id,details={}) {
  await env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
    .bind(crypto.randomUUID(),user?.id||null,action,type,id||null,JSON.stringify(details)).run();
}
const REQUIRED_TABLES = ["users","sessions","org_units","employees","badge_designs","badge_requests","settings","audit_logs","verification_tokens","login_attempts","employee_org_history"];
const REQUIRED_INDEXES = ["idx_sessions_expiry","idx_login_attempts_window","idx_audit_actor_created","idx_badge_requests_employee_status","idx_org_units_parent_active","idx_employees_org_active","idx_badge_requests_badge_number","idx_badge_requests_expiry","idx_badge_requests_lifecycle","idx_employee_org_history_employee_date"];
async function schemaReadiness(env) {
  try {
    const [tables,indexes]=await Promise.all([
      env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table'").all(),
      env.DB.prepare("SELECT name FROM sqlite_master WHERE type='index'").all()
    ]);
    const tableNames=new Set((tables.results||[]).map(row=>row.name));
    const indexNames=new Set((indexes.results||[]).map(row=>row.name));
    return {
      tables_ready:REQUIRED_TABLES.every(name=>tableNames.has(name)),
      indexes_ready:REQUIRED_INDEXES.every(name=>indexNames.has(name))
    };
  } catch { return {tables_ready:false,indexes_ready:false}; }
}
async function ensureDb(env) {
  if(!env.DB) throw new Error("Cloudflare D1 binding DB is required.");
}
async function incrementRateLimit(env,key,limit,windowSeconds=600) {
  const now=Math.floor(Date.now()/1000);
  const row=await env.DB.prepare(`INSERT INTO login_attempts(ip_hash,window_started,attempts) VALUES(?,?,1)
    ON CONFLICT(ip_hash) DO UPDATE SET
      window_started=CASE WHEN excluded.window_started-login_attempts.window_started>=? THEN excluded.window_started ELSE login_attempts.window_started END,
      attempts=CASE WHEN excluded.window_started-login_attempts.window_started>=? THEN 1 ELSE login_attempts.attempts+1 END
    RETURNING attempts`).bind(key,now,windowSeconds,windowSeconds).first();
  return !!row&&row.attempts<=limit;
}
function requestIp(req) { return req.headers.get("CF-Connecting-IP")||"unknown"; }
async function rateLimit(env,req,scope="auth",limit=60) {
  if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32) throw new Error("NATIONAL_ID_PEPPER is not configured.");
  const ipKey=await hmac("request|"+scope+"|"+requestIp(req),env.NATIONAL_ID_PEPPER);
  return incrementRateLimit(env,ipKey,limit);
}
async function accountRateLimitKey(env,scope) {
  return hmac("account-rate|"+String(scope||"").trim().toLowerCase(),env.NATIONAL_ID_PEPPER);
}
async function rateLimitFailure(env,req,username,scope) {
  if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32) throw new Error("NATIONAL_ID_PEPPER is not configured.");
  const ipKey=await hmac("failed-ip|"+scope+"|"+requestIp(req),env.NATIONAL_ID_PEPPER);
  if(!await incrementRateLimit(env,ipKey,10)) return false;
  if(username) {
    // Account counters are partitioned by source IP to prevent attackers locking out an account globally.
    const accountBase=await accountRateLimitKey(env,"failed|"+username);
    const accountIpKey=await hmac(accountBase+"|"+requestIp(req),env.NATIONAL_ID_PEPPER);
    if(!await incrementRateLimit(env,accountIpKey,10)) return false;
  }
  return true;
}
async function rateLimitIdentityFailure(env,req,national,name) {
  if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32) throw new Error("NATIONAL_ID_PEPPER is not configured.");
  const ipKey=await hmac("failed-ip|employee_verify|"+requestIp(req),env.NATIONAL_ID_PEPPER);
  if(!await incrementRateLimit(env,ipKey,10)) return false;
  const identityKey=await hmac("employee-verify-failed|"+national+"|"+name,env.NATIONAL_ID_PEPPER);
  const key=await hmac(identityKey+"|"+requestIp(req),env.NATIONAL_ID_PEPPER);
  return incrementRateLimit(env,key,5);
}
async function clearFailureLimits(env,req,username,scope) {
  // Never clear the shared per-IP abuse counter after one successful account login.
  // Only the matching IP/account failure bucket is reset.
  if(!username) return;
  const accountBase=await accountRateLimitKey(env,"failed|"+username);
  const accountIpKey=await hmac(accountBase+"|"+requestIp(req),env.NATIONAL_ID_PEPPER);
  await env.DB.prepare("DELETE FROM login_attempts WHERE ip_hash=?").bind(accountIpKey).run();
}
async function clearEmployeeFailureLimit(env,req,national,name) {
  // A successful identity check must not reset the shared per-IP failure bucket.
  if(!national||!name) return;
  const identityKey=await hmac("employee-verify-failed|"+national+"|"+name,env.NATIONAL_ID_PEPPER);
  const key=await hmac(identityKey+"|"+requestIp(req),env.NATIONAL_ID_PEPPER);
  await env.DB.prepare("DELETE FROM login_attempts WHERE ip_hash=?").bind(key).run();
}
async function route(req,env) {
  const url=new URL(req.url), path=url.pathname, method=req.method;
  if(path==="/api/health"&&method==="GET") {
    let database=false;
    try { await env.DB.prepare("SELECT 1 AS ok").first(); database=true; } catch {}
    const schema=database?await schemaReadiness(env):{tables_ready:false,indexes_ready:false};
    const privateStorage=!!env.BABYLON_HEALTH_FILES;
    const schemaReady=schema.tables_ready&&schema.indexes_ready;
    const ready=database&&schemaReady&&privateStorage;
    return json({status:ready?"ok":"degraded",service:"babylon-health-id",database,database_tables_ready:schema.tables_ready,database_indexes_ready:schema.indexes_ready,database_schema_ready:schemaReady,private_storage:privateStorage,storage:"Cloudflare KV",mode:ready?"ready":"setup_required"},ready?200:503);
  }
  if(!path.startsWith("/api/")) return env.ASSETS.fetch(req);

  if(path==="/verify"&&method==="GET") {
    const html="<!doctype html><html lang='ar' dir='rtl'><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>التحقق من الباج</title><style>body{font-family:Tahoma,Arial,sans-serif;background:#f3f6f8;margin:0;padding:20px;color:#17324d}.card{max-width:520px;margin:8vh auto;background:white;border:1px solid #d9e1e8;border-radius:14px;padding:24px;box-shadow:0 8px 28px #17324d12}h1{font-size:22px}.status{padding:10px;border-radius:8px;background:#eef3f7}.row{padding:9px 0;border-bottom:1px solid #edf0f2}.label{color:#667788;font-size:12px}.value{font-weight:bold;margin-top:4px}.contact{display:inline-block;margin:14px 6px 0 0;padding:12px 16px;background:#087a4b;color:white;text-decoration:none;border-radius:8px}.muted{color:#657786}</style><main class='card'><h1>الاستعلام عن الباج التعريفي</h1><p class='muted'>نظام Babylon Health ID — دائرة صحة بابل</p><div id='result' class='status'>جارٍ التحقق من رمز الباج…</div><div id='details'></div><a class='contact' href='tel:07801710545'>اتصال بمسؤول النظام</a><a class='contact' href='https://wa.me/9647801710545' target='_blank' rel='noopener noreferrer'>مراسلة واتساب</a></main><script>const token=new URLSearchParams(location.search).get('token');const result=document.getElementById('result'),details=document.getElementById('details');if(!token){result.textContent='رمز الاستعلام غير موجود.';}else fetch('/api/public/badge?token='+encodeURIComponent(token),{cache:'no-store'}).then(async r=>({ok:r.ok,data:await r.json()})).then(({ok,data})=>{if(!ok)throw new Error(data.error||'تعذر التحقق');result.textContent=data.status_label;result.style.background=data.valid?'#e8f5ed':'#fff0ed';for(const [label,value] of [['الاسم',data.full_name],['العنوان الوظيفي',data.job_title],['الوحدة',data.org_unit],['رقم الباج',data.badge_number],['تاريخ الانتهاء',data.expires_on]]){if(value){const d=document.createElement('div');d.className='row';const l=document.createElement('div');l.className='label';l.textContent=label;const v=document.createElement('div');v.className='value';v.textContent=value;d.append(l,v);details.append(d);}}}).catch(()=>{result.textContent='تعذر التحقق من الباج. قد يكون الرمز غير صحيح أو الباج غير متاح.';});</script></html>";
    return new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Content-Security-Policy":"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"}});
  }
  if(path==="/api/public/badge"&&method==="GET") {
    const token=url.searchParams.get("token")||"";
    const parts=token.split(".");
    if(parts.length!==2||! /^[0-9a-f-]{36}$/i.test(parts[0])||!env.BADGE_QR_SECRET||env.BADGE_QR_SECRET.length<32) return json({error:"invalid_or_unavailable_token"},400);
    const expected=await hmac("babylon-health-id:public-badge:v1:"+parts[0],env.BADGE_QR_SECRET);
    const a=new TextEncoder().encode(expected),b=new TextEncoder().encode(parts[1]);
    if(a.length!==b.length||!crypto.subtle.timingSafeEqual) {
      let diff=a.length^b.length;for(let i=0;i<Math.min(a.length,b.length);i++)diff|=a[i]^b[i];if(diff!==0)return json({error:"invalid_token"},404);
    } else if(!crypto.subtle.timingSafeEqual(a,b)) return json({error:"invalid_token"},404);
    const row=await env.DB.prepare("SELECT r.badge_number,r.expires_on,r.lifecycle_state,r.status,e.active,e.full_name,e.job_title,o.name AS org_unit FROM badge_requests r JOIN employees e ON e.id=r.employee_id LEFT JOIN org_units o ON o.id=e.org_unit_id WHERE r.id=?").bind(parts[0]).first();
    if(!row) return json({error:"badge_not_found"},404);
    const valid=!!row.active&&row.lifecycle_state==="active"&&["approved","printed"].includes(row.status)&&(!row.expires_on||row.expires_on>=new Date().toISOString().slice(0,10));
    const labels={active:"الباج فعال وصالح",suspended:"الباج موقوف",revoked:"الباج ملغى",lost:"الباج مسجل كمفقود",damaged:"الباج مسجل كتالف"};
    return json({valid,status_label:valid?"الباج فعال وصالح":(labels[row.lifecycle_state]||"الباج غير صالح"),full_name:row.full_name,job_title:row.job_title,org_unit:row.org_unit,badge_number:row.badge_number,expires_on:row.expires_on,lifecycle_state:row.lifecycle_state});
  }
  await ensureDb(env);
  if(method!=="GET"&&path!=="/api/setup/bootstrap"&&!checkOrigin(req)) return json({error:"origin_not_allowed"},403);

  if(path==="/api/setup/status"&&method==="GET") {
    const schema=await schemaReadiness(env);
    const schemaReady=schema.tables_ready&&schema.indexes_ready;
    let count;
    try { if(schemaReady) count=await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first(); } catch {}
    return json({
      bootstrap_available:schemaReady&&!!count&&count.n===0,
      database_tables_ready:schema.tables_ready,
      database_indexes_ready:schema.indexes_ready,
      database_schema_ready:schemaReady,
      bootstrap_configured:!!env.BOOTSTRAP_SECRET&&env.BOOTSTRAP_SECRET.length>=32,
      identity_verification_configured:!!env.NATIONAL_ID_PEPPER&&env.NATIONAL_ID_PEPPER.length>=32,
      private_storage_configured:!!env.BABYLON_HEALTH_FILES
    });
  }
  if(path==="/api/setup/bootstrap"&&method==="POST") {
    if(!checkOrigin(req)) return json({error:"origin_not_allowed"},403);
    if(!env.BOOTSTRAP_SECRET||env.BOOTSTRAP_SECRET.length<32) return json({error:"server_not_configured"},503);
    if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32) return json({error:"identity_verification_not_configured"},503);
    if(!env.BABYLON_HEALTH_FILES) return json({error:"private_storage_not_configured"},503);
    if(!await rateLimit(env,req,"bootstrap",30)) return json({error:"too_many_requests"},429);
    if(!await rateLimitFailure(env,req,null,"bootstrap")) return json({error:"too_many_failed_attempts"},429);
    const supplied=req.headers.get("X-Bootstrap-Secret")||"";
    if(!safeEqual(supplied,env.BOOTSTRAP_SECRET)) return json({error:"unauthorized"},401);
    const data=await bodyJson(req);
    if(!data||typeof data!=="object"||Array.isArray(data)) return json({error:"invalid_json"},400);
    const username=String(data.username||"").trim().toLowerCase();
    const displayName=String(data.display_name||"").trim();
    const password=String(data.password||"");
    if(!/^[a-zA-Z0-9._-]{4,40}$/.test(username)||password.length<14||password.length>256||new TextEncoder().encode(password).length>1024||displayName.length<3||displayName.length>120) return json({error:"invalid_admin_fields"},400);
    let count;
    try { count=await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first(); }
    catch(e) { console.error("[bootstrap] count_failed",e?.name||"Error"); return json({error:"bootstrap_database_check_failed"},503); }
    if(!count||count.n>0) return json({error:"bootstrap_already_used"},409);
    const id=crypto.randomUUID(), salt=randomToken();
    let hash;
    try { hash=await passwordHash(password,salt); }
    catch(e) { console.error("[bootstrap] password_hash_failed",e?.name||"Error",e?.message||""); return json({error:"bootstrap_password_hash_failed"},503); }
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO users(id,username,display_name,password_hash,password_salt,role) VALUES(?,?,?,?,?,'system_admin')").bind(id,username,displayName,hash,salt),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),id,"bootstrap_admin_created","user",id,"{}")
      ]);
    } catch(e) {
      console.error("[bootstrap] account_transaction_failed",e?.name||"Error");
      let after;
      try { after=await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first(); }
      catch(readError) { console.error("[bootstrap] recovery_check_failed",readError?.name||"Error"); return json({error:"bootstrap_recovery_check_failed"},503); }
      if(after&&after.n>0) return json({error:"bootstrap_already_used"},409);
      if(/unique|constraint/i.test(String(e?.message||""))) return json({error:"bootstrap_conflict"},409);
      return json({error:"bootstrap_account_write_failed"},503);
    }
    return json({created:true},201);
  }

  if(path==="/api/auth/login"&&method==="POST") {
    if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32) return json({error:"server_not_configured"},503);
    if(!await rateLimit(env,req,"login",60)) return json({error:"too_many_requests"},429);
    const data=await bodyJson(req); if(!data) return json({error:"invalid_json"},400);
    const username=String(data.username||"").trim().toLowerCase();
    const password=String(data.password||"");
    if(username.length<1||username.length>40||new TextEncoder().encode(password).length>1024) return json({error:"invalid_credentials"},401);
    if(!await rateLimitFailure(env,req,username,"login")) return json({error:"too_many_failed_attempts"},429);
    let user,valid=false;
    try {
      user=await env.DB.prepare("SELECT * FROM users WHERE username=? AND active=1").bind(username).first();
      const candidate=await passwordHash(password,user?.password_salt||"invalid-account-salt");
      valid=!!user&&safeEqual(candidate,user.password_hash);
    } catch(e) { console.error("[auth] login_verification_failed",e?.name||"Error"); return json({error:"authentication_temporarily_unavailable"},503); }
    if(!user||!valid) return json({error:"invalid_credentials"},401);
    const token=randomToken(), expires=Math.floor(Date.now()/1000)+SESSION_TTL;
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").bind(await digest(token),user.id,expires),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"login","user",user.id,"{}")
      ]);
    } catch(e) { console.error("[auth] session_transaction_failed",e?.name||"Error"); return json({error:"session_creation_failed"},503); }
    // Counter cleanup is best-effort: it must never strand a valid session without returning its cookie.
    try { await clearFailureLimits(env,req,username,"login"); }
    catch(e) { console.error("[auth] failure_counter_cleanup_failed",e?.name||"Error"); }
    return json({user:{username:user.username,display_name:user.display_name,role:user.role}},200,{"Set-Cookie":COOKIE+"="+token+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+SESSION_TTL});
  }
  if(path==="/api/auth/logout"&&method==="POST") {
    const token=cookieValue(req,COOKIE); if(token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(token)).run();
    return json({logged_out:true},200,{"Set-Cookie":COOKIE+"=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0"});
  }
  const user=await session(req,env);
  if(path==="/api/auth/me"&&method==="GET") return user?json({user:{username:user.username,display_name:user.display_name,role:user.role}}):json({user:null});

  if(path==="/api/employee/verify"&&method==="POST") {
    if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32) return json({error:"server_not_configured"},503);
    if(!await rateLimit(env,req,"employee_verify",60)) return json({error:"too_many_requests"},429);
    const data=await bodyJson(req); if(!data) return json({error:"invalid_json"},400);
    const name=normalizeName(data.full_name), national=normalizeNationalId(data.national_id);
    if(name.length<5||national.length<8||national.length>20) return json({error:"invalid_identity_fields"},400);
    const idHash=await hmac(national,env.NATIONAL_ID_PEPPER);
    const employee=await env.DB.prepare("SELECT id,employee_number,full_name,job_title,org_unit_id FROM employees WHERE national_id_hash=? AND normalized_name=? AND active=1").bind(idHash,name).first();
    if(!employee) {
      if(!await rateLimitIdentityFailure(env,req,national,name)) return json({error:"too_many_failed_attempts"},429);
      return json({error:"لم يتم العثور على اسمك أو رقمك الوطني"},404);
    }
    try { await clearEmployeeFailureLimit(env,req,national,name); }
    catch(e) { console.error("[employee] failure_counter_cleanup_failed",e?.name||"Error"); }
    const token=randomToken(), tokenHash=await digest(token), expires=Math.floor(Date.now()/1000)+VERIFY_TTL;
    await env.DB.prepare("INSERT INTO verification_tokens(token_hash,employee_id,expires_at) VALUES(?,?,?)").bind(tokenHash,employee.id,expires).run();
    return json({verified:true,verification_token:token,employee:{employee_number:employee.employee_number,full_name:employee.full_name,job_title:employee.job_title}});
  }

  if(path==="/api/employee/request"&&method==="POST") {
    if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32) return json({error:"server_not_configured"},503);
    if(!await rateLimit(env,req,"badge_request",20)) return json({error:"too_many_requests"},429);
    const requestLength=Number(req.headers.get("Content-Length")||0);
    if(requestLength>6*1024*1024) return json({error:"request_too_large"},413);
    if(!env.BABYLON_HEALTH_FILES) return json({error:"private_storage_not_configured"},503);
    const form=await boundedFormData(req,6*1024*1024), token=String(form.get("verification_token")||""), photo=form.get("portrait");
    if(!token||!(photo instanceof File)) return json({error:"verification_and_portrait_required"},400);
    if(!await validImage(photo,["image/jpeg","image/png","image/webp"],MAX_PHOTO_BYTES)) return json({error:"portrait_must_be_valid_jpeg_png_webp_under_5mb"},400);
    const tokenHash=await digest(token), v=await env.DB.prepare("SELECT employee_id,expires_at,used_at FROM verification_tokens WHERE token_hash=?").bind(tokenHash).first();
    if(!v||v.used_at||v.expires_at<Math.floor(Date.now()/1000)) return json({error:"verification_expired"},401);
    const key="portraits/"+v.employee_id+"/"+crypto.randomUUID();
    await putPrivateFile(env,key,photo);
    const requestId=crypto.randomUUID(), badgeNumber="BHID-"+crypto.randomUUID().replace(/-/g,"").slice(0,10).toUpperCase();
    try {
      const now=Math.floor(Date.now()/1000);
      const results=await env.DB.batch([
        env.DB.prepare("INSERT INTO badge_requests(id,employee_id,portrait_key,design_id,status,badge_number,expires_on,design_name_snapshot,design_front_key_snapshot,design_back_key_snapshot) SELECT ?,v.employee_id,?,d.id,'pending',?,'2027-12-31',d.name,d.front_key,d.back_key FROM verification_tokens v JOIN employees e ON e.id=v.employee_id AND e.active=1 LEFT JOIN badge_designs d ON d.active=1 AND d.approved=1 WHERE v.token_hash=? AND v.used_at IS NULL AND v.expires_at>=? AND d.id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM badge_requests r WHERE r.employee_id=v.employee_id AND r.status IN ('pending','approved'))").bind(requestId,key,badgeNumber,tokenHash,now),
        env.DB.prepare("UPDATE verification_tokens SET used_at=CURRENT_TIMESTAMP WHERE token_hash=? AND used_at IS NULL AND expires_at>=? AND employee_id IN (SELECT employee_id FROM badge_requests WHERE id=?)").bind(tokenHash,now,requestId),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,NULL,'badge_request_submitted','badge_request',?,'{}' WHERE EXISTS(SELECT 1 FROM badge_requests WHERE id=?)")
          .bind(crypto.randomUUID(),requestId,requestId)
      ]);
      if(!results[0]?.meta?.changes) {
        await deletePrivateFile(env,key);
        const existing=await env.DB.prepare("SELECT 1 AS found FROM badge_requests r JOIN verification_tokens v ON v.employee_id=r.employee_id WHERE v.token_hash=? AND r.status IN ('pending','approved') LIMIT 1").bind(tokenHash).first();
        return json({error:existing?"active_badge_request_exists":"verification_already_used_or_expired"},409);
      }
    } catch(e) { await deletePrivateFile(env,key); throw e; }
    return json({submitted:true,request_id:requestId,status:"pending"},201);
  }

  if(path==="/api/hr/employees"&&method==="POST") {
    if(!requireRole(user,["system_admin","hr_manager"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req); if(!data) return json({error:"invalid_json"},400);
    const fullName=String(data.full_name||"").trim(), employeeNo=String(data.employee_number||"").trim(), national=normalizeNationalId(data.national_id);
    if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32) return json({error:"server_not_configured"},503);
    if(fullName.length<5||employeeNo.length<2||national.length<8||national.length>20) return json({error:"invalid_employee_fields"},400);
    const id=crypto.randomUUID(), unit=data.org_unit_id||null;
    if(unit) {
      const activeUnit=await env.DB.prepare("SELECT id FROM org_units WHERE id=? AND active=1").bind(unit).first();
      if(!activeUnit) return json({error:"employee_org_unit_inactive_or_missing"},400);
    }
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash,org_unit_id,job_title) VALUES(?,?,?,?,?,?,?)")
          .bind(id,employeeNo,fullName,normalizeName(fullName),await hmac(national,env.NATIONAL_ID_PEPPER),unit,String(data.job_title||"")),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),user.id,"employee_created","employee",id,JSON.stringify({employee_number:employeeNo}))
      ]);
    } catch(e) {
      if(/unique|constraint/i.test(String(e?.message||""))) return json({error:"duplicate_employee_or_invalid_unit"},409);
      throw e;
    }
    return json({created:true,id},201);
  }

  if(path==="/api/hr/employees"&&method==="GET") {
    if(!requireRole(user,["system_admin","hr_manager"])) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT e.id,e.employee_number,e.full_name,e.job_title,e.org_unit_id,e.active,o.name AS org_unit FROM employees e LEFT JOIN org_units o ON o.id=e.org_unit_id ORDER BY e.full_name LIMIT 1000").all();
    return json({employees:rows.results});
  }

  if(path==="/api/admin/users"&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req); if(!data||typeof data!=="object"||Array.isArray(data)) return json({error:"invalid_json"},400);
    const username=String(data.username||"").trim().toLowerCase(), displayName=String(data.display_name||"").trim(), password=String(data.password||"");
    if(!/^[a-zA-Z0-9._-]{4,40}$/.test(username)||password.length<14||password.length>256||new TextEncoder().encode(password).length>1024||displayName.length<3||displayName.length>120||data.role!=="hr_manager") return json({error:"invalid_hr_account"},400);
    const id=crypto.randomUUID(),salt=randomToken();
    let hash;
    try { hash=await passwordHash(password,salt); }
    catch(e) { console.error("[admin] hr_password_hash_failed",e?.name||"Error"); return json({error:"account_creation_temporarily_unavailable"},503); }
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO users(id,username,display_name,password_hash,password_salt,role) VALUES(?,?,?,?,?,'hr_manager')").bind(id,username,displayName,hash,salt),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"hr_account_created","user",id,"{}")
      ]);
    } catch(e) {
      console.error("[admin] hr_account_transaction_failed",e?.name||"Error");
      if(/unique|constraint/i.test(String(e?.message||""))) return json({error:"username_already_exists"},409);
      return json({error:"account_creation_temporarily_unavailable"},503);
    }
    return json({created:true,id},201);
  }

  const employeeEdit=path.match(/^\/api\/hr\/employees\/([0-9a-f-]+)$/i);
  if(employeeEdit&&method==="PUT") {
    if(!requireRole(user,["system_admin","hr_manager"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req); if(!data) return json({error:"invalid_json"},400);
    const fullName=String(data.full_name||"").trim(), employeeNo=String(data.employee_number||"").trim(), national=normalizeNationalId(data.national_id);
    if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32) return json({error:"server_not_configured"},503);
    if(fullName.length<5||employeeNo.length<2||(national&& (national.length<8||national.length>20))) return json({error:"invalid_employee_fields"},400);
    const unit=data.org_unit_id||null;
    if(unit) {
      const activeUnit=await env.DB.prepare("SELECT id FROM org_units WHERE id=? AND active=1").bind(unit).first();
      if(!activeUnit) return json({error:"employee_org_unit_inactive_or_missing"},400);
    }
    try {
      const nationalHash=national?await hmac(national,env.NATIONAL_ID_PEPPER):null;
      const results=await env.DB.batch([
        env.DB.prepare("UPDATE employees SET employee_number=?,full_name=?,normalized_name=?,national_id_hash=COALESCE(?,national_id_hash),org_unit_id=?,job_title=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
          .bind(employeeNo,fullName,normalizeName(fullName),nationalHash,unit,String(data.job_title||""),employeeEdit[1]),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM employees WHERE id=?)")
          .bind(crypto.randomUUID(),user.id,"employee_updated","employee",employeeEdit[1],JSON.stringify({employee_number:employeeNo}),employeeEdit[1])
      ]);
      if(!results[0]?.meta?.changes) return json({error:"employee_not_found"},404);
    } catch(e) {
      if(/unique|constraint/i.test(String(e?.message||""))) return json({error:"duplicate_employee_or_invalid_unit"},409);
      throw e;
    }
    return json({updated:true});
  }
  const employeeHistory=path.match(new RegExp("^/api/hr/employees/([0-9a-f-]+)/history$","i"));
  if(employeeHistory&&method==="GET") {
    if(!requireRole(user,["system_admin","hr_manager"])) return json({error:"forbidden"},403);
    const exists=await env.DB.prepare("SELECT id FROM employees WHERE id=?").bind(employeeHistory[1]).first();
    if(!exists) return json({error:"employee_not_found"},404);
    const rows=await env.DB.prepare("SELECT h.id,h.old_org_unit_id,h.new_org_unit_id,h.change_kind,h.changed_at,h.source,old.name AS old_org_unit,new.name AS new_org_unit FROM employee_org_history h LEFT JOIN org_units old ON old.id=h.old_org_unit_id LEFT JOIN org_units new ON new.id=h.new_org_unit_id WHERE h.employee_id=? ORDER BY h.changed_at DESC,h.rowid DESC LIMIT 200").bind(employeeHistory[1]).all();
    return json({history:rows.results});
  }
  const employeeStatus=path.match(/^\/api\/hr\/employees\/([0-9a-f-]+)\/status$/i);
  if(employeeStatus&&method==="POST") {
    if(!requireRole(user,["system_admin","hr_manager"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    if(typeof data?.active!=="boolean") return json({error:"active_boolean_required"},400);
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE employees SET active=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND active<>?").bind(data.active?1:0,employeeStatus[1],data.active?1:0),
      env.DB.prepare("UPDATE badge_requests SET lifecycle_state='suspended' WHERE employee_id=? AND lifecycle_state='active' AND ?=0").bind(employeeStatus[1],data.active?1:0),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?,?,?,? WHERE changes()>0")
        .bind(crypto.randomUUID(),user.id,data.active?"employee_reactivated":"employee_deactivated","employee",employeeStatus[1],JSON.stringify({badge_action:data.active?"no_automatic_reactivation":"active_badges_suspended"}))
    ]);
    if(!results[0]?.meta?.changes) {
      const current=await env.DB.prepare("SELECT active FROM employees WHERE id=?").bind(employeeStatus[1]).first();
      if(!current) return json({error:"employee_not_found"},404);
      return json({error:"employee_status_unchanged"},409);
    }
    return json({updated:true,active:data.active,badges_suspended:!data.active});
  }
  const disableUser=path.match(/^\/api\/admin\/users\/([0-9a-f-]+)\/disable$/i);
  if(disableUser&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    if(disableUser[1]===user.id) return json({error:"cannot_disable_current_admin"},409);
    const target=await env.DB.prepare("SELECT id FROM users WHERE id=? AND role='hr_manager' AND active=1").bind(disableUser[1]).first();
    if(!target) return json({error:"hr_user_not_found"},404);
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET active=0,updated_at=CURRENT_TIMESTAMP WHERE id=? AND role='hr_manager'").bind(disableUser[1]),
      env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(disableUser[1]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"hr_account_disabled","user",disableUser[1],"{}")
    ]);
    return json({disabled:true});
  }
  if(path==="/api/admin/users"&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT id,username,display_name,active,created_at FROM users WHERE role='hr_manager' ORDER BY display_name").all();
    return json({users:rows.results});
  }
  const enableUser=path.match(/^\/api\/admin\/users\/([0-9a-f-]+)\/enable$/i);
  if(enableUser&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE users SET active=1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND role='hr_manager' AND active=0").bind(enableUser[1]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?,?,?,? WHERE changes()>0")
        .bind(crypto.randomUUID(),user.id,"hr_account_reactivated","user",enableUser[1],"{}")
    ]);
    if(!results[0]?.meta?.changes) {
      const target=await env.DB.prepare("SELECT active FROM users WHERE id=? AND role='hr_manager'").bind(enableUser[1]).first();
      if(!target) return json({error:"hr_user_not_found"},404);
      return json({error:"hr_user_already_active"},409);
    }
    return json({enabled:true});
  }
  if(path==="/api/admin/requests"&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT r.id,r.status,r.lifecycle_state,r.badge_number,r.expires_on,r.submitted_at,e.employee_number,e.full_name,e.job_title,o.name AS org_unit FROM badge_requests r JOIN employees e ON e.id=r.employee_id LEFT JOIN org_units o ON o.id=e.org_unit_id ORDER BY r.submitted_at DESC LIMIT 500").all();
    return json({requests:rows.results});
  }
  const review=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/review$/i);
  if(review&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req); if(!["approved","rejected"].includes(data?.status)) return json({error:"invalid_status"},400);
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE badge_requests SET status=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,review_note=? WHERE id=? AND status='pending' AND employee_id IN (SELECT id FROM employees WHERE active=1)").bind(data.status,user.id,String(data.note||"").slice(0,500),review[1]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?,?,?,? WHERE changes()>0")
        .bind(crypto.randomUUID(),user.id,"badge_request_"+data.status,"badge_request",review[1],JSON.stringify({note:String(data.note||"").slice(0,500)}))
    ]);
    if(!results[0]?.meta?.changes) {
      const current=await env.DB.prepare("SELECT r.status,e.active FROM badge_requests r JOIN employees e ON e.id=r.employee_id WHERE r.id=?").bind(review[1]).first();
      if(!current) return json({error:"request_not_found"},404);
      if(!current.active) return json({error:"employee_inactive"},409);
      return json({error:"request_not_pending"},409);
    }
    return json({reviewed:true,status:data.status});
  }
  const photoMatch=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/photo$/i);
  if(photoMatch&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    if(!env.BABYLON_HEALTH_FILES) return json({error:"private_storage_not_configured"},503);
    const row=await env.DB.prepare("SELECT portrait_key FROM badge_requests WHERE id=?").bind(photoMatch[1]).first();
    if(!row) return json({error:"not_found"},404);
    const response=await getPrivateFileResponse(env,row.portrait_key);
    if(!response) return json({error:"photo_not_found"},404);
    const headers=new Headers(response.headers);headers.set("Content-Disposition","inline; filename=portrait");
    return new Response(response.body,{headers});
  }

  const printedMatch=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/printed$/i);
  if(printedMatch&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE badge_requests SET status='printed' WHERE id=? AND status='approved' AND employee_id IN (SELECT id FROM employees WHERE active=1)").bind(printedMatch[1]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?,?,?,? WHERE changes()>0 AND NOT EXISTS(SELECT 1 FROM audit_logs WHERE action='badge_printed' AND entity_id=?)")
        .bind(crypto.randomUUID(),user.id,"badge_printed","badge_request",printedMatch[1],"{}",printedMatch[1])
    ]);
    if(!results[0]?.meta?.changes) {
      const existing=await env.DB.prepare("SELECT r.status,e.active FROM badge_requests r JOIN employees e ON e.id=r.employee_id WHERE r.id=?").bind(printedMatch[1]).first();
      if(!existing) return json({error:"request_not_found"},404);
      if(!existing.active) return json({error:"employee_inactive"},409);
      if(existing.status!=="printed") return json({error:"request_must_be_approved_before_printing"},409);
    }
    return json({printed:true});
  }
  const reissueMatch=path.match(new RegExp("^/api/admin/requests/([0-9a-f-]+)/reissue$","i"));
  if(reissueMatch&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const old=await env.DB.prepare("SELECT r.id,r.employee_id,r.portrait_key,r.design_id,r.status,r.lifecycle_state,e.active FROM badge_requests r JOIN employees e ON e.id=r.employee_id WHERE r.id=?").bind(reissueMatch[1]).first();
    if(!old) return json({error:"request_not_found"},404);
    if(!old.active) return json({error:"employee_inactive"},409);
    if(!["lost","damaged","suspended"].includes(old.lifecycle_state)) return json({error:"badge_not_eligible_for_reissue"},409);
    if(!["approved","printed"].includes(old.status)) return json({error:"approved_badge_required"},409);
    const existing=await env.DB.prepare("SELECT id FROM badge_requests WHERE replaces_request_id=?").bind(old.id).first();
    if(existing) return json({error:"badge_already_reissued",replacement_request_id:existing.id},409);
    const data=await bodyJson(req), note=String(data?.note||"").trim().slice(0,300);
    if(note.length<5) return json({error:"administrative_reason_required"},400);
    const id=crypto.randomUUID(), badgeNumber="BHID-"+crypto.randomUUID().replace(/-/g,"").slice(0,10).toUpperCase();
    const results=await env.DB.batch([
      env.DB.prepare("INSERT INTO badge_requests(id,employee_id,portrait_key,design_id,status,badge_number,expires_on,lifecycle_state,replaces_request_id,design_name_snapshot,design_front_key_snapshot,design_back_key_snapshot) SELECT ?,employee_id,portrait_key,design_id,'pending',?,'2027-12-31','active',?,design_name_snapshot,design_front_key_snapshot,design_back_key_snapshot FROM badge_requests WHERE id=?")
        .bind(id,badgeNumber,old.id,old.id),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,'badge_reissue_requested','badge_request',?,? WHERE EXISTS(SELECT 1 FROM badge_requests WHERE id=?)")
        .bind(crypto.randomUUID(),user.id,id,JSON.stringify({replaces_request_id:old.id,reason:note}),id)
    ]);
    if(!results[0]?.meta?.changes) return json({error:"reissue_not_created"},409);
    return json({created:true,request_id:id,replaces_request_id:old.id,status:"pending"},201);
  }
  const lifecycleMatch=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/lifecycle$/i);
  if(lifecycleMatch&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    const allowed=["suspended","revoked","lost","damaged"];
    if(!allowed.includes(data?.state)) return json({error:"invalid_badge_lifecycle_state"},400);
    const note=String(data.note||"").trim().slice(0,300);
    if(note.length<5) return json({error:"administrative_reason_required"},400);
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE badge_requests SET lifecycle_state=? WHERE id=? AND lifecycle_state='active' AND status IN ('approved','printed') AND employee_id IN (SELECT id FROM employees WHERE active=1)").bind(data.state,lifecycleMatch[1]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?,?,?,? WHERE changes()>0")
        .bind(crypto.randomUUID(),user.id,"badge_"+data.state,"badge_request",lifecycleMatch[1],JSON.stringify({note}))
    ]);
    if(!results[0]?.meta?.changes) {
      const row=await env.DB.prepare("SELECT r.lifecycle_state,r.status,e.active FROM badge_requests r JOIN employees e ON e.id=r.employee_id WHERE r.id=?").bind(lifecycleMatch[1]).first();
      if(!row) return json({error:"request_not_found"},404);
      if(!row.active) return json({error:"employee_inactive"},409);
      if(row.lifecycle_state!=="active") return json({error:"badge_not_active"},409);
      return json({error:"badge_must_be_approved_or_printed"},409);
    }
    return json({updated:true,lifecycle_state:data.state});
  }
  const snapshotAsset=path.match(new RegExp("^/api/admin/badge-design-snapshot/([0-9a-f-]+)/(front|back)$","i"));
  if(snapshotAsset&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const column=snapshotAsset[2].toLowerCase()==="front"?"design_front_key_snapshot":"design_back_key_snapshot";
    const row=await env.DB.prepare("SELECT "+column+" AS object_key FROM badge_requests WHERE id=?").bind(snapshotAsset[1]).first();
    if(!row) return json({error:"request_not_found"},404);
    if(!row.object_key) return json({error:"design_snapshot_not_found"},404);
    const file=await getPrivateFileResponse(env,row.object_key);
    return file||json({error:"design_snapshot_file_missing"},404);
  }
  const cardMatch=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/card$/i);
  if(cardMatch&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const row=await env.DB.prepare("SELECT r.id,r.badge_number,r.expires_on,r.lifecycle_state,r.status,e.active AS employee_active,e.employee_number,e.full_name,e.job_title,o.name AS org_unit,r.design_front_key_snapshot,r.design_back_key_snapshot,d.id AS design_id FROM badge_requests r JOIN employees e ON e.id=r.employee_id LEFT JOIN org_units o ON o.id=e.org_unit_id LEFT JOIN badge_designs d ON d.id=r.design_id WHERE r.id=?").bind(cardMatch[1]).first();
    if(!row) return json({error:"request_not_found"},404);
    if(!row.employee_active) return json({error:"employee_inactive"},409);
    if(row.lifecycle_state!=="active") return json({error:"badge_not_active"},409);
    if(row.expires_on&&row.expires_on<new Date().toISOString().slice(0,10)) return json({error:"badge_expired"},409);
    if(!["approved","printed"].includes(row.status)) return json({error:"approved_request_required"},409);
    const esc=s=>String(s||"").replace(/[&<>"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));
    const photoUrl="/api/admin/requests/"+row.id+"/photo";
    if(!env.BADGE_QR_SECRET||env.BADGE_QR_SECRET.length<32) return json({error:"badge_qr_secret_not_configured"},503);
    const qrToken=row.id+"."+await hmac("babylon-health-id:public-badge:v1:"+row.id,env.BADGE_QR_SECRET);
    const verifyUrl=new URL("/verify",url.origin);verifyUrl.searchParams.set("token",qrToken);
    const front=row.design_front_key_snapshot?"/api/admin/badge-design-snapshot/"+row.id+"/front":"";
    const back=row.design_back_key_snapshot?"/api/admin/badge-design-snapshot/"+row.id+"/back":"";
    const html="<!doctype html><html lang='ar' dir='rtl'><meta charset='utf-8'><meta name='viewport' content='width=device-width'><title>طباعة الباج</title><style>@page{size:54mm 86mm;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Tahoma,Arial,sans-serif}.sheet{width:54mm;height:86mm;page-break-after:always;position:relative;overflow:hidden;background:#fff;border:1px solid #ddd}.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0}.content{position:relative;z-index:1;height:100%;padding:3mm;text-align:center;display:flex;flex-direction:column;align-items:center}.logo{width:16mm;height:16mm;object-fit:contain;margin-bottom:1mm}.portrait{width:25mm;height:30mm;object-fit:cover;border:1px solid #777;border-radius:2mm;margin:1mm}.name{font-weight:bold;font-size:11pt;margin-top:1mm}.meta{font-size:8pt;line-height:1.5}.backtext{margin:auto;font-size:12pt;font-weight:bold;color:#092e57}.no-print{padding:10px} @media print{.no-print{display:none}}</style><script src='/print.js' defer></script><div class='no-print' data-request-id='"+row.id+"'><button id='printBadge'>طباعة الوجهين</button> <button id='markPrinted'>تأكيد إتمام الطباعة</button><span id='printStatus' role='status'></span></div><section class='sheet'>"+(front?"<img class='bg' src='"+front+"' alt=''>":"")+"<div class='content'><img class='logo' src='/api/public/logo' alt='شعار الدائرة'><div class='meta'>جمهورية العراق<br>وزارة الصحة<br>دائرة صحة بابل</div><img class='portrait' src='"+photoUrl+"' alt='صورة الموظف'><div class='name'>"+esc(row.full_name)+"</div><div class='meta'>"+esc(row.job_title)+"<br>رقم الباج: "+esc(row.badge_number||"—")+"<br>الرقم الوظيفي: "+esc(row.employee_number)+"<br>"+esc(row.org_unit)+"<br>صالح لغاية: "+esc(row.expires_on||"—")+"</div></div></section><section class='sheet'>"+(back?"<img class='bg' src='"+back+"' alt=''>":"")+"<div class='content'><div class='backtext'>قطاع الهاشمية<br>دائرة صحة بابل<br>وزارة الصحة<br><br>هذه البطاقة تعريفية وتُستخدم لأغراض العمل الرسمي فقط.<div id='badgeQr' style='width:25mm;height:25mm;margin:3mm auto;background:white'></div><div style='font-size:6pt'>امسح الرمز للتحقق من صلاحية الباج</div></div></div></section><script src='https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js'></script><script>if(window.QRCode)new QRCode(document.getElementById('badgeQr'),{text:"+JSON.stringify(verifyUrl.toString())+",width:180,height:180,correctLevel:QRCode.CorrectLevel.M});</script></html>";
    return new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'unsafe-inline' https://cdn.jsdelivr.net;"}});
  }
  const designFile=path.match(/^\/api\/admin\/designs\/([0-9a-f-]+)\/(front|back)$/i);
  if(designFile&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    if(!env.BABYLON_HEALTH_FILES) return json({error:"private_storage_not_configured"},503);
    const col=designFile[2]==="front"?"front_key":"back_key";
    const row=await env.DB.prepare("SELECT "+col+" AS object_key FROM badge_designs WHERE id=?").bind(designFile[1]).first();
    if(!row) return json({error:"not_found"},404);
    const response=await getPrivateFileResponse(env,row.object_key);
    if(!response) return json({error:"file_not_found"},404);
    return response;
  }

  if(path==="/api/admin/audit"&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT a.id,a.action,a.entity_type,a.entity_id,a.details_json,a.created_at,u.display_name AS actor FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id ORDER BY a.created_at DESC LIMIT 200").all();
    return json({events:rows.results});
  }
  if(path==="/api/admin/settings"&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT key,value,updated_at FROM settings").all();
    return json({settings:rows.results});
  }
  if(path==="/api/org-units"&&method==="GET") {
    if(!requireRole(user,["system_admin","hr_manager"])) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT id,parent_id,kind,name FROM org_units WHERE active=1 ORDER BY kind,name").all();
    return json({org_units:rows.results});
  }
  if(path==="/api/admin/org-units"&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    if(!data||!["sector","division","center","unit"].includes(data.kind)||String(data.name||"").trim().length<2) return json({error:"invalid_org_unit"},400);
    const parentId=data.parent_id||null;
    if(data.kind==="sector"&&parentId) return json({error:"sector_cannot_have_parent"},400);
    if(data.kind!=="sector"&&!parentId) return json({error:"parent_required_for_this_unit_type"},400);
    if(parentId) {
      const parent=await env.DB.prepare("SELECT kind FROM org_units WHERE id=? AND active=1").bind(parentId).first();
      if(!parent) return json({error:"parent_unit_not_found"},404);
      const allowed={division:["sector"],center:["sector","division"],unit:["division","center"]};
      if(!allowed[data.kind]?.includes(parent.kind)) return json({error:"invalid_parent_unit_type"},400);
    }
    const id=crypto.randomUUID();
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO org_units(id,parent_id,kind,name) VALUES(?,?,?,?)").bind(id,parentId,data.kind,String(data.name).trim()),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),user.id,"org_unit_created","org_unit",id,JSON.stringify({kind:data.kind,parent_id:parentId}))
      ]);
    } catch(e) {
      if(/unique|constraint/i.test(String(e?.message||""))) return json({error:"org_unit_conflict"},409);
      throw e;
    }
    return json({created:true,id},201);
  }
  if(path==="/api/public/logo"&&method==="GET") {
    const setting=await env.DB.prepare("SELECT value FROM settings WHERE key='official_logo_key'").first();
    if(!setting||!env.BABYLON_HEALTH_FILES) return json({error:"logo_not_configured"},404);
    const response=await getPrivateFileResponse(env,setting.value,{publicCache:true});
    return response||json({error:"logo_not_found"},404);
  }
  if(path==="/api/admin/logo"&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    if(!env.BABYLON_HEALTH_FILES) return json({error:"private_storage_not_configured"},503);
    const form=await boundedFormData(req,3*1024*1024), file=form.get("logo");
    if(!await validImage(file,["image/jpeg","image/png","image/webp"],2*1024*1024)) return json({error:"logo_must_be_valid_image_under_2mb"},400);
    const key="official/logo/"+crypto.randomUUID();
    const previous=await env.DB.prepare("SELECT value FROM settings WHERE key='official_logo_key'").first();
    await putPrivateFile(env,key,file);
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO settings(key,value,updated_by) VALUES('official_logo_key',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(key,user.id),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),user.id,"official_logo_updated","setting","official_logo_key","{}")
      ]);
    } catch(e) {
      try { await deletePrivateFile(env,key); } catch(cleanupError) { console.error("[storage] logo_orphan_cleanup_failed",cleanupError?.name||"Error"); }
      throw e;
    }
    if(previous?.value&&previous.value!==key) {
      try { await deletePrivateFile(env,previous.value); }
      catch(e) { console.error("[storage] previous_logo_cleanup_failed",e?.name||"Error"); }
    }
    return json({updated:true});
  }
  if(path==="/api/admin/designs"&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    if(!env.BABYLON_HEALTH_FILES) return json({error:"private_storage_not_configured"},503);
    const form=await boundedFormData(req,11*1024*1024), name=String(form.get("name")||"").trim(), front=form.get("front"), back=form.get("back");
    if(name.length<2||!await validImage(front,["image/jpeg","image/png","image/webp"],5*1024*1024)||!await validImage(back,["image/jpeg","image/png","image/webp"],5*1024*1024)) return json({error:"design_requires_valid_front_and_back_images_under_5mb"},400);
    const id=crypto.randomUUID(), frontKey="designs/"+id+"/front", backKey="designs/"+id+"/back";
    await putPrivateFile(env,frontKey,front);
    try {
      await putPrivateFile(env,backKey,back);
      await env.DB.batch([
        env.DB.prepare("INSERT INTO badge_designs(id,name,front_key,back_key,approved,active,created_by) VALUES(?,?,?, ?,0,0,?)").bind(id,name,frontKey,backKey,user.id),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),user.id,"badge_design_uploaded","badge_design",id,"{}")
      ]);
    } catch(e) {
      for(const objectKey of [frontKey,backKey]) {
        try { await deletePrivateFile(env,objectKey); }
        catch(cleanupError) { console.error("[storage] design_orphan_cleanup_failed",cleanupError?.name||"Error"); }
      }
      throw e;
    }
    return json({created:true,id,status:"pending_approval"},201);
  }
  if(path==="/api/admin/designs"&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT id,name,approved,active,created_at FROM badge_designs ORDER BY created_at DESC").all();
    return json({designs:rows.results});
  }
  const designApprove=path.match(/^\/api\/admin\/designs\/([0-9a-f-]+)\/approve$/i);
  if(designApprove&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const target=await env.DB.prepare("SELECT id FROM badge_designs WHERE id=?").bind(designApprove[1]).first();
    if(!target) return json({error:"design_not_found"},404);
    await env.DB.batch([
      env.DB.prepare("UPDATE badge_designs SET active=0 WHERE active=1"),
      env.DB.prepare("UPDATE badge_designs SET approved=1,active=1 WHERE id=?").bind(designApprove[1]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
        .bind(crypto.randomUUID(),user.id,"badge_design_approved","badge_design",designApprove[1],"{}")
    ]);
    return json({approved:true});
  }

  return json({error:"not_found"},404);
}

function secureResponse(response,request) {
  const headers=new Headers(response.headers);
  headers.set("X-Content-Type-Options","nosniff");
  headers.set("X-Frame-Options","DENY");
  headers.set("Referrer-Policy","strict-origin-when-cross-origin");
  headers.set("Permissions-Policy","camera=(self), microphone=(), geolocation=()");
  headers.set("X-Permitted-Cross-Domain-Policies","none");
  if(new URL(request.url).protocol==="https:") headers.set("Strict-Transport-Security","max-age=31536000; includeSubDomains");
  const contentType=headers.get("Content-Type")||"";
  if(contentType.includes("text/html")&&!headers.has("Content-Security-Policy")) {
    headers.set("Content-Security-Policy","default-src 'self'; script-src 'self' https://cdn.jsdelivr.net 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://cdn.jsdelivr.net; worker-src 'self' blob: https://cdn.jsdelivr.net; media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
  }
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}

async function scheduledMaintenance(env) {
  if(!env.DB) return;
  const now=Math.floor(Date.now()/1000);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at<=?").bind(now),
    env.DB.prepare("DELETE FROM verification_tokens WHERE expires_at<=? OR used_at IS NOT NULL").bind(now),
    env.DB.prepare("DELETE FROM login_attempts WHERE window_started<?").bind(now-86400)
  ]);
}
export default {
  async fetch(request,env) {
    let response;
    try { response=await route(request,env); }
    catch(e) {
      const requestId=crypto.randomUUID();
      if(e instanceof PayloadTooLargeError) response=json({error:"request_too_large",request_id:requestId},413);
      else {
        console.error("[worker] request_failed",requestId,e?.name||"Error");
        response=json({error:"service_temporarily_unavailable",request_id:requestId},503);
      }
    }
    return secureResponse(response,request);
  },
  async scheduled(_event,env,ctx) {
    ctx.waitUntil(scheduledMaintenance(env));
  }
};
