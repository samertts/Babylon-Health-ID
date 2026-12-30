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
const REQUIRED_TABLES = ["users","sessions","org_units","employees","badge_designs","badge_requests","settings","audit_logs","verification_tokens","login_attempts","import_batches","import_batch_rows","employee_unit_history"];
const REQUIRED_INDEXES = ["idx_sessions_expiry","idx_login_attempts_window","idx_audit_actor_created","idx_badge_requests_employee_status","idx_import_batches_status_created","idx_import_batches_creator","idx_import_batch_rows_batch","idx_employee_unit_history_employee","idx_employee_unit_history_current"];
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
    const tokenHash=await digest(token), v=await env.DB.prepare("SELECT employee_id,expires_at,used_at FROM verification_tokens WHERE token_hash=?").bind(tokenHash).first();
    if(!v||v.used_at||v.expires_at<Math.floor(Date.now()/1000)) return json({error:"verification_expired"},401);
    const key="portraits/"+v.employee_id+"/"+crypto.randomUUID();
    await putPrivateFile(env,key,photo);
    const requestId=crypto.randomUUID();
    try {
      const now=Math.floor(Date.now()/1000);
      const results=await env.DB.batch([
        env.DB.prepare("INSERT INTO badge_requests(id,employee_id,portrait_key,design_id,status) SELECT ?,v.employee_id,?,(SELECT id FROM badge_designs WHERE active=1 AND approved=1 LIMIT 1),'pending' FROM verification_tokens v JOIN employees e ON e.id=v.employee_id AND e.active=1 WHERE v.token_hash=? AND v.used_at IS NULL AND v.expires_at>=?").bind(requestId,key,tokenHash,now),
        env.DB.prepare("UPDATE verification_tokens SET used_at=CURRENT_TIMESTAMP WHERE token_hash=? AND used_at IS NULL AND expires_at>=? AND employee_id IN (SELECT id FROM employees WHERE active=1)").bind(tokenHash,now)
      ]);
      if(!results[0]?.meta?.changes) {
        await deletePrivateFile(env,key);
        return json({error:"verification_already_used_or_expired"},409);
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
    try {
      const statements=[
        env.DB.prepare("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash,org_unit_id,job_title,source_type) VALUES(?,?,?,?,?,?,?,'manual')")
          .bind(id,employeeNo,fullName,normalizeName(fullName),await hmac(national,env.NATIONAL_ID_PEPPER),unit,String(data.job_title||"")),
        env.DB.prepare("INSERT INTO employee_unit_history(id,employee_id,org_unit_id,valid_from,reason,changed_by) VALUES(?,?,?,CURRENT_TIMESTAMP,'إضافة موظف إلى السجل',?)")
          .bind(crypto.randomUUID(),id,unit,user.id),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),user.id,"employee_created","employee",id,JSON.stringify({employee_number:employeeNo,source_type:"manual"}))
      ];
      await env.DB.batch(statements);
    } catch(e) { return json({error:"duplicate_employee_or_invalid_unit"},409); }
    return json({created:true,id},201);
  }

  if(path==="/api/hr/imports/preview"&&method==="POST") {
    const data=await bodyJson(req,1024*1024);
    if(!data||!["employees","org_units"].includes(data.type)||!Array.isArray(data.rows)||data.rows.length<1||data.rows.length>1000)
      return json({error:"invalid_import_preview_payload"},400);
    if(data.type==="employees"&&!requireRole(user,["system_admin","hr_manager"])) return json({error:"forbidden"},403);
    if(data.type==="org_units"&&!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    if(data.type==="employees"&&(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32)) return json({error:"server_not_configured"},503);
    const batchId=crypto.randomUUID(),statements=[];
    const fileName=String(data.source_filename||"workbook.xlsx").replace(/[\/\\r\\n]/g,"_").slice(0,120);
    const seenNumbers=new Set(),seenNational=new Set(),seenNames=new Set(),refs=new Map();
    const allowed={sector:[],division:["sector"],center:["division"],unit:["center"]};
    let errorsTotal=0,warningsTotal=0;
    for(let i=0;i<data.rows.length;i++){
      const row=data.rows[i]||{},errors=[],warnings=[];
      let payload={id:crypto.randomUUID()};
      if(data.type==="employees"){
        const employeeNo=String(row.employee_number||"").trim(),fullName=String(row.full_name||"").trim();
        const national=normalizeNationalId(row.national_id),jobTitle=String(row.job_title||"").trim().slice(0,160);
        const unitId=row.org_unit_id?String(row.org_unit_id):null;
        if(employeeNo.length<2||employeeNo.length>40)errors.push("invalid_employee_number");
        if(fullName.length<5||fullName.length>160)errors.push("invalid_full_name");
        if(national.length<8||national.length>20)errors.push("invalid_national_id");
        if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32)return json({error:"server_not_configured"},503);
        const nationalHash=national?await hmac(national,env.NATIONAL_ID_PEPPER):"";
        const noKey=employeeNo.toLowerCase(),nameKey=normalizeName(fullName);
        if(noKey&&seenNumbers.has(noKey))errors.push("duplicate_employee_number_in_file");else if(noKey)seenNumbers.add(noKey);
        if(nationalHash&&seenNational.has(nationalHash))errors.push("duplicate_national_id_in_file");else if(nationalHash)seenNational.add(nationalHash);
        if(nameKey&&seenNames.has(nameKey))warnings.push("possible_duplicate_name_in_file");else if(nameKey)seenNames.add(nameKey);
        if(noKey){const exists=await env.DB.prepare("SELECT id FROM employees WHERE lower(employee_number)=? LIMIT 1").bind(noKey).first();if(exists)errors.push("employee_number_already_exists");}
        if(nationalHash){const exists=await env.DB.prepare("SELECT id FROM employees WHERE national_id_hash=? LIMIT 1").bind(nationalHash).first();if(exists)errors.push("national_id_already_exists");}
        if(nameKey){const exists=await env.DB.prepare("SELECT id FROM employees WHERE normalized_name=? LIMIT 1").bind(nameKey).first();if(exists)warnings.push("possible_duplicate_name_in_registry");}
        if(unitId){const unit=await env.DB.prepare("SELECT id FROM org_units WHERE id=? AND active=1").bind(unitId).first();if(!unit)errors.push("org_unit_not_found_or_inactive");}
        payload={id:payload.id,employee_number:employeeNo,full_name:fullName,normalized_name:nameKey,national_id_hash:nationalHash,job_title:jobTitle,org_unit_id:unitId};
      } else {
        const name=String(row.name||"").trim(),kind=String(row.kind||""),ref=String(row.ref||"").trim();
        const parentRef=String(row.parent_ref||"").trim(),parentId=row.parent_id?String(row.parent_id):null;
        if(name.length<2||name.length>120)errors.push("invalid_org_unit_name");
        if(!Object.prototype.hasOwnProperty.call(allowed,kind)||!ref||ref.length>64||refs.has(ref))errors.push("invalid_or_duplicate_org_unit_ref_or_kind");
        let parentKind=null,resolvedParent=null;
        if(kind==="sector"&&(parentRef||parentId))errors.push("sector_cannot_have_parent");
        if(kind!=="sector"){
          if(parentRef){
            const p=refs.get(parentRef);
            if(!p)errors.push("parent_reference_missing_or_not_before_child");
            else {parentKind=p.kind;resolvedParent=p.id;}
          } else if(parentId){
            const p=await env.DB.prepare("SELECT id,kind FROM org_units WHERE id=? AND active=1").bind(parentId).first();
            if(!p)errors.push("parent_unit_not_found_or_inactive");else{parentKind=p.kind;resolvedParent=p.id;}
          } else errors.push("orphan_org_unit_missing_parent");
          if(parentKind&&!allowed[kind]?.includes(parentKind))errors.push("invalid_org_hierarchy_relationship");
        }
        const nameKey=normalizeName(name);
        if(nameKey){
          const existing=await env.DB.prepare("SELECT id FROM org_units WHERE active=1 AND kind=? AND lower(name)=lower(?) LIMIT 1").bind(kind,name).first();
          if(existing)errors.push("org_unit_already_exists");
          if([...refs.values()].some(x=>x.kind===kind&&x.name_key===nameKey))errors.push("duplicate_org_unit_in_file");
        }
        payload={id:payload.id,name,kind,parent_id:resolvedParent,ref,name_key:nameKey};
        if(ref&&!refs.has(ref)&&Object.prototype.hasOwnProperty.call(allowed,kind))refs.set(ref,{id:payload.id,kind,name_key:nameKey});
      }
      errorsTotal+=errors.length;warningsTotal+=warnings.length;
      statements.push(env.DB.prepare("INSERT INTO import_batch_rows(id,batch_id,row_number,payload_json,errors_json,warnings_json) VALUES(?,?,?,?,?,?)")
        .bind(crypto.randomUUID(),batchId,i+2,JSON.stringify(payload),JSON.stringify(errors),JSON.stringify(warnings)));
    }
    statements.unshift(env.DB.prepare("INSERT INTO import_batches(id,import_type,status,source_filename,total_rows,error_count,warning_count,created_by) VALUES(?,?,'staged',?,?,?,?,?)")
      .bind(batchId,data.type,fileName,data.rows.length,errorsTotal,warningsTotal,user.id));
    statements.push(env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
      .bind(crypto.randomUUID(),user.id,"import_preview_created","import_batch",batchId,JSON.stringify({type:data.type,total_rows:data.rows.length,error_count:errorsTotal,warning_count:warningsTotal})));
    await env.DB.batch(statements);
    return json({batch_id:batchId,status:"staged",total_rows:data.rows.length,error_count:errorsTotal,warning_count:warningsTotal,can_approve:errorsTotal===0},201);
  }

  if(path==="/api/hr/imports"&&method==="GET") {
    if(!requireRole(user,["system_admin","hr_manager"]))return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT id,import_type,status,source_filename,total_rows,error_count,warning_count,created_at,approved_at,cancelled_at FROM import_batches WHERE (?='system_admin' OR created_by=?) ORDER BY created_at DESC LIMIT 100")
      .bind(user.role,user.id).all();
    return json({imports:rows.results});
  }
  const importDetail=path.match(/^\/api\/hr\/imports\/([0-9a-f-]+)$/i);
  if(importDetail&&method==="GET") {
    if(!requireRole(user,["system_admin","hr_manager"]))return json({error:"forbidden"},403);
    const batch=await env.DB.prepare("SELECT * FROM import_batches WHERE id=? AND (?='system_admin' OR created_by=?)").bind(importDetail[1],user.role,user.id).first();
    if(!batch)return json({error:"import_not_found"},404);
    const rows=await env.DB.prepare("SELECT row_number,payload_json,errors_json,warnings_json FROM import_batch_rows WHERE batch_id=? ORDER BY row_number").bind(batch.id).all();
    return json({batch,rows:rows.results.map(r=>{const p=JSON.parse(r.payload_json);delete p.national_id_hash;return {row_number:r.row_number,payload:p,errors:JSON.parse(r.errors_json),warnings:JSON.parse(r.warnings_json)};})});
  }
  const importCancel=path.match(/^\/api\/hr\/imports\/([0-9a-f-]+)\/cancel$/i);
  if(importCancel&&method==="POST") {
    if(!requireRole(user,["system_admin","hr_manager"]))return json({error:"forbidden"},403);
    const batch=await env.DB.prepare("SELECT id,created_by,status FROM import_batches WHERE id=?").bind(importCancel[1]).first();
    if(!batch|| (user.role!=="system_admin"&&batch.created_by!==user.id))return json({error:"import_not_found"},404);
    if(batch.status!=="staged")return json({error:"only_unapproved_imports_can_be_cancelled"},409);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM import_batch_rows WHERE batch_id=?").bind(batch.id),
      env.DB.prepare("UPDATE import_batches SET status='cancelled',cancelled_by=?,cancelled_at=CURRENT_TIMESTAMP WHERE id=? AND status='staged'").bind(user.id,batch.id),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"import_cancelled","import_batch",batch.id,"{}")
    ]);
    return json({cancelled:true});
  }
  const importApprove=path.match(/^\/api\/hr\/imports\/([0-9a-f-]+)\/approve$/i);
  if(importApprove&&method==="POST") {
    const batch=await env.DB.prepare("SELECT * FROM import_batches WHERE id=?").bind(importApprove[1]).first();
    if(!batch)return json({error:"import_not_found"},404);
    if(batch.import_type==="employees"&&!requireRole(user,["system_admin","hr_manager"]))return json({error:"forbidden"},403);
    if(batch.import_type==="org_units"&&!requireRole(user,["system_admin"]))return json({error:"forbidden"},403);
    if(user.role!=="system_admin"&&batch.created_by!==user.id)return json({error:"import_not_found"},404);
    if(batch.status!=="staged")return json({error:"import_not_pending"},409);
    if(batch.error_count>0)return json({error:"import_contains_validation_errors",error_count:batch.error_count},409);
    const statements=[];
    if(batch.import_type==="employees"){
      statements.push(env.DB.prepare("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash,org_unit_id,job_title,source_type,source_import_id,source_row_number) SELECT json_extract(payload_json,'$.id'),json_extract(payload_json,'$.employee_number'),json_extract(payload_json,'$.full_name'),json_extract(payload_json,'$.normalized_name'),json_extract(payload_json,'$.national_id_hash'),json_extract(payload_json,'$.org_unit_id'),json_extract(payload_json,'$.job_title'),'excel',batch_id,row_number FROM import_batch_rows WHERE batch_id=? ORDER BY row_number").bind(batch.id));
      statements.push(env.DB.prepare("INSERT INTO employee_unit_history(id,employee_id,org_unit_id,valid_from,reason,source_import_id,changed_by) SELECT lower(hex(randomblob(16))),json_extract(payload_json,'$.id'),json_extract(payload_json,'$.org_unit_id'),CURRENT_TIMESTAMP,'استيراد سجل الموظفين',?,? FROM import_batch_rows WHERE batch_id=?").bind(batch.id,user.id,batch.id));
    } else {
      statements.push(env.DB.prepare("INSERT INTO org_units(id,parent_id,kind,name,source_type,source_import_id,source_row_number) SELECT json_extract(payload_json,'$.id'),json_extract(payload_json,'$.parent_id'),json_extract(payload_json,'$.kind'),json_extract(payload_json,'$.name'),'excel',batch_id,row_number FROM import_batch_rows WHERE batch_id=? ORDER BY row_number").bind(batch.id));
    }
    statements.push(env.DB.prepare("UPDATE import_batches SET status='approved',approved_by=?,approved_at=CURRENT_TIMESTAMP WHERE id=? AND status='staged'").bind(user.id,batch.id));
    statements.push(env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"import_approved","import_batch",batch.id,JSON.stringify({type:batch.import_type,rows:batch.total_rows})));
    try{await env.DB.batch(statements);}catch{return json({error:"import_commit_conflict_or_constraint_violation"},409);}
    return json({approved:true,imported:batch.total_rows});
  }

  if(path==="/api/hr/employees/unassigned"&&method==="GET") {
    if(!requireRole(user,["system_admin","hr_manager"]))return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT e.id,e.employee_number,e.full_name,e.job_title,e.active,e.created_at,e.source_type,o.name AS org_unit FROM employees e LEFT JOIN org_units o ON o.id=e.org_unit_id WHERE e.org_unit_id IS NULL ORDER BY e.full_name LIMIT 1000").all();
    const total=await env.DB.prepare("SELECT COUNT(*) AS total FROM employees WHERE org_unit_id IS NULL").first();
    return json({employees:rows.results,total:Number(total?.total||0)});
  }

  const employeeMove=path.match(/^\/api\/hr\/employees\/([0-9a-f-]+)\/move$/i);
  if(employeeMove&&method==="POST") {
    if(!requireRole(user,["system_admin","hr_manager"]))return json({error:"forbidden"},403);
    const data=await bodyJson(req),targetId=data?.org_unit_id?String(data.org_unit_id):null,reason=String(data?.reason||"").trim();
    if(!targetId||reason.length<3||reason.length>500)return json({error:"target_unit_and_reason_required"},400);
    const [employee,unit]=await Promise.all([
      env.DB.prepare("SELECT id,org_unit_id,created_at FROM employees WHERE id=?").bind(employeeMove[1]).first(),
      env.DB.prepare("SELECT id,kind FROM org_units WHERE id=? AND active=1").bind(targetId).first()
    ]);
    if(!employee)return json({error:"employee_not_found"},404);
    if(!unit)return json({error:"org_unit_not_found_or_inactive"},404);
    if(employee.org_unit_id===targetId)return json({error:"employee_already_in_target_unit"},409);
    const now=new Date().toISOString(),oldUnit=employee.org_unit_id;
    const statements=[
      env.DB.prepare("UPDATE employees SET org_unit_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND org_unit_id IS ?").bind(targetId,employee.id,oldUnit),
      env.DB.prepare("UPDATE employee_unit_history SET valid_to=? WHERE employee_id=? AND valid_to IS NULL AND EXISTS (SELECT 1 FROM employees e WHERE e.id=? AND e.org_unit_id=?)").bind(now,employee.id,employee.id,targetId),
      env.DB.prepare("INSERT INTO employee_unit_history(id,employee_id,org_unit_id,valid_from,reason,changed_by) SELECT ?,?,?,?, ?,? WHERE EXISTS (SELECT 1 FROM employees e WHERE e.id=? AND e.org_unit_id=?)").bind(crypto.randomUUID(),employee.id,targetId,now,reason,user.id,employee.id,targetId),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM employees e WHERE e.id=? AND e.org_unit_id=?)").bind(crypto.randomUUID(),user.id,"employee_unit_moved","employee",employee.id,JSON.stringify({from_org_unit_id:oldUnit,to_org_unit_id:targetId,reason}),employee.id,targetId)
    ];
    const results=await env.DB.batch(statements);
    if(!results?.[0]?.meta?.changes)return json({error:"employee_unit_changed_concurrently"},409);
    return json({moved:true,from_org_unit_id:oldUnit,to_org_unit_id:targetId});
  }
  const employeeHistory=path.match(/^\/api\/hr\/employees\/([0-9a-f-]+)\/history$/i);
  if(employeeHistory&&method==="GET") {
    if(!requireRole(user,["system_admin","hr_manager"]))return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT h.id,h.org_unit_id,o.name AS org_unit,h.valid_from,h.valid_to,h.reason,u.display_name AS changed_by FROM employee_unit_history h LEFT JOIN org_units o ON o.id=h.org_unit_id LEFT JOIN users u ON u.id=h.changed_by WHERE h.employee_id=? ORDER BY h.valid_from DESC").bind(employeeHistory[1]).all();
    return json({history:rows.results});
  }

  if(path==="/api/hr/employees/bulk"&&method==="POST") {
    if(!requireRole(user,["system_admin","hr_manager"])) return json({error:"forbidden"},403);
    if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32) return json({error:"server_not_configured"},503);
    const data=await bodyJson(req,256*1024);
    if(!data||!Array.isArray(data.employees)||data.employees.length<1||data.employees.length>10) return json({error:"bulk_employee_count_must_be_1_to_10"},400);
    const seenNumbers=new Set(),seenNational=new Set(),prepared=[];
    for(const item of data.employees) {
      if(!item||typeof item!=="object"||Array.isArray(item)) return json({error:"invalid_employee_row"},400);
      const employeeNo=String(item.employee_number||"").trim(),fullName=String(item.full_name||"").trim(),national=normalizeNationalId(item.national_id);
      if(employeeNo.length<2||employeeNo.length>40||fullName.length<5||fullName.length>160||national.length<8||national.length>20) return json({error:"invalid_employee_fields"},400);
      const noKey=employeeNo.toLowerCase(),nationalHash=await hmac(national,env.NATIONAL_ID_PEPPER);
      if(seenNumbers.has(noKey)||seenNational.has(nationalHash)) return json({error:"duplicate_employee_inside_import"},409);
      seenNumbers.add(noKey);seenNational.add(nationalHash);
      prepared.push({id:crypto.randomUUID(),employeeNo,fullName,nationalHash,jobTitle:String(item.job_title||"").trim().slice(0,160)});
    }
    const statements=[];
    for(const e of prepared) {
      statements.push(env.DB.prepare("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash,job_title) VALUES(?,?,?,?,?,?)")
        .bind(e.id,e.employeeNo,e.fullName,normalizeName(e.fullName),e.nationalHash,e.jobTitle));
      statements.push(env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
        .bind(crypto.randomUUID(),user.id,"employee_created","employee",e.id,JSON.stringify({employee_number:e.employeeNo,source:"bulk_import"})));
    }
    try {
      await env.DB.batch(statements);
    } catch(e) {
      console.error("[hr] bulk_employee_transaction_failed",e?.name||"Error");
      if(/unique|constraint|foreign key/i.test(String(e?.message||""))) return json({error:"bulk_import_conflict_no_rows_committed"},409);
      return json({error:"bulk_import_failed_no_rows_committed"},503);
    }
    return json({created:prepared.length,atomic:true},201);
  }

  if(path==="/api/hr/employees"&&method==="GET") {
    if(!requireRole(user,["system_admin","hr_manager"])) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT e.id,e.employee_number,e.full_name,e.job_title,e.org_unit_id,e.active,e.created_at,e.source_type,e.source_import_id,e.source_row_number,o.name AS org_unit FROM employees e LEFT JOIN org_units o ON o.id=e.org_unit_id ORDER BY e.full_name LIMIT 1000").all();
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
      const current=await env.DB.prepare("SELECT id,org_unit_id FROM employees WHERE id=?").bind(employeeEdit[1]).first();
      if(!current)return json({error:"employee_not_found"},404);
      if((data.org_unit_id||null)!==(current.org_unit_id||null))return json({error:"employee_unit_change_requires_move_endpoint"},409);
      const nationalHash=national?await hmac(national,env.NATIONAL_ID_PEPPER):null;
      const result=await env.DB.prepare("UPDATE employees SET employee_number=?,full_name=?,normalized_name=?,national_id_hash=COALESCE(?,national_id_hash),job_title=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
        .bind(employeeNo,fullName,normalizeName(fullName),nationalHash,String(data.job_title||""),employeeEdit[1]).run();
      if(!result.meta.changes) return json({error:"employee_not_found"},404);
    } catch { return json({error:"duplicate_employee_or_invalid_unit"},409); }
    await audit(env,user,"employee_updated","employee",employeeEdit[1],{employee_number:employeeNo});
    return json({updated:true});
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
  const enableUser=path.match(/^\/api\/admin\/users\/([0-9a-f-]+)\/enable$/i);
  if(enableUser&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const target=await env.DB.prepare("SELECT id FROM users WHERE id=? AND role='hr_manager' AND active=0").bind(enableUser[1]).first();
    if(!target) return json({error:"inactive_hr_user_not_found"},404);
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET active=1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND role='hr_manager' AND active=0").bind(enableUser[1]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"hr_account_enabled","user",enableUser[1],"{}")
    ]);
    return json({enabled:true});
  }
  const resetHr=path.match(/^\/api\/admin\/users\/([0-9a-f-]+)\/password$/i);
  if(resetHr&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req),password=String(data?.password||"");
    if(password.length<14||password.length>256||new TextEncoder().encode(password).length>1024) return json({error:"password_must_be_14_to_256_characters"},400);
    const target=await env.DB.prepare("SELECT id FROM users WHERE id=? AND role='hr_manager'").bind(resetHr[1]).first();
    if(!target) return json({error:"hr_user_not_found"},404);
    const salt=toHex(crypto.getRandomValues(new Uint8Array(16)));
    const hash=await passwordHash(password,salt);
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET password_hash=?,password_salt=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND role='hr_manager'").bind(hash,salt,target.id),
      env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(target.id),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"hr_password_reset","user",target.id,"{}")
    ]);
    return json({reset:true,sessions_revoked:true});
  }
  if(path==="/api/admin/users"&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT id,username,display_name,active,created_at FROM users WHERE role='hr_manager' ORDER BY display_name").all();
    return json({users:rows.results});
  }
  if(path==="/api/admin/requests"&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT r.id,r.status,r.submitted_at,e.employee_number,e.full_name,e.job_title,o.name AS org_unit FROM badge_requests r JOIN employees e ON e.id=r.employee_id LEFT JOIN org_units o ON o.id=e.org_unit_id ORDER BY r.submitted_at DESC LIMIT 500").all();
    return json({requests:rows.results});
  }
  const review=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/review$/i);
  if(review&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req); if(!["approved","rejected"].includes(data?.status)) return json({error:"invalid_status"},400);
    const note=String(data.note||"").trim().slice(0,500);
    if(data.status==="rejected"&&note.length<5) return json({error:"rejection_reason_required"},400);
    const result=await env.DB.prepare("UPDATE badge_requests SET status=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,review_note=? WHERE id=? AND status='pending'").bind(data.status,user.id,note,review[1]).run();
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
    const result=await env.DB.prepare("UPDATE badge_requests SET status='printed' WHERE id=? AND status='approved'").bind(printedMatch[1]).run();
    if(!result.meta.changes) {
      const existing=await env.DB.prepare("SELECT status FROM badge_requests WHERE id=?").bind(printedMatch[1]).first();
      if(!existing) return json({error:"request_not_found"},404);
      if(existing.status!=="printed") return json({error:"request_must_be_approved_before_printing"},409);
    }
    await audit(env,user,"badge_printed","badge_request",printedMatch[1]);
    return json({printed:true});
  }
  const cardMatch=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/card$/i);
  if(cardMatch&&method==="GET") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const row=await env.DB.prepare("SELECT r.id,r.status,e.employee_number,e.full_name,e.job_title,o.name AS org_unit,d.id AS design_id FROM badge_requests r JOIN employees e ON e.id=r.employee_id LEFT JOIN org_units o ON o.id=e.org_unit_id LEFT JOIN badge_designs d ON d.id=r.design_id WHERE r.id=?").bind(cardMatch[1]).first();
    if(!row||!["approved","printed"].includes(row.status)) return json({error:"approved_request_required"},409);
    const esc=s=>String(s||"").replace(/[&<>"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));
    const photoUrl="/api/admin/requests/"+row.id+"/photo";
    const front=row.design_id?"/api/admin/designs/"+row.design_id+"/front":"";
    const back=row.design_id?"/api/admin/designs/"+row.design_id+"/back":"";
    const html="<!doctype html><html lang='ar' dir='rtl'><meta charset='utf-8'><meta name='viewport' content='width=device-width'><title>طباعة الباج</title><style>@page{size:54mm 86mm;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Tahoma,Arial,sans-serif}.sheet{width:54mm;height:86mm;page-break-after:always;position:relative;overflow:hidden;background:#fff;border:1px solid #ddd}.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0}.content{position:relative;z-index:1;height:100%;padding:3mm;text-align:center;display:flex;flex-direction:column;align-items:center}.logo{width:16mm;height:16mm;object-fit:contain;margin-bottom:1mm}.portrait{width:25mm;height:30mm;object-fit:cover;border:1px solid #777;border-radius:2mm;margin:1mm}.name{font-weight:bold;font-size:11pt;margin-top:1mm}.meta{font-size:8pt;line-height:1.5}.backtext{margin:auto;font-size:12pt;font-weight:bold;color:#092e57}.no-print{padding:10px} @media print{.no-print{display:none}}</style><div class='no-print'><button onclick='window.print()'>طباعة الوجهين</button> <button id='markPrinted'>تأكيد إتمام الطباعة</button><span id='printStatus'></span></div><script>document.getElementById('markPrinted').onclick=async()=>{const r=await fetch('/api/admin/requests/"+row.id+"/printed',{method:'POST'});document.getElementById('printStatus').textContent=r.ok?'تم تسجيل الباج كمطبوع':'تعذر تحديث الحالة';};</script><section class='sheet'>"+(front?"<img class='bg' src='"+front+"' alt=''>":"")+"<div class='content'><img class='logo' src='/api/public/logo' alt='شعار الدائرة'><div class='meta'>جمهورية العراق<br>وزارة الصحة<br>دائرة صحة بابل</div><img class='portrait' src='"+photoUrl+"' alt='صورة الموظف'><div class='name'>"+esc(row.full_name)+"</div><div class='meta'>"+esc(row.job_title)+"<br>الرقم الوظيفي: "+esc(row.employee_number)+"<br>"+esc(row.org_unit)+"</div></div></section><section class='sheet'>"+(back?"<img class='bg' src='"+back+"' alt=''>":"")+"<div class='content'><div class='backtext'>قطاع الهاشمية<br>دائرة صحة بابل<br>وزارة الصحة<br><br>هذه البطاقة تعريفية وتُستخدم لأغراض العمل الرسمي فقط.</div></div></section></html>";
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
  if(path==="/api/admin/settings"&&method==="PUT") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    const allowed={"badge_width_mm":/^(54|86)$/,"badge_height_mm":/^(54|86)$/,"admin_phone":/^07[0-9]{9}$/,"whatsapp_enabled":/^(true|false)$/,"badge_expiry":/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/};
    if(!data||typeof data.key!=="string"||!allowed[data.key]||!allowed[data.key].test(String(data.value))) return json({error:"invalid_setting"},400);
    if(data.key==="badge_width_mm"&&String(data.value)!=="54") return json({error:"badge_width_fixed_at_54mm"},400);
    if(data.key==="badge_height_mm"&&String(data.value)!=="86") return json({error:"badge_height_fixed_at_86mm"},400);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO settings(key,value,updated_by) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(data.key,String(data.value),user.id),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"system_setting_updated","setting",data.key,JSON.stringify({value:String(data.value)}))
    ]);
    return json({updated:true});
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
      const allowed={division:["sector"],center:["division"],unit:["center"]};
      if(!allowed[data.kind]?.includes(parent.kind)) return json({error:"invalid_parent_unit_type"},400);
    }
    const id=crypto.randomUUID();
    await env.DB.prepare("INSERT INTO org_units(id,parent_id,kind,name) VALUES(?,?,?,?)").bind(id,parentId,data.kind,String(data.name).trim()).run();
    await audit(env,user,"org_unit_created","org_unit",id,{kind:data.kind});
    return json({created:true,id},201);
  }
  if(path==="/api/admin/org-units/import"&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req),rows=data?.units;
    if(!Array.isArray(rows)||rows.length<1||rows.length>10) return json({error:"org_import_batch_must_contain_1_to_10_rows"},400);
    const ids=new Map(),seen=new Set(),statements=[];
    const allowed={sector:[],division:["sector"],center:["division"],unit:["center"]};
    for(let i=0;i<rows.length;i++){
      const row=rows[i],name=String(row?.name||"").trim(),kind=String(row?.kind||""),ref=String(row?.ref||"").trim();
      if(name.length<2||name.length>120||!allowed[kind]||!ref||ref.length>64||seen.has(ref)) return json({error:"invalid_or_duplicate_org_import_row",row:i+1},400);
      seen.add(ref);
      const parentId=row.parent_ref?ids.get(String(row.parent_ref)):row.parent_id||null;
      if(kind==="sector"&&parentId) return json({error:"sector_cannot_have_parent",row:i+1},400);
      if(kind!=="sector"&&!parentId) return json({error:"parent_required_for_this_unit_type",row:i+1},400);
      if(parentId){
        let parentKind;
        if(row.parent_ref){const parentIndex=rows.findIndex(x=>String(x.ref)===String(row.parent_ref));const p=parentIndex>=0&&parentIndex<i&&ids.has(String(row.parent_ref))?rows[parentIndex]:null;parentKind=p?.kind;}
        else {const p=await env.DB.prepare("SELECT kind FROM org_units WHERE id=? AND active=1").bind(parentId).first();parentKind=p?.kind;}
        if(!parentKind||!allowed[kind].includes(parentKind)) return json({error:"invalid_or_missing_parent",row:i+1},400);
      }
      const duplicate=await env.DB.prepare("SELECT id FROM org_units WHERE active=1 AND kind=? AND lower(name)=lower(?) LIMIT 1").bind(kind,name).first();
      if(duplicate) return json({error:"duplicate_active_org_unit",row:i+1},409);
      const id=crypto.randomUUID();ids.set(ref,id);
      statements.push(env.DB.prepare("INSERT INTO org_units(id,parent_id,kind,name) VALUES(?,?,?,?)").bind(id,parentId,kind,name));
      statements.push(env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"org_unit_imported","org_unit",id,JSON.stringify({kind,name,source:"admin_excel_import"})));
    }
    await env.DB.batch(statements);
    return json({imported:rows.length,ids:Object.fromEntries(ids)});
  }
  const orgUnitRoute=path.match(/^\/api\/admin\/org-units\/([0-9a-f-]+)$/i);
  if(orgUnitRoute&&method==="PUT") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    if(!data||String(data.name||"").trim().length<2||String(data.name||"").trim().length>120) return json({error:"invalid_org_unit"},400);
    const current=await env.DB.prepare("SELECT id,parent_id,kind,active FROM org_units WHERE id=?").bind(orgUnitRoute[1]).first();
    if(!current||!current.active) return json({error:"org_unit_not_found"},404);
    const parentId=data.parent_id||null;
    if(current.kind==="sector"&&parentId) return json({error:"sector_cannot_have_parent"},400);
    if(current.kind!=="sector"&&!parentId) return json({error:"parent_required_for_this_unit_type"},400);
    if(parentId===current.id) return json({error:"org_unit_cannot_parent_itself"},400);
    if(parentId){
      const parent=await env.DB.prepare("SELECT id,kind FROM org_units WHERE id=? AND active=1").bind(parentId).first();
      if(!parent) return json({error:"parent_unit_not_found"},404);
      const allowed={division:["sector"],center:["sector","division"],unit:["division","center"]};
      if(!allowed[current.kind]?.includes(parent.kind)) return json({error:"invalid_parent_unit_type"},400);
      const descendant=await env.DB.prepare("WITH RECURSIVE tree(id) AS (SELECT id FROM org_units WHERE parent_id=? UNION ALL SELECT o.id FROM org_units o JOIN tree t ON o.parent_id=t.id) SELECT 1 AS found FROM tree WHERE id=? LIMIT 1").bind(current.id,parentId).first();
      if(descendant) return json({error:"org_unit_cycle_not_allowed"},409);
    }
    await env.DB.batch([
      env.DB.prepare("UPDATE org_units SET name=?,parent_id=? WHERE id=?").bind(String(data.name).trim(),parentId,current.id),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"org_unit_updated","org_unit",current.id,JSON.stringify({name:String(data.name).trim(),parent_id:parentId}))
    ]);
    return json({updated:true});
  }
  const deactivateOrg=path.match(/^\/api\/admin\/org-units\/([0-9a-f-]+)\/deactivate$/i);
  if(deactivateOrg&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const id=deactivateOrg[1];
    const unit=await env.DB.prepare("SELECT id,kind,active FROM org_units WHERE id=?").bind(id).first();
    if(!unit||!unit.active) return json({error:"org_unit_not_found"},404);
    const child=await env.DB.prepare("SELECT id FROM org_units WHERE parent_id=? AND active=1 LIMIT 1").bind(id).first();
    if(child) return json({error:"active_child_units_exist"},409);
    const assigned=await env.DB.prepare("SELECT id FROM employees WHERE org_unit_id=? AND active=1 LIMIT 1").bind(id).first();
    if(assigned) return json({error:"active_employees_assigned"},409);
    await env.DB.batch([
      env.DB.prepare("UPDATE org_units SET active=0 WHERE id=? AND active=1").bind(id),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"org_unit_deactivated","org_unit",id,"{}")
    ]);
    return json({deactivated:true});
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

  const designDeactivate=path.match(/^\/api\/admin\/designs\/([0-9a-f-]+)\/deactivate$/i);
  if(designDeactivate&&method==="POST") {
    if(!requireRole(user,["system_admin"])) return json({error:"forbidden"},403);
    const target=await env.DB.prepare("SELECT id,active FROM badge_designs WHERE id=? AND active=1").bind(designDeactivate[1]).first();
    if(!target) return json({error:"active_design_not_found"},404);
    await env.DB.batch([
      env.DB.prepare("UPDATE badge_designs SET active=0 WHERE id=? AND active=1").bind(target.id),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"badge_design_deactivated","badge_design",target.id,"{}")
    ]);
    return json({deactivated:true});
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
