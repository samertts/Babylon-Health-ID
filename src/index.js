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
const REQUIRED_TABLES = ["users","sessions","org_units","employees","employee_org_history","badge_designs","badge_requests","settings","audit_logs","verification_tokens","login_attempts"];
const REQUIRED_INDEXES = ["idx_sessions_expiry","idx_login_attempts_window","idx_audit_actor_created","idx_badge_requests_employee_status","idx_badge_requests_number"];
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
  const keys=[await hmac("failed-ip|"+scope+"|"+requestIp(req),env.NATIONAL_ID_PEPPER)];
  if(username) {
    const accountBase=await accountRateLimitKey(env,"failed|"+username);
    keys.push(await hmac(accountBase+"|"+requestIp(req),env.NATIONAL_ID_PEPPER));
  }
  await env.DB.batch(keys.map(key=>env.DB.prepare("DELETE FROM login_attempts WHERE ip_hash=?").bind(key)));
}
async function clearEmployeeFailureLimit(env,req,national,name) {
  const ipKey=await hmac("failed-ip|employee_verify|"+requestIp(req),env.NATIONAL_ID_PEPPER);
  const keys=[ipKey];
  if(national&&name) {
    const identityKey=await hmac("employee-verify-failed|"+national+"|"+name,env.NATIONAL_ID_PEPPER);
    keys.push(await hmac(identityKey+"|"+requestIp(req),env.NATIONAL_ID_PEPPER));
  }
  await env.DB.batch(keys.map(key=>env.DB.prepare("DELETE FROM login_attempts WHERE ip_hash=?").bind(key)));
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
    const requestLength=Number(req.headers.get("Content-Length")||0);
    if(requestLength>6*1024*1024) return json({error:"request_too_large"},413);
    if(!env.BABYLON_HEALTH_FILES) return json({error:"private_storage_not_configured"},503);
    const form=await boundedFormData(req,6*1024*1024), token=String(form.get("verification_token")||""), photo=form.get("portrait");
    if(!token||!(photo instanceof File)) return json({error:"verification_and_portrait_required"},400);
    if(!await validImage(photo,["image/jpeg","image/png","image/webp"],MAX_PHOTO_BYTES)) return json({error:"portrait_must_be_valid_jpeg_png_webp_under_5mb"},400);
    const activeDesign=await env.DB.prepare("SELECT id FROM badge_designs WHERE active=1 AND approved=1 LIMIT 1").first();
    if(!activeDesign) return json({error:"approved_design_required"},409);
    const officialLogoSetting=await env.DB.prepare("SELECT value FROM settings WHERE key='official_logo_key'").first();
    if(!officialLogoSetting?.value) return json({error:"official_logo_required"},409);
    const officialLogoObject=await env.BABYLON_HEALTH_FILES.get(officialLogoSetting.value);
    if(!officialLogoObject) return json({error:"official_logo_file_missing"},409);
    const tokenHash=await digest(token), v=await env.DB.prepare("SELECT employee_id,expires_at,used_at FROM verification_tokens WHERE token_hash=?").bind(tokenHash).first();
    if(!v||v.used_at||v.expires_at<Math.floor(Date.now()/1000)) return json({error:"verification_expired"},401);
    const key="portraits/"+v.employee_id+"/"+crypto.randomUUID();
    await putPrivateFile(env,key,photo);
    const requestId=crypto.randomUUID();
    const badgeNumber="HSH-"+crypto.randomUUID().replace(/-/g,"").slice(0,8).toUpperCase();
    try {
      const now=Math.floor(Date.now()/1000);
      const results=await env.DB.batch([
        env.DB.prepare("INSERT INTO badge_requests(id,badge_number,employee_id,portrait_key,design_id,status) SELECT ?,?,v.employee_id,?,(SELECT id FROM badge_designs WHERE active=1 AND approved=1 LIMIT 1),'pending' FROM verification_tokens v JOIN employees e ON e.id=v.employee_id AND e.active=1 WHERE v.token_hash=? AND v.used_at IS NULL AND v.expires_at>=?").bind(requestId,badgeNumber,key,tokenHash,now),
        env.DB.prepare("UPDATE verification_tokens SET used_at=CURRENT_TIMESTAMP WHERE token_hash=? AND used_at IS NULL AND expires_at>=? AND employee_id IN (SELECT id FROM employees WHERE active=1)").bind(tokenHash,now)
      ]);
      if(!results[0]?.meta?.changes) {
        await deletePrivateFile(env,key);
        return json({error:"verification_already_used_or_expired"},409);
      }
    } catch(e) { await deletePrivateFile(env,key); throw e; }
    return json({submitted:true,request_id:requestId,badge_number:badgeNumber,status:"pending"},201);
  }

  if(path==="/api/hr/employees"&&method==="POST") {
    if(!requireRole(user,["system_admin","hr_manager"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req); if(!data) return json({error:"invalid_json"},400);
    const fullName=String(data.full_name||"").trim(), employeeNo=String(data.employee_number||"").trim(), national=normalizeNationalId(data.national_id);
    if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32) return json({error:"server_not_configured"},503);
    if(fullName.length<5||employeeNo.length<2||national.length<8||national.length>20) return json({error:"invalid_employee_fields"},400);
    const id=crypto.randomUUID(), unit=data.org_unit_id||null;
    try {
      await env.DB.prepare("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash,org_unit_id,job_title) VALUES(?,?,?,?,?,?,?)")
        .bind(id,employeeNo,fullName,normalizeName(fullName),await hmac(national,env.NATIONAL_ID_PEPPER),unit,String(data.job_title||"")).run();
    } catch(e) { return json({error:"duplicate_employee_or_invalid_unit"},409); }
    await audit(env,user,"employee_created","employee",id,{employee_number:employeeNo});
    return json({created:true,id},201);
  }

  const employeeHistory=path.match(/^\/api\/hr\/employees\/([0-9a-f-]+)\/history$/i);
  if(employeeHistory&&method==="GET") {
    if(!requireRole(user,["system_admin","hr_manager"])) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT h.id,h.from_org_unit_id,h.to_org_unit_id,h.reason,h.changed_at,h.changed_by,fo.name AS from_org_unit,to_org.name AS to_org_unit,u.display_name AS changed_by_name FROM employee_org_history h LEFT JOIN org_units fo ON fo.id=h.from_org_unit_id LEFT JOIN org_units to_org ON to_org.id=h.to_org_unit_id LEFT JOIN users u ON u.id=h.changed_by WHERE h.employee_id=? ORDER BY h.changed_at DESC LIMIT 100").bind(employeeHistory[1]).all();
    return json({history:rows.results});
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
    try {
      const existing=await env.DB.prepare("SELECT id,org_unit_id FROM employees WHERE id=?").bind(employeeEdit[1]).first();
      if(!existing) return json({error:"employee_not_found"},404);
      const unitId=data.org_unit_id||null;
      if(unitId) {
        const unit=await env.DB.prepare("SELECT id FROM org_units WHERE id=? AND active=1").bind(unitId).first();
        if(!unit) return json({error:"active_org_unit_required"},400);
      }
      const nationalHash=national?await hmac(national,env.NATIONAL_ID_PEPPER):null;
      const details=JSON.stringify({employee_number:employeeNo,org_unit_id:unitId,job_title:String(data.job_title||"")});
      const statements=[
        env.DB.prepare("UPDATE employees SET employee_number=?,full_name=?,normalized_name=?,national_id_hash=COALESCE(?,national_id_hash),org_unit_id=?,job_title=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
          .bind(employeeNo,fullName,normalizeName(fullName),nationalHash,unitId,String(data.job_title||""),employeeEdit[1]),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),user.id,existing.org_unit_id===unitId?"employee_updated":"employee_org_unit_changed","employee",employeeEdit[1],details)
      ];
      if(existing.org_unit_id!==unitId) statements.push(
        env.DB.prepare("INSERT INTO employee_org_history(id,employee_id,from_org_unit_id,to_org_unit_id,reason,changed_by) VALUES(?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),employeeEdit[1],existing.org_unit_id,unitId,String(data.transfer_reason||"تحديث الارتباط التنظيمي").trim().slice(0,300),user.id)
      );
      const results=await env.DB.batch(statements);
      if(!results[0]?.meta?.changes) return json({error:"employee_not_found"},404);
    } catch(e) {
      console.error("[hr] employee_update_failed",e?.name||"Error");
      if(/unique|constraint/i.test(String(e?.message||""))) return json({error:"duplicate_employee_or_invalid_unit"},409);
      return json({error:"employee_update_temporarily_unavailable"},503);
    }
    return json({updated:true,audit_recorded:true});
  }
  const employeeStatus=path.match(/^\/api\/hr\/employees\/([0-9a-f-]+)\/status$/i);
  if(employeeStatus&&method==="POST") {
    if(!requireRole(user,["system_admin","hr_manager"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    if(typeof data?.active!=="boolean") return json({error:"active_boolean_required"},400);
    const result=await env.DB.prepare("UPDATE employees SET active=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(data.active?1:0,employeeStatus[1]).run();
    if(!result.meta.changes) return json({error:"employee_not_found"},404);
    await audit(env,user,data.active?"employee_reactivated":"employee_deactivated","employee",employeeStatus[1]);
    return json({updated:true,active:data.active});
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
  if(path==="/api/admin/dashboard"&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const [employees,activeEmployees,requests,pending,approved,rejected,printed,designs,activeDesigns,orgUnits,hrUsers]=await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS n FROM employees").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM employees WHERE active=1").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM badge_requests").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM badge_requests WHERE status='pending'").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM badge_requests WHERE status='approved'").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM badge_requests WHERE status='rejected'").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM badge_requests WHERE status='printed'").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM badge_designs").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM badge_designs WHERE active=1").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM org_units WHERE active=1").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role='hr_manager' AND active=1").first()
    ]);
    const count=row=>Number(row?.n||0);
    return json({employees:count(employees),active_employees:count(activeEmployees),requests:count(requests),pending_requests:count(pending),approved_requests:count(approved),rejected_requests:count(rejected),printed_requests:count(printed),designs:count(designs),active_designs:count(activeDesigns),active_org_units:count(orgUnits),active_hr_users:count(hrUsers)});
  }
  if(path==="/api/admin/users"&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT id,username,display_name,active,created_at FROM users WHERE role='hr_manager' ORDER BY display_name").all();
    return json({users:rows.results});
  }
  if(path==="/api/admin/requests"&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT r.id,r.badge_number,r.status,r.submitted_at,e.employee_number,e.full_name,e.job_title,o.name AS org_unit FROM badge_requests r JOIN employees e ON e.id=r.employee_id LEFT JOIN org_units o ON o.id=e.org_unit_id ORDER BY r.submitted_at DESC LIMIT 500").all();
    return json({requests:rows.results});
  }
  const review=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/review$/i);
  if(review&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req); if(!["approved","rejected"].includes(data?.status)) return json({error:"invalid_status"},400);
    const result=await env.DB.prepare("UPDATE badge_requests SET status=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,review_note=? WHERE id=? AND status='pending'").bind(data.status,user.id,String(data.note||"").slice(0,500),review[1]).run();
    if(!result.meta.changes) return json({error:"request_not_pending"},409);
    await audit(env,user,"badge_request_"+data.status,"badge_request",review[1]);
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
    const existing=await env.DB.prepare("SELECT status FROM badge_requests WHERE id=?").bind(printedMatch[1]).first();
    if(!existing) return json({error:"request_not_found"},404);
    if(existing.status==="printed") return json({printed:true,already_printed:true,audit_recorded:false});
    if(existing.status!=="approved") return json({error:"request_must_be_approved_before_printing"},409);
    try {
      const results=await env.DB.batch([
        env.DB.prepare("UPDATE badge_requests SET status='printed' WHERE id=? AND status='approved'").bind(printedMatch[1]),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),user.id,"badge_printed","badge_request",printedMatch[1],JSON.stringify({status:"printed"}))
      ]);
      if(!results[0]?.meta?.changes) return json({error:"request_state_changed_retry"},409);
    } catch(e) {
      console.error("[badge] print_transition_failed",e?.name||"Error");
      return json({error:"print_status_temporarily_unavailable"},503);
    }
    return json({printed:true,audit_recorded:true});
  }
  const cardMatch=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/card$/i);
  if(cardMatch&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const row=await env.DB.prepare("SELECT r.id,r.badge_number,r.valid_until,r.badge_condition,r.status,e.employee_number,e.full_name,e.job_title,o.name AS org_unit,o.kind AS org_kind,p.name AS parent_org_unit,d.id AS design_id FROM badge_requests r JOIN employees e ON e.id=r.employee_id LEFT JOIN org_units o ON o.id=e.org_unit_id LEFT JOIN org_units p ON p.id=o.parent_id LEFT JOIN badge_designs d ON d.id=r.design_id AND d.approved=1 AND d.active=1 WHERE r.id=?").bind(cardMatch[1]).first();
    if(!row||!["approved","printed"].includes(row.status)) return json({error:"approved_request_required"},409);
    if(!row.design_id) return json({error:"approved_design_required"},409);
    if(row.badge_condition!=="active") return json({error:"badge_not_active"},409);
    const today=new Date().toISOString().slice(0,10);
    if(!row.valid_until||row.valid_until<today) return json({error:"badge_expired"},409);
    const expiryLabel=String(row.valid_until).split("-").reverse().join("/");
    const officialLogo=await env.DB.prepare("SELECT value FROM settings WHERE key='official_logo_key'").first();
    if(!officialLogo?.value) return json({error:"official_logo_required"},409);
    const logoObject=await env.BABYLON_HEALTH_FILES?.get(officialLogo.value);
    if(!logoObject) return json({error:"official_logo_file_missing"},409);
    const esc=s=>String(s||"").replace(/[&<>"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));
    const photoUrl="/api/admin/requests/"+row.id+"/photo";
    const front=row.design_id?"/api/admin/designs/"+row.design_id+"/front":"";
    const back=row.design_id?"/api/admin/designs/"+row.design_id+"/back":"";
    const sectionCenter=row.org_kind==="unit"?(row.parent_org_unit||"—"):(row.org_unit||"—");
    const unitName=row.org_kind==="unit"?(row.org_unit||"—"):"—";
    const field=(label,value)=>"<div class='field'><span class='label'>"+esc(label)+"</span><span class='value'>"+esc(value||"—")+"</span></div>";
    const html="<!doctype html><html lang='ar' dir='rtl'><meta charset='utf-8'><meta name='viewport' content='width=device-width'><title>طباعة الباج</title><style>@page{size:54mm 86mm;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Tahoma,Arial,sans-serif;color:#092e57}.sheet{width:54mm;height:86mm;page-break-after:always;position:relative;overflow:hidden;background:#fff;border:1px solid #d6dee7}.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0}.content{position:relative;z-index:1;height:100%;padding:2.2mm;display:flex;flex-direction:column;gap:1.1mm}.header{height:24mm;display:grid;grid-template-columns:22mm 1fr;gap:2mm;align-items:center;border-bottom:.4mm solid #b4232c;padding-bottom:1mm}.portrait{width:21mm;height:22mm;object-fit:cover;border:.5mm solid #0b2e50;border-radius:1.8mm}.identity{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.4mm;text-align:center}.country{font-size:6.4pt;line-height:1.25;font-weight:bold}.logo{width:11mm;height:11mm;object-fit:contain}.directorate{font-size:6pt;font-weight:bold}.badge-title{background:#0b2e50;color:#fff;border-radius:1.5mm;padding:.8mm 1mm;text-align:center;font-size:7.4pt;font-weight:bold}.sector{background:#eaf0f6;color:#0b2e50;border-right:1mm solid #b4232c;padding:.8mm;text-align:center;font-size:6.8pt;font-weight:bold}.fields{display:grid;grid-template-rows:repeat(7,minmax(0,1fr));gap:.55mm;flex:1}.field{display:grid;grid-template-columns:17mm 1fr;min-height:0;border:.25mm solid #0b2e50;border-radius:1.2mm;overflow:hidden}.field .label{background:#0b2e50;color:#fff;font-size:5.6pt;font-weight:bold;padding:.55mm;display:flex;align-items:center}.field .value{font-size:5.8pt;font-weight:bold;padding:.55mm;display:flex;align-items:center;justify-content:center;text-align:center;overflow-wrap:anywhere}.back-content{position:relative;z-index:1;height:100%;padding:7mm 4mm;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:3mm;color:#0b2e50}.back-logo{width:22mm;height:22mm;object-fit:contain}.back-directorate{font-size:10pt;font-weight:bold}.heartbeat{width:80%;height:1mm;background:#0b2e50;position:relative}.heartbeat:after{content:'';position:absolute;left:42%;top:-2mm;width:18%;height:5mm;border-top:1mm solid #b4232c;border-right:1mm solid #b4232c;transform:skewX(-28deg)}.back-sector{background:#0b2e50;color:#fff;padding:2mm 5mm;border-radius:2mm;font-size:12pt;font-weight:bold}.back-note{font-size:8pt;line-height:1.7}.return-note{font-size:7pt;color:#53677b}.no-print{padding:10px}@media print{.no-print{display:none}}</style><div class='no-print'><button onclick='window.print()'>طباعة الوجهين</button> <button id='markPrinted'>تأكيد إتمام الطباعة</button><span id='printStatus'></span></div><script>document.getElementById('markPrinted').onclick=async()=>{const r=await fetch('/api/admin/requests/"+row.id+"/printed',{method:'POST'});document.getElementById('printStatus').textContent=r.ok?'تم تسجيل الباج كمطبوع':'تعذر تحديث الحالة';};</script><section class='sheet'>"+(front?"<img class='bg' src='"+front+"' alt=''>":"")+"<div class='content'><div class='header'><img class='portrait' src='"+photoUrl+"' alt='صورة الموظف'><div class='identity'><div class='country'>جمهورية العراق<br>وزارة الصحة</div><img class='logo' src='/api/public/logo' alt='شعار دائرة صحة بابل'><div class='directorate'>دائرة صحة بابل</div></div></div><div class='badge-title'>باج تعريفي</div><div class='sector'>قطاع الهاشمية للرعاية الصحية الأولية</div><div class='fields'>"+field("الاسم الكامل",row.full_name)+field("العنوان الوظيفي",row.job_title)+field("الشعبة / المركز الصحي",sectionCenter)+field("الوحدة",unitName)+field("الرقم الوظيفي",row.employee_number)+field("الرقم التسلسلي",row.badge_number)+field("صالح لغاية",expiryLabel)+"</div></div></section><section class='sheet'>"+(back?"<img class='bg' src='"+back+"' alt=''>":"")+"<div class='back-content'><img class='back-logo' src='/api/public/logo' alt='شعار دائرة صحة بابل'><div class='back-directorate'>دائرة صحة بابل<br>وزارة الصحة</div><div class='heartbeat'></div><div class='back-sector'>قطاع الهاشمية</div><div class='back-note'>هذه البطاقة تعريفية وتُستخدم لأغراض العمل الرسمي فقط.</div><div class='return-note'>عند العثور على البطاقة يرجى إعادتها إلى دائرة صحة بابل.</div></div></section></html>";
    return new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'unsafe-inline';"}});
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
  if(path==="/api/admin/org-units/bulk"&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req,128*1024);
    if(!data||!Array.isArray(data.org_units)||data.org_units.length<1||data.org_units.length>10) return json({error:"bulk_org_unit_count_must_be_1_to_10"},400);
    const ids=new Set(),prepared=[];
    const kindParent={division:["sector"],center:["sector","division"],unit:["division","center"]};
    for(const row of data.org_units) {
      if(!row||typeof row!=="object"||Array.isArray(row)) return json({error:"invalid_org_unit_row"},400);
      const name=String(row.name||"").trim(),kind=String(row.kind||""),id=String(row.id||crypto.randomUUID()),parentId=row.parent_id?String(row.parent_id):null;
      if(name.length<2||name.length>160||!["sector","division","center","unit"].includes(kind)||ids.has(id)) return json({error:"invalid_or_duplicate_org_unit_row"},400);
      if(kind==="sector"&&parentId) return json({error:"sector_cannot_have_parent"},400);
      if(kind!=="sector"&&!parentId) return json({error:"parent_required_for_this_unit_type"},400);
      let parentKind=null;
      if(parentId&&ids.has(parentId)) parentKind=prepared.find(x=>x.id===parentId)?.kind||null;
      else if(parentId) { const parent=await env.DB.prepare("SELECT kind FROM org_units WHERE id=? AND active=1").bind(parentId).first(); parentKind=parent?.kind||null; }
      if(parentId&&!parentKind) return json({error:"parent_unit_not_found_or_must_precede_child"},400);
      if(parentId&&!kindParent[kind]?.includes(parentKind)) return json({error:"invalid_parent_unit_type"},400);
      ids.add(id);prepared.push({id,parentId,kind,name});
    }
    const statements=[];
    for(const x of prepared) {
      statements.push(env.DB.prepare("INSERT INTO org_units(id,parent_id,kind,name) VALUES(?,?,?,?)").bind(x.id,x.parentId,x.kind,x.name));
      statements.push(env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"org_unit_created","org_unit",x.id,JSON.stringify({kind:x.kind,source:"bulk_import"})));
    }
    try { await env.DB.batch(statements); }
    catch(e) { console.error("[admin] bulk_org_unit_import_failed",e?.name||"Error"); if(/unique|constraint|foreign key/i.test(String(e?.message||""))) return json({error:"bulk_org_unit_conflict_no_rows_committed"},409); return json({error:"bulk_org_unit_import_failed_no_rows_committed"},503); }
    return json({created:prepared.length,atomic:true},201);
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
    await env.DB.prepare("INSERT INTO org_units(id,parent_id,kind,name) VALUES(?,?,?,?)").bind(id,parentId,data.kind,String(data.name).trim()).run();
    await audit(env,user,"org_unit_created","org_unit",id,{kind:data.kind});
    return json({created:true,id},201);
  }
  const orgUnitEdit=path.match(/^\/api\/admin\/org-units\/([0-9a-f-]+)$/i);
  if(orgUnitEdit&&method==="PUT") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    const name=String(data?.name||"").trim();
    if(name.length<2||name.length>160) return json({error:"invalid_org_unit_name"},400);
    const existing=await env.DB.prepare("SELECT id,parent_id,kind FROM org_units WHERE id=? AND active=1").bind(orgUnitEdit[1]).first();
    if(!existing) return json({error:"org_unit_not_found"},404);
    const parentId=data.parent_id||null;
    if(existing.kind==="sector"&&parentId) return json({error:"sector_cannot_have_parent"},400);
    if(existing.kind!=="sector"&&!parentId) return json({error:"parent_required_for_this_unit_type"},400);
    if(parentId===orgUnitEdit[1]) return json({error:"org_unit_cannot_parent_itself"},400);
    if(parentId) {
      const parent=await env.DB.prepare("SELECT id,kind,parent_id FROM org_units WHERE id=? AND active=1").bind(parentId).first();
      if(!parent) return json({error:"parent_unit_not_found"},404);
      const allowed={division:["sector"],center:["sector","division"],unit:["division","center"]};
      if(!allowed[existing.kind]?.includes(parent.kind)) return json({error:"invalid_parent_unit_type"},400);
      if(existing.kind==="sector") return json({error:"invalid_parent_unit_type"},400);
      let ancestor=parent,depth=0;
      while(ancestor&&depth++<8) {
        if(ancestor.id===orgUnitEdit[1]) return json({error:"org_unit_cycle_detected"},400);
        ancestor=ancestor.parent_id?await env.DB.prepare("SELECT id,parent_id FROM org_units WHERE id=? AND active=1").bind(ancestor.parent_id).first():null;
      }
      if(depth>=8&&ancestor) return json({error:"org_unit_hierarchy_too_deep"},400);
    }
    try {
      await env.DB.batch([
        env.DB.prepare("UPDATE org_units SET name=?,parent_id=? WHERE id=? AND active=1").bind(name,parentId,orgUnitEdit[1]),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"org_unit_updated","org_unit",orgUnitEdit[1],JSON.stringify({kind:existing.kind,parent_id:parentId}))
      ]);
    } catch(e) { console.error("[admin] org_unit_update_failed",e?.name||"Error"); return json({error:"org_unit_update_temporarily_unavailable"},503); }
    return json({updated:true});
  }
  const orgUnitStatus=path.match(/^\/api\/admin\/org-units\/([0-9a-f-]+)\/status$/i);
  if(orgUnitStatus&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    if(typeof data?.active!=="boolean") return json({error:"active_boolean_required"},400);
    const target=await env.DB.prepare("SELECT id,kind FROM org_units WHERE id=? AND active=1").bind(orgUnitStatus[1]).first();
    if(data.active) {
      const changed=await env.DB.prepare("UPDATE org_units SET active=1 WHERE id=? AND active=0").bind(orgUnitStatus[1]).run();
      if(!changed.meta.changes) return json({error:"org_unit_not_found"},404);
      await audit(env,user,"org_unit_reactivated","org_unit",orgUnitStatus[1]);
      return json({updated:true,active:true});
    }
    if(!target) return json({error:"org_unit_not_found"},404);
    const [children,employees,requests]=await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS n FROM org_units WHERE parent_id=? AND active=1").bind(orgUnitStatus[1]).first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM employees WHERE org_unit_id=? AND active=1").bind(orgUnitStatus[1]).first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM badge_requests r JOIN employees e ON e.id=r.employee_id WHERE e.org_unit_id=? AND r.status IN ('pending','approved')").bind(orgUnitStatus[1]).first()
    ]);
    if(Number(children?.n||0)>0||Number(employees?.n||0)>0||Number(requests?.n||0)>0) return json({error:"org_unit_has_active_dependencies",children:Number(children?.n||0),employees:Number(employees?.n||0),requests:Number(requests?.n||0)},409);
    await env.DB.batch([
      env.DB.prepare("UPDATE org_units SET active=0 WHERE id=? AND active=1").bind(orgUnitStatus[1]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"org_unit_deactivated","org_unit",orgUnitStatus[1],"{}")
    ]);
    return json({updated:true,active:false});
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
    await putPrivateFile(env,key,file);
    await env.DB.prepare("INSERT INTO settings(key,value,updated_by) VALUES('official_logo_key',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(key,user.id).run();
    await audit(env,user,"official_logo_updated","setting","official_logo_key");
    return json({updated:true});
  }
  if(path==="/api/admin/designs"&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    if(!env.BABYLON_HEALTH_FILES) return json({error:"private_storage_not_configured"},503);
    const form=await boundedFormData(req,11*1024*1024), name=String(form.get("name")||"").trim(), front=form.get("front"), back=form.get("back");
    if(name.length<2||!await validImage(front,["image/jpeg","image/png","image/webp"],5*1024*1024)||!await validImage(back,["image/jpeg","image/png","image/webp"],5*1024*1024)) return json({error:"design_requires_valid_front_and_back_images_under_5mb"},400);
    const id=crypto.randomUUID(), frontKey="designs/"+id+"/front", backKey="designs/"+id+"/back";
    await putPrivateFile(env,frontKey,front);
    try { await putPrivateFile(env,backKey,back); } catch(e) { await deletePrivateFile(env,frontKey); throw e; }
    await env.DB.prepare("INSERT INTO badge_designs(id,name,front_key,back_key,approved,active,created_by) VALUES(?,?,?, ?,0,0,?)").bind(id,name,frontKey,backKey,user.id).run();
    await audit(env,user,"badge_design_uploaded","badge_design",id);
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
      env.DB.prepare("UPDATE badge_designs SET approved=1,active=1 WHERE id=?").bind(designApprove[1])
    ]);
    await audit(env,user,"badge_design_approved","badge_design",designApprove[1]);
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
