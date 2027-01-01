const COOKIE = "bhid_session";
const SESSION_TTL = 8 * 60 * 60;
const VERIFY_TTL = 10 * 60;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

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
// Cloudflare Workers WebCrypto enforces a 100,000-iteration PBKDF2 ceiling.
async function passwordHash(password,salt) {
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:100000,hash:"SHA-256"},key,256);
  return b64url(bits);
}
function checkOrigin(req) {
  const origin=req.headers.get("Origin");
  return !!origin && origin===new URL(req.url).origin;
}
function concatImageParts(parts) {
  const size=parts.reduce((total,part)=>total+part.length,0);
  const output=new Uint8Array(size);
  let offset=0;
  for(const part of parts){output.set(part,offset);offset+=part.length;}
  return output;
}
function readImageU32BE(bytes,offset) {
  return ((bytes[offset]<<24)|(bytes[offset+1]<<16)|(bytes[offset+2]<<8)|bytes[offset+3])>>>0;
}
function readImageU32LE(bytes,offset) {
  return (bytes[offset]|(bytes[offset+1]<<8)|(bytes[offset+2]<<16)|(bytes[offset+3]<<24))>>>0;
}
function writeImageU32LE(bytes,offset,value) {
  bytes[offset]=value&255;bytes[offset+1]=(value>>>8)&255;bytes[offset+2]=(value>>>16)&255;bytes[offset+3]=(value>>>24)&255;
}
function stripJpegMetadata(bytes) {
  if(bytes.length<4||bytes[0]!==0xff||bytes[1]!==0xd8||bytes[bytes.length-2]!==0xff||bytes[bytes.length-1]!==0xd9) return null;
  const parts=[bytes.slice(0,2)];
  let offset=2,foundScan=false;
  while(offset<bytes.length){
    const markerStart=offset;
    if(bytes[offset]!==0xff)return null;
    while(offset<bytes.length&&bytes[offset]===0xff)offset++;
    if(offset>=bytes.length)return null;
    const marker=bytes[offset++];
    if(marker===0xda){
      if(offset+2>bytes.length)return null;
      const scanLength=(bytes[offset]<<8)|bytes[offset+1];
      if(scanLength<2||offset+scanLength>bytes.length)return null;
      parts.push(bytes.slice(markerStart));foundScan=true;break;
    }
    if(marker===0xd9){parts.push(bytes.slice(markerStart));break;}
    if(marker===0x01||(marker>=0xd0&&marker<=0xd7)){parts.push(bytes.slice(markerStart,offset));continue;}
    if(offset+2>bytes.length)return null;
    const segmentLength=(bytes[offset]<<8)|bytes[offset+1];
    if(segmentLength<2||offset+segmentLength>bytes.length)return null;
    const segmentEnd=offset+segmentLength;
    const privateMetadata=marker===0xe1||marker===0xed||marker===0xfe;
    if(!privateMetadata)parts.push(bytes.slice(markerStart,segmentEnd));
    offset=segmentEnd;
  }
  return foundScan?concatImageParts(parts):null;
}
function stripPngMetadata(bytes) {
  const signature=[0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a];
  if(bytes.length<20||!signature.every((value,index)=>bytes[index]===value))return null;
  const parts=[bytes.slice(0,8)],removed=new Set(["eXIf","tEXt","zTXt","iTXt","tIME"]);
  let offset=8,foundEnd=false;
  while(offset+12<=bytes.length){
    const length=readImageU32BE(bytes,offset);
    const end=offset+12+length;
    if(end>bytes.length)return null;
    const type=String.fromCharCode(...bytes.slice(offset+4,offset+8));
    if(!removed.has(type))parts.push(bytes.slice(offset,end));
    offset=end;
    if(type==="IEND"){foundEnd=true;break;}
  }
  return foundEnd?concatImageParts(parts):null;
}
function stripWebpMetadata(bytes) {
  if(bytes.length<20||String.fromCharCode(...bytes.slice(0,4))!=="RIFF"||String.fromCharCode(...bytes.slice(8,12))!=="WEBP")return null;
  const parts=[bytes.slice(0,12)],removed=new Set(["EXIF","XMP ","IPTC"]);
  let offset=12;
  while(offset+8<=bytes.length){
    const type=String.fromCharCode(...bytes.slice(offset,offset+4));
    const size=readImageU32LE(bytes,offset+4);
    const end=offset+8+size+(size%2);
    if(end>bytes.length)return null;
    if(!removed.has(type))parts.push(bytes.slice(offset,end));
    offset=end;
  }
  if(offset!==bytes.length)return null;
  const output=concatImageParts(parts);
  if(output.length<20)return null;
  writeImageU32LE(output,4,output.length-8);
  return output;
}
function stripImageMetadata(type,bytes) {
  if(type==="image/jpeg")return stripJpegMetadata(bytes);
  if(type==="image/png")return stripPngMetadata(bytes);
  if(type==="image/webp")return stripWebpMetadata(bytes);
  return null;
}
async function sanitizeImageFile(file,allowed,maxBytes) {
  if(!(file instanceof File)||file.size<1||file.size>maxBytes||!allowed.includes(file.type))return null;
  const original=new Uint8Array(await file.arrayBuffer());
  const clean=stripImageMetadata(file.type,original);
  if(!clean||clean.length<1||clean.length>maxBytes)return null;
  return new File([clean],file.name||"upload", {type:file.type,lastModified:file.lastModified});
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

async function readBoundedBody(req,maxBytes) {
  const declared=Number(req.headers.get("Content-Length")||0);
  if(declared>maxBytes||!req.body) return null;
  const reader=req.body.getReader(),chunks=[];
  let total=0;
  try {
    while(true) {
      const part=await reader.read();
      if(part.done) break;
      total+=part.value.byteLength;
      if(total>maxBytes) { await reader.cancel(); return null; }
      chunks.push(part.value);
    }
  } catch { return null; }
  const bytes=new Uint8Array(total);
  let offset=0;
  for(const chunk of chunks) { bytes.set(chunk,offset); offset+=chunk.byteLength; }
  return bytes;
}
async function bodyJson(req,maxBytes=64*1024) {
  const bytes=await readBoundedBody(req,maxBytes);
  if(!bytes) return null;
  try { return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)); }
  catch { return null; }
}
async function boundedFormData(req,maxBytes) {
  const bytes=await readBoundedBody(req,maxBytes);
  if(!bytes) return null;
  try {
    const copy=new Request(req.url,{method:req.method,headers:req.headers,body:bytes});
    return await copy.formData();
  } catch { return null; }
}
const MFA_BASE32_ALPHABET="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Encode(bytes) {
  let bits=0,value=0,out="";
  for(const byte of bytes) {
    value=(value<<8)|byte;bits+=8;
    while(bits>=5){out+=MFA_BASE32_ALPHABET[(value>>>(bits-5))&31];bits-=5;}
  }
  if(bits>0) out+=MFA_BASE32_ALPHABET[(value<<(5-bits))&31];
  return out;
}
function base32Decode(text) {
  const clean=String(text||"").toUpperCase().replace(/[^A-Z2-7]/g,"");
  let bits=0,value=0;const out=[];
  for(const char of clean) {
    const index=MFA_BASE32_ALPHABET.indexOf(char);if(index<0)throw new Error("invalid_mfa_secret");
    value=(value<<5)|index;bits+=5;
    if(bits>=8){out.push((value>>>(bits-8))&255);bits-=8;}
  }
  return new Uint8Array(out);
}
async function adminMfaEncryptionKey(env) {
  const secret=String(env.ADMIN_MFA_ENCRYPTION_KEY||"");
  if(secret.length<32) throw new Error("admin_mfa_encryption_not_configured");
  const raw=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
async function encryptAdminMfaSecret(env,secret) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},await adminMfaEncryptionKey(env),new TextEncoder().encode(secret));
  return {iv:b64url(iv),ciphertext:b64url(cipher)};
}
async function decryptAdminMfaSecret(env,iv,ciphertext) {
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64url(iv)},await adminMfaEncryptionKey(env),unb64url(ciphertext));
  return new TextDecoder().decode(plain);
}
async function totpCode(secret,now=Date.now()) {
  const counter=BigInt(Math.floor(now/30000)),message=new Uint8Array(8);
  for(let i=7,n=counter;i>=0;i--,n>>=8n) message[i]=Number(n&255n);
  const key=await crypto.subtle.importKey("raw",base32Decode(secret),{name:"HMAC",hash:"SHA-1"},false,["sign"]);
  const hmac=new Uint8Array(await crypto.subtle.sign("HMAC",key,message));
  const offset=hmac[hmac.length-1]&15;
  const binary=((hmac[offset]&127)<<24)|((hmac[offset+1]&255)<<16)|((hmac[offset+2]&255)<<8)|(hmac[offset+3]&255);
  return String(binary%1000000).padStart(6,"0");
}
async function verifyTotp(secret,code,now=Date.now()) {
  if(!/^\d{6}$/.test(String(code||""))) return false;
  for(const offset of [-1,0,1]) {
    const candidate=await totpCode(secret,now+offset*30000);
    if(safeEqual(candidate,String(code))) return true;
  }
  return false;
}
async function session(req,env) {
  const raw=cookieValue(req,COOKIE); if(!raw) return null;
  const hash=await digest(raw);
  const row=await env.DB.prepare("SELECT u.id,u.username,u.display_name,u.role,u.active,u.mfa_enabled,r.code AS assigned_role_code,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN user_role_assignments a ON a.user_id=u.id LEFT JOIN roles r ON r.id=a.role_id WHERE s.token_hash=?").bind(hash).first();
  if(!row||!row.active||row.expires_at<Math.floor(Date.now()/1000)) return null;
  return row;
}
const PERMISSION_CATALOG={
 "employees.read":"عرض سجل الموظفين",
 "employees.write":"إضافة وتعديل وإيقاف الموظفين",
 "requests.read":"عرض طلبات الباج",
 "requests.review":"اعتماد ورفض طلبات الباج",
 "requests.print":"طباعة الباجات وتأكيد الطباعة",
 "badges.condition":"تحديث حالة الباج (تالف/مفقود/مستبدل)",
 "badges.revoke":"إلغاء صلاحية باج صادر مع حفظ سجل التدقيق",
 "org.read":"عرض الهيكل التنظيمي",
 "org.write":"إدارة القطاعات والشعب والمراكز والوحدات",
 "designs.read":"عرض التصاميم ومعاينتها",
 "designs.write":"رفع واعتماد وتفعيل التصاميم",
 "branding.write":"إدارة شعار الدائرة",
 "audit.read":"عرض سجل التدقيق",
 "stats.read":"عرض الإحصائيات",
 "users.read":"عرض حسابات المستخدمين",
 "users.manage":"إنشاء الحسابات وتعديلها وإيقافها ومنح الصلاحيات"
};
function requireRole(user,roles) { return !!user && roles.includes(user.role); }
async function hasPermission(env,user,key){
 if(!user||!user.active)return false;
 if(user.role==="system_admin")return true;
 if(key==="users.manage")return false;
 if(!Object.prototype.hasOwnProperty.call(PERMISSION_CATALOG,key))return false;
 // Legacy HR grants remain limited; explicitly assigned dynamic roles may add only catalogued grants.
 // Dynamic role grants are authoritative additions; legacy per-user grants remain
 // supported for compatibility. Organizational scope is enforced separately.
 const roleGrant=await env.DB.prepare("SELECT 1 AS allowed FROM user_role_assignments a JOIN roles r ON r.id=a.role_id AND r.active=1 JOIN role_permissions p ON p.role_id=r.id WHERE a.user_id=? AND p.permission_key=? LIMIT 1").bind(user.id,key).first();
 if(roleGrant)return true;
 if(user.role==="hr_manager"&&!["employees.read","employees.write","org.read"].includes(key))return false;
 const legacyGrant=await env.DB.prepare("SELECT 1 AS allowed FROM user_permissions WHERE user_id=? AND permission_key=?").bind(user.id,key).first();
 return !!legacyGrant;
}
async function requirePermission(env,user,key){
 return await hasPermission(env,user,key);
}

// A delegated permission is usable only inside an explicitly assigned
// organizational subtree. A null resource unit is never visible to HR users.
async function hasScopedPermission(env,user,key,orgUnitId){
 if(!await hasPermission(env,user,key))return false;
 if(user.role==="system_admin")return true;
 if(typeof orgUnitId!=="string"||!orgUnitId)return false;
 const row=await env.DB.prepare(`WITH RECURSIVE ancestors(id,parent_id) AS (
   SELECT id,parent_id FROM org_units WHERE id=?
   UNION ALL
   SELECT parent.id,parent.parent_id FROM org_units parent JOIN ancestors child ON child.parent_id=parent.id
 )
 SELECT 1 AS allowed
 FROM user_permission_scopes scope

 WHERE scope.user_id=? AND scope.permission_key=? AND scope.org_unit_id IN (SELECT id FROM ancestors)
 LIMIT 1`).bind(orgUnitId,user.id,key).first();
 return !!row;
}
async function hasOrgScope(env,user,orgUnitId){
 if(user?.role==="system_admin")return true;
 if(typeof orgUnitId!=="string"||!orgUnitId)return false;
 const row=await env.DB.prepare(`WITH RECURSIVE ancestors(id,parent_id) AS (
   SELECT id,parent_id FROM org_units WHERE id=?
   UNION ALL
   SELECT parent.id,parent.parent_id FROM org_units parent JOIN ancestors child ON child.parent_id=parent.id
 )
 SELECT 1 AS allowed FROM user_permission_scopes scope
 WHERE scope.user_id=? AND scope.org_unit_id IN (SELECT id FROM ancestors) LIMIT 1`).bind(orgUnitId,user.id).first();
 return !!row;
}
function normalizePhone(value) { return String(value||"").replace(/[\s().-]/g,"").replace(/^00964/,"+964").replace(/^0(7\d{9})$/,"+964$1"); }
function validPhone(value) { return /^\+9647[0-9]{9}$/.test(value); }
function baghdadYear(now=new Date()) {
  return Number(new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Baghdad",year:"numeric"}).format(now));
}
function baghdadToday(now=new Date()) {
  const parts=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Baghdad",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  return parts.find(part=>part.type==="year").value+"-"+parts.find(part=>part.type==="month").value+"-"+parts.find(part=>part.type==="day").value;
}
function badgeValidUntil(now=new Date()) {
  return String(baghdadYear(now)+1)+"-12-31";
}

function unb64url(value) {
  const normalized=String(value||"").replace(/-/g,"+").replace(/_/g,"/");
  const padded=normalized+"=".repeat((4-normalized.length%4)%4);
  const raw=atob(padded), out=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++) out[i]=raw.charCodeAt(i);
  return out;
}
function pushEncryptionVersion(env) {
  const version=String(env.PUSH_TOKEN_ENCRYPTION_ACTIVE_VERSION||"legacy");
  return version==="legacy"||/^v[1-9][0-9]*$/.test(version)?version:"legacy";
}
function pushEncryptionSecret(env,version) {
  return String(version==="legacy"?env.PUSH_TOKEN_ENCRYPTION_KEY:env["PUSH_TOKEN_ENCRYPTION_KEY_"+version.toUpperCase()]||"");
}
function pushEncryptionConfigured(env) {
  const active=pushEncryptionVersion(env);
  return pushEncryptionSecret(env,active).length>=32;
}
async function pushEncryptionKey(env,version="legacy") {
  const secret=pushEncryptionSecret(env,version);
  if(secret.length<32) throw new Error("push_token_encryption_key_unavailable:"+version);
  const raw=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
async function encryptPushIdentifier(env,token,version=pushEncryptionVersion(env)) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},await pushEncryptionKey(env,version),new TextEncoder().encode(token));
  return {iv:b64url(iv),ciphertext:b64url(cipher),keyVersion:version};
}
async function decryptPushIdentifier(env,iv,ciphertext,version="legacy") {
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64url(iv)},await pushEncryptionKey(env,version||"legacy"),unb64url(ciphertext));
  return new TextDecoder().decode(plain);
}
let fcmAccessTokenCache=null;
function fcmServiceAccountReady(env) {
  try {
    const account=JSON.parse(String(env.FCM_SERVICE_ACCOUNT_JSON||""));
    return !!account.client_email&&!!account.private_key&&account.private_key.includes("BEGIN PRIVATE KEY")&&!!account.project_id&&account.project_id===env.FIREBASE_PROJECT_ID;
  } catch { return false; }
}
async function getFcmAccessToken(env) {
  if(fcmAccessTokenCache&&fcmAccessTokenCache.expiresAt>Date.now()+60000) return fcmAccessTokenCache.token;
  if(!env.FCM_SERVICE_ACCOUNT_JSON) throw new Error("fcm_sender_not_configured");
  const account=JSON.parse(env.FCM_SERVICE_ACCOUNT_JSON);
  if(!account.client_email||!account.private_key||!account.project_id||account.project_id!==env.FIREBASE_PROJECT_ID) throw new Error("invalid_fcm_service_account");
  const now=Math.floor(Date.now()/1000);
  const encode=value=>b64url(new TextEncoder().encode(JSON.stringify(value)));
  const unsigned=encode({alg:"RS256",typ:"JWT"})+"."+encode({
    iss:account.client_email,
    scope:"https://www.googleapis.com/auth/firebase.messaging",
    aud:account.token_uri||"https://oauth2.googleapis.com/token",
    iat:now,
    exp:now+3600
  });
  const pem=account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
  const der=Uint8Array.from(atob(pem),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey("pkcs8",der,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
  const signature=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(unsigned));
  const assertion=unsigned+"."+b64url(signature);
  const response=await fetch(account.token_uri||"https://oauth2.googleapis.com/token",{
    method:"POST",
    headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion})
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.access_token) throw new Error("fcm_oauth_"+(data.error||response.status));
  fcmAccessTokenCache={token:data.access_token,expiresAt:Date.now()+Number(data.expires_in||3600)*1000};
  return data.access_token;
}
async function logPush(env,employeeId,eventType,status,errorCode=null) {
  try {
    await env.DB.prepare("INSERT INTO badge_push_logs(id,employee_id,event_type,status,error_code) VALUES(?,?,?,?,?)")
      .bind(crypto.randomUUID(),employeeId,eventType,status,errorCode?String(errorCode).slice(0,100):null).run();
  } catch {}
}
async function sendBadgePush(env,employeeId,eventType,title,body) {
  try {
    const rows=await env.DB.prepare("SELECT id,token_iv,token_ciphertext,token_key_version FROM badge_push_subscriptions WHERE employee_id=? AND active=1")
      .bind(employeeId).all();
    if(!rows.results?.length) return {sent:0};
    if(!env.FCM_SERVICE_ACCOUNT_JSON||!env.FIREBASE_PROJECT_ID||!pushEncryptionConfigured(env)) {
      await logPush(env,employeeId,eventType,"skipped","sender_not_configured");
      return {sent:0,skipped:true};
    }
    const accessToken=await getFcmAccessToken(env);
    let sent=0;
    for(const row of rows.results) {
      try {
        const token=await decryptPushIdentifier(env,row.token_iv,row.token_ciphertext,row.token_key_version||"legacy");
        const response=await fetch("https://fcm.googleapis.com/v1/projects/"+encodeURIComponent(env.FIREBASE_PROJECT_ID)+"/messages:send",{
          method:"POST",
          headers:{"Authorization":"Bearer "+accessToken,"Content-Type":"application/json"},
          body:JSON.stringify({message:{
            token,
            data:{title,body,url:"/"}
          }})
        });
        const result=await response.json().catch(()=>({}));
        if(response.ok) {
          sent++;
          await env.DB.prepare("UPDATE badge_push_subscriptions SET last_success_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(row.id).run();
          await logPush(env,employeeId,eventType,"sent");
        } else {
          const code=result.error?.details?.[0]?.errorCode||result.error?.status||String(response.status);
          if(response.status===404||code==="UNREGISTERED") {
            await env.DB.prepare("UPDATE badge_push_subscriptions SET active=0,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(row.id).run();
          }
          await logPush(env,employeeId,eventType,"failed",code);
        }
      } catch(error) {
        await logPush(env,employeeId,eventType,"failed",error?.message||"send_error");
      }
    }
    return {sent};
  } catch(error) {
    await logPush(env,employeeId,eventType,"failed",error?.message||"push_error");
    return {sent:0,failed:true};
  }
}

async function ensureDb(env) {
  if(!env.DB) throw new Error("Cloudflare D1 binding DB is required.");
}
const REQUIRED_DATABASE_TABLES=["users","sessions","org_units","employees","badge_designs","badge_requests","settings","audit_logs","verification_tokens","login_attempts","badge_push_subscriptions","badge_push_logs","import_batches","import_batch_rows","employee_unit_history","auth_mfa_challenges","user_mfa_recovery_codes","employee_notifications","employee_identity_change_requests","employee_registry_reviews","user_permissions","user_permission_scopes","roles","role_permissions","user_role_assignments"];
const REQUIRED_DATABASE_COLUMNS={
  users:["mfa_secret_ciphertext","mfa_secret_iv","mfa_enabled"],
  employees:["phone_number","source_type","source_import_id","source_row_number"],
  org_units:["source_type","source_import_id","source_row_number"],
  badge_requests:["badge_number","valid_until","badge_condition","condition_note","condition_updated_at","replacement_of_request_id","replacement_reason","revoked_at","revoked_by","revocation_reason","renewal_of_request_id"],
  badge_push_subscriptions:["employee_id","token_hash","token_ciphertext","token_iv","token_key_version","active"],
  import_batches:["id","import_type","status","source_filename","total_rows","created_by"],
  import_batch_rows:["id","batch_id","row_number","payload_json","errors_json","warnings_json"],
  employee_unit_history:["id","employee_id","org_unit_id","valid_from","valid_to","reason","source_import_id","changed_by"],
  employee_notifications:["id","employee_id","event_type","title","body","related_request_id","dedupe_key","created_at","read_at"],
  employee_identity_change_requests:["id","employee_id","org_unit_id","requested_by","current_employee_number","current_national_id_hash","proposed_employee_number","proposed_national_id_hash","reason","verification_method","evidence_reference","status","reviewed_by","review_reason","reviewed_at","created_at","updated_at"],
  employee_registry_reviews:["id","employee_id","issue_code","severity","details_json","status","reviewed_by","reviewed_at","created_at"],
  user_permissions:["user_id","permission_key","granted_by"],
  user_permission_scopes:["id","user_id","permission_key","org_unit_id","granted_by","created_at"],
  roles:["id","code","name","description","system_managed","active"],
  role_permissions:["role_id","permission_key","granted_by"],
  user_role_assignments:["user_id","role_id","assigned_by","assigned_at"]
};
const REQUIRED_DATABASE_INDEXES=["idx_employees_number_lower","idx_badge_requests_number","idx_badge_replacement_once","idx_badge_push_token","idx_badge_one_pending_per_employee","idx_import_batches_status_created","idx_import_batches_creator","idx_import_batch_rows_batch","idx_import_rows_employee_number","idx_import_rows_national_hash","idx_import_rows_normalized_name","idx_import_rows_org_ref","idx_import_rows_org_sibling","idx_employee_unit_history_employee","idx_employee_unit_history_current","idx_org_units_parent_active","idx_employees_org_active","idx_auth_mfa_challenges_expires","idx_user_mfa_recovery_codes_user","idx_employee_notifications_employee_created","idx_employee_notifications_unread","idx_employee_identity_change_status_created","idx_employee_identity_change_employee_status","idx_user_role_assignments_role","idx_badge_requests_revoked_at","idx_badge_requests_renewal_of","idx_employee_registry_reviews_status","idx_user_permission_scopes_user_permission","idx_user_permission_scopes_org_unit"];
const REQUIRED_DATABASE_TRIGGERS=["trg_badge_request_no_existing_active_badge","trg_badge_approval_no_duplicate_active_badge","trg_import_batch_rows_preparing","trg_org_units_insert_parent","trg_org_units_update_parent","trg_employee_active_org_insert","trg_employee_active_org_update"];
async function databaseReadiness(env) {
  let database=false, schemaReady=false;
  try {
    await env.DB.prepare("SELECT 1 AS ok").first();
    database=true;
    const placeholders=REQUIRED_DATABASE_TABLES.map(() => "?").join(",");
    const tables=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ("+placeholders+")").bind(...REQUIRED_DATABASE_TABLES).all();
    const names=new Set((tables.results||[]).map(row=>row.name));
    if(!REQUIRED_DATABASE_TABLES.every(name=>names.has(name))) return {database,schemaReady:false};

    // Dynamic RBAC scopes must not retain the legacy composite foreign key to
    // user_permissions; role grants are stored in role_permissions instead.
    const scopeForeignKeys=await env.DB.prepare("PRAGMA foreign_key_list(user_permission_scopes)").all();
    if((scopeForeignKeys.results||[]).some(row=>row.table==="user_permissions")) return {database,schemaReady:false};

    for(const [table,requiredColumns] of Object.entries(REQUIRED_DATABASE_COLUMNS)) {
      const info=await env.DB.prepare("PRAGMA table_info("+table+")").all();
      const columns=new Set((info.results||[]).map(row=>row.name));
      if(!requiredColumns.every(name=>columns.has(name))) return {database,schemaReady:false};
    }
    const indexPlaceholders=REQUIRED_DATABASE_INDEXES.map(() => "?").join(",");
    const indexRows=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name IN ("+indexPlaceholders+")")
      .bind(...REQUIRED_DATABASE_INDEXES).all();
    const indexes=new Set((indexRows.results||[]).map(row=>row.name));
    const triggerPlaceholders=REQUIRED_DATABASE_TRIGGERS.map(() => "?").join(",");
    const triggerRows=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name IN ("+triggerPlaceholders+")")
      .bind(...REQUIRED_DATABASE_TRIGGERS).all();
    const triggers=new Set((triggerRows.results||[]).map(row=>row.name));
    schemaReady=REQUIRED_DATABASE_INDEXES.every(name=>indexes.has(name))&&REQUIRED_DATABASE_TRIGGERS.every(name=>triggers.has(name));
  } catch {}
  return {database,schemaReady};
}
function authRateLimitSecret(env) {
  const secret=env.BOOTSTRAP_SECRET;
  if(typeof secret!=="string"||secret.length<32) throw new Error("BOOTSTRAP_SECRET must be configured for authentication rate limiting.");
  return secret;
}
async function ipRateLimitKey(env,req,scope) {
  const ip=req.headers.get("CF-Connecting-IP")||"unknown";
  return hmac(scope+"|"+ip,authRateLimitSecret(env));
}
async function accountRateLimitKey(env,username) {
  return hmac("login-account|"+String(username||"").trim().toLowerCase(),authRateLimitSecret(env));
}
async function incrementRateLimit(env,key,limit=10) {
  const now=Math.floor(Date.now()/1000), window=600;
  // Keep only recent limiter state. Without bounded retention, arbitrary IP/account
  // keys from failed requests can grow this table indefinitely.
  await env.DB.prepare("DELETE FROM login_attempts WHERE window_started<?").bind(now-86400).run();
  const row=await env.DB.prepare(`INSERT INTO login_attempts(ip_hash,window_started,attempts) VALUES(?,?,1)
    ON CONFLICT(ip_hash) DO UPDATE SET
      window_started=CASE WHEN excluded.window_started-login_attempts.window_started>=? THEN excluded.window_started ELSE login_attempts.window_started END,
      attempts=CASE WHEN excluded.window_started-login_attempts.window_started>=? THEN 1 ELSE login_attempts.attempts+1 END
    RETURNING attempts`).bind(key,now,window,window).first();
  return !!row&&row.attempts<=limit;
}
async function rateLimit(env,req,scope="auth",limit=60) {
  return incrementRateLimit(env,await ipRateLimitKey(env,req,scope),limit);
}
async function rateLimitFailure(env,username) {
  return incrementRateLimit(env,await accountRateLimitKey(env,"failed|"+username),10);
}
async function rateLimitIdentityFailure(env,nationalId,name) {
  const key=await hmac("employee-verify-failed|"+nationalId+"|"+name,env.NATIONAL_ID_PEPPER);
  return incrementRateLimit(env,key,10);
}
async function route(req,env) {
  const url=new URL(req.url), path=url.pathname, method=req.method;
  if(path==="/api/health"&&method==="GET") {
    const {database,schemaReady}=await databaseReadiness(env);
    const privateStorage=!!env.BABYLON_HEALTH_FILES;
    const ready=database&&schemaReady&&privateStorage;
    return json({status:ready?"ok":"degraded",service:"babylon-health-id",database,database_schema_ready:schemaReady,private_storage:privateStorage,storage:"Cloudflare KV",mode:ready?"ready":"setup_required"},ready?200:503);
  }

  if(path==="/api/public/push-config"&&method==="GET") {
    const firebase={
      apiKey:env.FIREBASE_API_KEY||"",
      authDomain:env.FIREBASE_AUTH_DOMAIN||(env.FIREBASE_PROJECT_ID?env.FIREBASE_PROJECT_ID+".firebaseapp.com":""),
      projectId:env.FIREBASE_PROJECT_ID||"",
      messagingSenderId:env.FIREBASE_MESSAGING_SENDER_ID||"",
      appId:env.FIREBASE_APP_ID||"",
      measurementId:env.FIREBASE_MEASUREMENT_ID||""
    };
    const firebaseRequired=["apiKey","projectId","messagingSenderId","appId"];
    const firebaseReady=firebaseRequired.every(key=>!!firebase[key]);
    const pushReady=firebaseReady&&!!env.FIREBASE_VAPID_KEY;
    const serviceAccountReady=fcmServiceAccountReady(env),tokenEncryptionReady=pushEncryptionConfigured(env);
    const enabled=pushReady&&serviceAccountReady&&tokenEncryptionReady;
    return json({enabled,firebase:firebaseReady?firebase:null,vapidKey:pushReady?env.FIREBASE_VAPID_KEY:null,readiness:{firebase_config:firebaseReady,vapid_key:!!env.FIREBASE_VAPID_KEY,service_account:serviceAccountReady,token_encryption:tokenEncryptionReady}});
  }
  if(!path.startsWith("/api/")) return env.ASSETS.fetch(req);

  if(path==="/api/setup/status"&&method==="GET") {
    const {database,schemaReady}=await databaseReadiness(env);
    let count=null;
    if(database&&schemaReady) count=await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first();
    return json({
      bootstrap_available:!!count&&count.n===0,
      database_schema_ready:database&&schemaReady,
      bootstrap_configured:!!env.BOOTSTRAP_SECRET&&env.BOOTSTRAP_SECRET.length>=32,
      identity_verification_configured:!!env.NATIONAL_ID_PEPPER&&env.NATIONAL_ID_PEPPER.length>=32,
      private_storage_configured:!!env.BABYLON_HEALTH_FILES
    });
  }
  if(path==="/api/setup/bootstrap"&&method==="POST") {
    const readiness=await databaseReadiness(env);
    if(!readiness.database||!readiness.schemaReady) return json({error:"database_schema_not_ready"},503);
  }

  await ensureDb(env);
  if(method!=="GET"&&path!=="/api/setup/bootstrap"&&!checkOrigin(req)) return json({error:"origin_not_allowed"},403);

  if(path==="/api/setup/bootstrap"&&method==="POST") {
    if(!env.BOOTSTRAP_SECRET||env.BOOTSTRAP_SECRET.length<32) return json({error:"server_not_configured",detail:"BOOTSTRAP_SECRET is missing or shorter than 32 characters in this Worker environment."},503);
    if(!await rateLimit(env,req,"bootstrap",5)) return json({error:"too_many_attempts"},429);
    const supplied=req.headers.get("X-Bootstrap-Secret")||"";
    if(!safeEqual(supplied,env.BOOTSTRAP_SECRET)) return json({error:"unauthorized"},401);
    const data=await bodyJson(req);
    if(!data||typeof data!=="object"||Array.isArray(data)) return json({error:"invalid_json"},400);
    const username=String(data.username||"").trim();
    const displayName=String(data.display_name||"").trim();
    const password=String(data.password||"");
    if(!/^[a-zA-Z0-9._-]{4,40}$/.test(username)||password.length<14||password.length>256||displayName.length<3||displayName.length>120) return json({error:"invalid_admin_fields"},400);
    const count=await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first();
    if(!count||count.n>0) return json({error:"bootstrap_already_used"},409);
    const id=crypto.randomUUID(), salt=randomToken(), hash=await passwordHash(password,salt);
    try {
      // The account and its audit record are committed together.
      await env.DB.batch([
        env.DB.prepare("INSERT INTO users(id,username,display_name,password_hash,password_salt,role) VALUES(?,?,?,?,?,'system_admin')").bind(id,username,displayName,hash,salt),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),id,"bootstrap_admin_created","user",id,"{}")
      ]);
    } catch(error) {
      const requestId=crypto.randomUUID();
      console.error("bootstrap_transaction_failed",{
        request_id:requestId,
        error_name:error?.name||"Error",
        error_message:String(error?.message||"unknown").slice(0,240)
      });
      let after=null;
      try { after=await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first(); }
      catch(readError) {
        console.error("bootstrap_recovery_check_failed",{
          request_id:requestId,
          error_name:readError?.name||"Error",
          error_message:String(readError?.message||"unknown").slice(0,240)
        });
      }
      if(after&&after.n>0) return json({error:"bootstrap_already_used"},409);
      return json({error:"bootstrap_failed",request_id:requestId},503);
    }
    return json({created:true},201);
  }

  if(path==="/api/auth/login"&&method==="POST") {
    if(!await rateLimit(env,req,"login",60)) return json({error:"too_many_attempts"},429);
    const data=await bodyJson(req); if(!data) return json({error:"invalid_json"},400);
    const username=String(data.username||"").trim();
    const password=String(data.password||"");
    if(username.length<1||username.length>40||password.length>1024) return json({error:"invalid_credentials"},401);
    if(!await rateLimitFailure(env,username)) return json({error:"too_many_attempts"},429);
    let user,valid=false;
    try {
      user=await env.DB.prepare("SELECT * FROM users WHERE username=? AND active=1").bind(username).first();
      const candidateHash=await passwordHash(password,user?.password_salt||"invalid-account-salt");
      valid=!!user&&safeEqual(candidateHash,user.password_hash);
    } catch(e) { console.error("[auth] login_verification_failed",e?.name||"Error"); return json({error:"authentication_temporarily_unavailable"},503); }
    if(!user||!valid) return json({error:"invalid_credentials"},401);
    if(["system_admin","hr_manager"].includes(user.role)&&Number(user.mfa_enabled)===1) {
      const challengeToken=randomToken(),challengeHash=await digest(challengeToken),challengeExpires=Math.floor(Date.now()/1000)+300;
      await env.DB.prepare("INSERT INTO auth_mfa_challenges(token_hash,user_id,expires_at) VALUES(?,?,?)").bind(challengeHash,user.id,challengeExpires).run();
      return json({mfa_required:true,challenge_token:challengeToken});
    }
    const token=randomToken(), expires=Math.floor(Date.now()/1000)+SESSION_TTL;
    try {
      const failedAccountKey=await accountRateLimitKey(env,"failed|"+username);
      await env.DB.batch([
        env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").bind(await digest(token),user.id,expires),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"login","user",user.id,"{}"),
        env.DB.prepare("DELETE FROM login_attempts WHERE ip_hash=?").bind(failedAccountKey),
        env.DB.prepare("DELETE FROM sessions WHERE expires_at<?").bind(Math.floor(Date.now()/1000))
      ]);
    } catch(e) { console.error("[auth] session_transaction_failed",e?.name||"Error"); return json({error:"session_creation_failed"},503); }
    return json({user:{username:user.username,display_name:user.display_name,role:user.role}},200,{"Set-Cookie":COOKIE+"="+token+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+SESSION_TTL});
  }
  if(path==="/api/auth/mfa/verify"&&method==="POST") {
    if(!await rateLimit(env,req,"mfa_verify",30)) return json({error:"too_many_attempts"},429);
    const data=await bodyJson(req),challengeToken=String(data?.challenge_token||""),code=String(data?.code||"").trim();
    const recoveryCode=code.toUpperCase().replace(/-/g,"");
    if(challengeToken.length<32||(!/^\d{6}$/.test(code)&&! /^[A-Z2-7]{16}$/.test(recoveryCode))) return json({error:"invalid_mfa_challenge"},400);
    const challengeHash=await digest(challengeToken);
    const challenge=await env.DB.prepare("SELECT c.token_hash,c.user_id,c.expires_at,c.attempts,u.username,u.display_name,u.role,u.active,u.mfa_enabled,u.mfa_secret_ciphertext,u.mfa_secret_iv FROM auth_mfa_challenges c JOIN users u ON u.id=c.user_id WHERE c.token_hash=?").bind(challengeHash).first();
    if(!challenge||!challenge.active||!challenge.mfa_enabled||challenge.expires_at<Math.floor(Date.now()/1000)||challenge.attempts>=5) {
      await env.DB.prepare("DELETE FROM auth_mfa_challenges WHERE token_hash=?").bind(challengeHash).run();
      return json({error:"mfa_challenge_expired"},401);
    }
    let secret="";
    try{secret=await decryptAdminMfaSecret(env,challenge.mfa_secret_iv,challenge.mfa_secret_ciphertext);}
    catch{return json({error:"mfa_verification_unavailable"},503);}
    let mfaMethod="totp",codeValid=await verifyTotp(secret,code);
    if(!codeValid&&/^[A-Z2-7]{16}$/.test(recoveryCode)) {
      const recoveryHash=await digest(recoveryCode);
      const recovery=await env.DB.prepare("SELECT id FROM user_mfa_recovery_codes WHERE user_id=? AND code_hash=? AND used_at IS NULL").bind(challenge.user_id,recoveryHash).first();
      if(recovery) {
        const consumed=await env.DB.prepare("UPDATE user_mfa_recovery_codes SET used_at=CURRENT_TIMESTAMP WHERE id=? AND used_at IS NULL").bind(recovery.id).run();
        codeValid=Number(consumed?.meta?.changes||0)===1;if(codeValid)mfaMethod="recovery_code";
      }
    }
    if(!codeValid) {
      const attempts=Number(challenge.attempts||0)+1;
      await env.DB.prepare("UPDATE auth_mfa_challenges SET attempts=? WHERE token_hash=?").bind(attempts,challengeHash).run();
      if(attempts>=5) await env.DB.prepare("DELETE FROM auth_mfa_challenges WHERE token_hash=?").bind(challengeHash).run();
      return json({error:"invalid_mfa_code"},401);
    }
    const consumedChallenge=await env.DB.prepare("DELETE FROM auth_mfa_challenges WHERE token_hash=? AND expires_at>=? AND attempts<5").bind(challengeHash,Math.floor(Date.now()/1000)).run();
    if(Number(consumedChallenge?.meta?.changes||0)!==1) return json({error:"mfa_challenge_expired"},401);
    const token=randomToken(),expires=Math.floor(Date.now()/1000)+SESSION_TTL;
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").bind(await digest(token),challenge.user_id,expires),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),challenge.user_id,"login_mfa_verified","user",challenge.user_id,JSON.stringify({method:mfaMethod}))
    ]);
    return json({user:{username:challenge.username,display_name:challenge.display_name,role:challenge.role,mfa_enabled:true}},200,{"Set-Cookie":COOKIE+"="+token+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+SESSION_TTL});
  }

  if(path==="/api/auth/logout"&&method==="POST") {
    const token=cookieValue(req,COOKIE); if(token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(token)).run();
    return json({logged_out:true},200,{"Set-Cookie":COOKIE+"=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0"});
  }
  const user=await session(req,env);
  const mfaSetupAllowed=["/api/auth/me","/api/auth/logout","/api/admin/mfa/status","/api/admin/mfa/enroll","/api/admin/mfa/confirm"];
  if(user&&["system_admin","hr_manager"].includes(user.role)&&!Number(user.mfa_enabled)&&!mfaSetupAllowed.includes(path)) return json({error:"mfa_enrollment_required"},428);
  if(path==="/api/auth/me"&&method==="GET") return user?json({user:{username:user.username,display_name:user.display_name,role:user.role,assigned_role_code:user.assigned_role_code||null,mfa_enabled:!!Number(user.mfa_enabled)}}):json({user:null});
  if(path==="/api/auth/permissions"&&method==="GET") {
    if(!user) return json({error:"unauthorized"},401);
    if(user.role==="system_admin") return json({permissions:Object.keys(PERMISSION_CATALOG)});
    const rows=await env.DB.prepare("SELECT permission_key FROM user_permissions WHERE user_id=? UNION SELECT p.permission_key FROM user_role_assignments a JOIN roles r ON r.id=a.role_id AND r.active=1 JOIN role_permissions p ON p.role_id=r.id WHERE a.user_id=?").bind(user.id,user.id).all();
    return json({permissions:(rows.results||[]).map(row=>row.permission_key)});
  }

  // Public status lookup deliberately exposes no employee identity or personal data.
  if(path==="/api/public/badge-status"&&method==="GET") {
    if(!await rateLimit(env,req,"badge_status")) return json({error:"too_many_attempts"},429);
    const number=String(url.searchParams.get("number")||"").trim().toUpperCase();
    if(!/^BHID-[0-9]{4}-(?:[A-F0-9]{10}|[A-F0-9]{20})$/.test(number)) return json({valid:false,status:"invalid_number"},400);
    const badge=await env.DB.prepare("SELECT status,badge_condition,valid_until,revoked_at FROM badge_requests WHERE badge_number=?").bind(number).first();
    if(!badge) return json({valid:false,status:"not_found"});
    const dateParts=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Baghdad",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    const today=dateParts.find(part=>part.type==="year").value+"-"+dateParts.find(part=>part.type==="month").value+"-"+dateParts.find(part=>part.type==="day").value;
    const valid=!badge.revoked_at&&badge.status==="printed"&&badge.badge_condition==="active"&&badge.valid_until>=today;
    const status=badge.revoked_at?"revoked":valid?"active":badge.badge_condition==="lost"?"lost":badge.badge_condition==="damaged"?"damaged":badge.badge_condition==="replaced"?"replaced":badge.valid_until<today?"expired":badge.status!=="printed"?"not_issued":"inactive";
    return json({valid,status,valid_until:badge.valid_until});
  }

  if(path==="/api/public/identity-settings"&&method==="GET") {
    const row=await env.DB.prepare("SELECT value FROM settings WHERE key='national_id_capture_required'").first();
    return json({national_id_capture_required:row?.value!=="0"});
  }

  if(path==="/api/employee/verify"&&method==="POST") {
    if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32) return json({error:"server_not_configured"},503);
    if(!await rateLimit(env,req,"employee_verify",60)) return json({error:"too_many_attempts"},429);
    const data=await bodyJson(req); if(!data) return json({error:"invalid_json"},400);
    const name=normalizeName(data.full_name), national=normalizeNationalId(data.national_id);
    if(name.length<5||national.length<8||national.length>20) return json({error:"invalid_identity_fields"},400);
    if(!await rateLimitIdentityFailure(env,national,name)) return json({error:"too_many_attempts"},429);
    const idHash=await hmac(national,env.NATIONAL_ID_PEPPER);
    const employee=await env.DB.prepare("SELECT id,employee_number,full_name,job_title,org_unit_id FROM employees WHERE national_id_hash=? AND normalized_name=? AND active=1").bind(idHash,name).first();
    if(!employee) return json({error:"لم يتم العثور على اسمك أو رقمك الوطني"},404);
    // Verification also grants short-lived, employee-scoped access to the internal
    // notification inbox. Existing pending requests or active badges must not block
    // identity verification; request creation still prevents duplicate submissions.
    const [pendingRequest,activeBadge]=await Promise.all([
      env.DB.prepare("SELECT id,status,submitted_at FROM badge_requests WHERE employee_id=? AND status='pending' ORDER BY submitted_at DESC LIMIT 1").bind(employee.id).first(),
      env.DB.prepare("SELECT id,badge_number,status,valid_until FROM badge_requests WHERE employee_id=? AND status IN ('approved','printed') AND badge_condition='active' AND valid_until>=? ORDER BY reviewed_at DESC LIMIT 1").bind(employee.id,baghdadToday()).first()
    ]);
    const token=randomToken(), tokenHash=await digest(token), expires=Math.floor(Date.now()/1000)+VERIFY_TTL;
    const verifyFailureKey=await hmac("employee-verify-failed|"+national+"|"+name,env.NATIONAL_ID_PEPPER);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO verification_tokens(token_hash,employee_id,expires_at) VALUES(?,?,?)").bind(tokenHash,employee.id,expires),
      env.DB.prepare("DELETE FROM login_attempts WHERE ip_hash=?").bind(verifyFailureKey),
      env.DB.prepare("DELETE FROM verification_tokens WHERE expires_at<? OR used_at IS NOT NULL").bind(Math.floor(Date.now()/1000))
    ]);
    return json({verified:true,verification_token:token,employee:{employee_number:employee.employee_number,full_name:employee.full_name,job_title:employee.job_title},workflow:{pending_request:!!pendingRequest,active_badge:!!activeBadge,badge_number:activeBadge?.badge_number||null,badge_status:activeBadge?.status||null}});
  }


  if(path==="/api/employee/notifications"&&method==="GET") {
    if(!await rateLimit(env,req,"employee_notifications_read",90)) return json({error:"too_many_attempts"},429);
    const token=String(req.headers.get("X-Employee-Verification")||"");
    if(token.length<32) return json({error:"verification_required"},401);
    const tokenHash=await digest(token);
    const verified=await env.DB.prepare(
      "SELECT v.employee_id,v.expires_at,e.active FROM verification_tokens v JOIN employees e ON e.id=v.employee_id WHERE v.token_hash=?"
    ).bind(tokenHash).first();
    if(!verified||verified.expires_at<Math.floor(Date.now()/1000)) return json({error:"verification_expired"},401);
    if(!verified.active) return json({error:"employee_inactive"},403);
    const [items,unread]=await Promise.all([
      env.DB.prepare("SELECT id,event_type,title,body,related_request_id,created_at,read_at FROM employee_notifications WHERE employee_id=? ORDER BY created_at DESC LIMIT 50").bind(verified.employee_id).all(),
      env.DB.prepare("SELECT COUNT(*) AS count FROM employee_notifications WHERE employee_id=? AND read_at IS NULL").bind(verified.employee_id).first()
    ]);
    return json({notifications:items.results||[],unread_count:Number(unread?.count||0)});
  }

  if(path==="/api/employee/badge-status"&&method==="GET") {
    if(!await rateLimit(env,req,"employee_badge_status_read",90)) return json({error:"too_many_attempts"},429);
    const token=String(req.headers.get("X-Employee-Verification")||"");
    if(token.length<32) return json({error:"verification_required"},401);
    const tokenHash=await digest(token);
    const verified=await env.DB.prepare("SELECT v.employee_id,v.expires_at,e.active FROM verification_tokens v JOIN employees e ON e.id=v.employee_id WHERE v.token_hash=?").bind(tokenHash).first();
    if(!verified||verified.expires_at<Math.floor(Date.now()/1000)) return json({error:"verification_expired"},401);
    if(!verified.active) return json({error:"employee_inactive"},403);
    const request=await env.DB.prepare("SELECT id,badge_number,status,badge_condition,valid_until,revoked_at,revocation_reason,renewal_of_request_id,review_note,submitted_at,reviewed_at FROM badge_requests WHERE employee_id=? ORDER BY submitted_at DESC LIMIT 1").bind(verified.employee_id).first();
    return json({badge:request||null});
  }

  if(path==="/api/employee/notifications/read"&&method==="POST") {
    if(!await rateLimit(env,req,"employee_notifications_mark_read",120)) return json({error:"too_many_attempts"},429);
    const token=String(req.headers.get("X-Employee-Verification")||"");
    const data=await bodyJson(req),notificationId=String(data?.notification_id||"");
    if(token.length<32||!notificationId||notificationId.length>80) return json({error:"invalid_notification_read"},400);
    const tokenHash=await digest(token);
    const verified=await env.DB.prepare(
      "SELECT v.employee_id,v.expires_at,e.active FROM verification_tokens v JOIN employees e ON e.id=v.employee_id WHERE v.token_hash=?"
    ).bind(tokenHash).first();
    if(!verified||verified.expires_at<Math.floor(Date.now()/1000)) return json({error:"verification_expired"},401);
    if(!verified.active) return json({error:"employee_inactive"},403);
    const result=await env.DB.prepare("UPDATE employee_notifications SET read_at=COALESCE(read_at,CURRENT_TIMESTAMP) WHERE id=? AND employee_id=?").bind(notificationId,verified.employee_id).run();
    if(!result?.meta?.changes) return json({error:"notification_not_found"},404);
    return json({read:true});
  }

  if(path==="/api/employee/push/test"&&method==="POST") {
    if(!await rateLimit(env,req,"push_test")) return json({error:"too_many_attempts"},429);
    const data=await bodyJson(req);
    const verificationToken=String(data?.verification_token||"");
    if(verificationToken.length<32) return json({error:"verification_required"},400);
    const verificationHash=await digest(verificationToken);
    const verified=await env.DB.prepare("SELECT v.employee_id,v.expires_at,v.used_at,e.active FROM verification_tokens v JOIN employees e ON e.id=v.employee_id WHERE v.token_hash=?").bind(verificationHash).first();
    if(!verified||verified.used_at||verified.expires_at<Math.floor(Date.now()/1000)) return json({error:"verification_expired"},401);
    if(!verified.active) return json({error:"employee_inactive"},403);
    const devices=await env.DB.prepare("SELECT COUNT(*) AS n FROM badge_push_subscriptions WHERE employee_id=? AND active=1").bind(verified.employee_id).first();
    if(!devices?.n) return json({error:"no_active_push_device"},409);
    const result=await sendBadgePush(env,verified.employee_id,"push.test","اختبار إشعارات الباج","إذا وصل هذا التنبيه، فإن اتصال Firebase Cloud Messaging يعمل لهذا الجهاز.");
    if(!result.sent) return json({error:result.skipped?"firebase_sender_not_configured":"push_delivery_failed"},503);
    return json({sent:result.sent,test:true});
  }

  if(path==="/api/employee/push/register"&&method==="POST") {
    if(!await rateLimit(env,req,"push_register")) return json({error:"too_many_attempts"},429);
    const data=await bodyJson(req);
    const verificationToken=String(data?.verification_token||"");
    const token=String(data?.token||"").trim();
    if(verificationToken.length<32||token.length<40||token.length>4096) return json({error:"invalid_push_registration"},400);
    if(!pushEncryptionConfigured(env)) return json({error:"push_storage_not_configured"},503);
    const verificationHash=await digest(verificationToken);
    const verified=await env.DB.prepare("SELECT v.employee_id,v.expires_at,v.used_at,e.active FROM verification_tokens v JOIN employees e ON e.id=v.employee_id WHERE v.token_hash=?").bind(verificationHash).first();
    if(!verified||verified.used_at||verified.expires_at<Math.floor(Date.now()/1000)) return json({error:"verification_expired"},401);
    if(!verified.active) return json({error:"employee_inactive"},403);
    const tokenHash=await digest(token);
    const encrypted=await encryptPushIdentifier(env,token);
    const id=crypto.randomUUID();
    const now=Math.floor(Date.now()/1000);
    // Enforce the five-device limit in the same atomic D1 statement as the insert.
    // A separate COUNT followed by INSERT races when several devices register concurrently.
    const inserted=await env.DB.prepare(
      "INSERT INTO badge_push_subscriptions(id,employee_id,token_hash,token_ciphertext,token_iv,token_key_version,active) " +
      "SELECT ?,e.id,?,?,?,?,1 FROM verification_tokens v JOIN employees e ON e.id=v.employee_id " +
      "WHERE v.token_hash=? AND v.used_at IS NULL AND v.expires_at>=? AND e.active=1 " +
      "AND (EXISTS (SELECT 1 FROM badge_push_subscriptions existing WHERE existing.token_hash=?) " +
      "OR (SELECT COUNT(*) FROM badge_push_subscriptions active WHERE active.employee_id=e.id AND active.active=1)<5) " +
      "ON CONFLICT(token_hash) DO UPDATE SET employee_id=excluded.employee_id,token_ciphertext=excluded.token_ciphertext,token_iv=excluded.token_iv,token_key_version=excluded.token_key_version,active=1,updated_at=CURRENT_TIMESTAMP"
    ).bind(id,tokenHash,encrypted.ciphertext,encrypted.iv,encrypted.keyVersion,verificationHash,now,tokenHash).run();
    if(!inserted?.meta?.changes) {
      const latest=await env.DB.prepare(
        "SELECT v.expires_at,v.used_at,e.active FROM verification_tokens v JOIN employees e ON e.id=v.employee_id WHERE v.token_hash=?"
      ).bind(verificationHash).first();
      if(!latest||latest.used_at||latest.expires_at<now) return json({error:"verification_expired"},401);
      if(!latest.active) return json({error:"employee_inactive"},403);
      return json({error:"device_limit_reached"},429);
    }
    return json({registered:true,channel:"fcm_registration_token"},201);
  }

  if(path==="/api/employee/push/unregister"&&method==="POST") {
    if(!await rateLimit(env,req,"push_unregister")) return json({error:"too_many_attempts"},429);
    const data=await bodyJson(req);
    const token=String(data?.token||"").trim();
    const verificationToken=String(data?.verification_token||"");
    if(token.length<40||token.length>4096||verificationToken.length<32) return json({error:"invalid_push_identifier"},400);
    const verificationHash=await digest(verificationToken);
    const verified=await env.DB.prepare("SELECT v.employee_id,v.expires_at,v.used_at,e.active FROM verification_tokens v JOIN employees e ON e.id=v.employee_id WHERE v.token_hash=?").bind(verificationHash).first();
    if(!verified||verified.used_at||verified.expires_at<Math.floor(Date.now()/1000)) return json({error:"verification_expired"},401);
    if(!verified.active) return json({error:"employee_inactive"},403);
    const tokenHash=await digest(token);
    await env.DB.prepare("UPDATE badge_push_subscriptions SET active=0,updated_at=CURRENT_TIMESTAMP WHERE token_hash=? AND employee_id=?")
      .bind(tokenHash,verified.employee_id).run();
    return json({unregistered:true});
  }

  if(path==="/api/employee/request"&&method==="POST") {
    const requestLength=Number(req.headers.get("Content-Length")||0);
    if(requestLength>6*1024*1024) return json({error:"request_too_large"},413);
    if(!env.BABYLON_HEALTH_FILES) return json({error:"private_storage_not_configured"},503);
    const form=await boundedFormData(req,6*1024*1024);
    if(!form) return json({error:"request_too_large_or_invalid_multipart"},413);
    const token=String(form.get("verification_token")||""), photo=form.get("portrait"), phone=normalizePhone(form.get("phone_number"));
    if(!token||!(photo instanceof File)||!validPhone(phone)) return json({error:"verification_portrait_and_valid_phone_required"},400);
    const sanitizedPhoto=await sanitizeImageFile(photo,["image/jpeg","image/png","image/webp"],MAX_PHOTO_BYTES);
    if(!sanitizedPhoto) return json({error:"portrait_must_be_valid_jpeg_png_webp_under_5mb"},400);
    const activeDesign=await env.DB.prepare("SELECT id FROM badge_designs WHERE active=1 AND approved=1 LIMIT 1").first();
    if(!activeDesign) return json({error:"approved_design_required"},409);
    const officialLogoSetting=await env.DB.prepare("SELECT value FROM settings WHERE key='official_logo_key'").first();
    if(!officialLogoSetting?.value) return json({error:"official_logo_required"},409);
    const officialLogoObject=await env.BABYLON_HEALTH_FILES.get(officialLogoSetting.value);
    if(!officialLogoObject) return json({error:"official_logo_file_missing"},409);
    const tokenHash=await digest(token), v=await env.DB.prepare("SELECT employee_id,expires_at,used_at FROM verification_tokens WHERE token_hash=?").bind(tokenHash).first();
    if(!v||v.used_at||v.expires_at<Math.floor(Date.now()/1000)) return json({error:"verification_expired"},401);
    const key="portraits/"+v.employee_id+"/"+crypto.randomUUID();
    await putPrivateFile(env,key,sanitizedPhoto);
    const requestId=crypto.randomUUID();
    try {
      const now=Math.floor(Date.now()/1000);
      // Keep request creation, one-time token consumption, and phone update in one D1 batch.
      // A failed/expired token or inactive employee must not leave a partial phone update.
      const results=await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO badge_requests(id,employee_id,portrait_key,design_id,status,renewal_of_request_id) " +
          "SELECT ?,v.employee_id,?,(SELECT id FROM badge_designs WHERE active=1 AND approved=1 LIMIT 1),'pending'," +
          "(SELECT previous.id FROM badge_requests previous WHERE previous.employee_id=e.id AND previous.status IN ('approved','printed') AND previous.badge_condition='active' AND previous.revoked_at IS NULL AND previous.valid_until<? ORDER BY previous.submitted_at DESC LIMIT 1) " +
          "FROM verification_tokens v JOIN employees e ON e.id=v.employee_id " +
          "WHERE v.token_hash=? AND v.used_at IS NULL AND v.expires_at>=? AND e.active=1 " +
          "AND NOT EXISTS (SELECT 1 FROM badge_requests pending WHERE pending.employee_id=e.id AND pending.status='pending') " +
          "AND NOT EXISTS (SELECT 1 FROM badge_requests issued WHERE issued.employee_id=e.id AND issued.status IN ('approved','printed') AND issued.revoked_at IS NULL AND issued.badge_condition IN ('damaged','lost') AND issued.valid_until>=?) " +
          "AND NOT EXISTS (SELECT 1 FROM badge_requests issued WHERE issued.employee_id=e.id AND issued.status IN ('approved','printed') AND issued.badge_condition='active' AND issued.revoked_at IS NULL AND issued.valid_until>=?)"
        ).bind(requestId,key,baghdadToday(),tokenHash,now,baghdadToday(),baghdadToday()),
        env.DB.prepare(
          "UPDATE verification_tokens SET used_at=CURRENT_TIMESTAMP " +
          "WHERE token_hash=? AND used_at IS NULL AND expires_at>=? " +
          "AND EXISTS (SELECT 1 FROM employees e WHERE e.id=verification_tokens.employee_id AND e.active=1) " +
          "AND EXISTS (SELECT 1 FROM badge_requests r WHERE r.id=? AND r.employee_id=verification_tokens.employee_id)"
        ).bind(tokenHash,now,requestId),
        env.DB.prepare(
          "UPDATE employees SET phone_number=?,updated_at=CURRENT_TIMESTAMP " +
          "WHERE id=? AND active=1 AND EXISTS (SELECT 1 FROM badge_requests r WHERE r.id=? AND r.employee_id=employees.id)"
        ).bind(phone,v.employee_id,requestId)
      ]);
      if(!results[0]?.meta?.changes || !results[1]?.meta?.changes || !results[2]?.meta?.changes) {
        const pending=await env.DB.prepare(
          "SELECT id FROM badge_requests WHERE employee_id=? AND status='pending' LIMIT 1"
        ).bind(v.employee_id).first();
        const activeBadge=await env.DB.prepare(
          "SELECT id FROM badge_requests WHERE employee_id=? AND status IN ('approved','printed') AND badge_condition='active' AND revoked_at IS NULL AND valid_until>=? LIMIT 1"
        ).bind(v.employee_id,baghdadToday()).first();
        await deletePrivateFile(env,key);
        return json({error:pending?"request_already_pending":activeBadge?"active_badge_already_exists":"verification_already_used_expired_or_employee_inactive"},409);
      }
    } catch(e) { await deletePrivateFile(env,key); throw e; }
    await sendBadgePush(env,v.employee_id,"badge.request_submitted","تم استلام طلب الباج","استلمنا طلبك وهو بانتظار مراجعة الإدارة.");
    return json({submitted:true,request_id:requestId,status:"pending"},201);
  }

  if(path==="/api/hr/employees"&&method==="POST") {
    if(!await hasPermission(env,user,"employees.write")) return json({error:"forbidden"},403);
    const data=await bodyJson(req); if(!data) return json({error:"invalid_json"},400);
    const fullName=String(data.full_name||"").trim(), employeeNo=String(data.employee_number||"").trim(), national=normalizeNationalId(data.national_id), phone=normalizePhone(data.phone_number);
    if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32) return json({error:"server_not_configured"},503);
    if(fullName.length<5||employeeNo.length<2||national.length<8||national.length>20||!validPhone(phone)) return json({error:"invalid_employee_fields_or_phone"},400);
    const id=crypto.randomUUID(), unit=data.org_unit_id||null;
    if(!unit||!await hasScopedPermission(env,user,"employees.write",unit))return json({error:"forbidden_outside_org_scope"},403);
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash,org_unit_id,job_title,phone_number,source_type) VALUES(?,?,?,?,?,?,?,?, 'manual')")
          .bind(id,employeeNo,fullName,normalizeName(fullName),await hmac(national,env.NATIONAL_ID_PEPPER),unit,String(data.job_title||""),phone),
        env.DB.prepare("INSERT INTO employee_unit_history(id,employee_id,org_unit_id,valid_from,reason,changed_by) VALUES(?,?,?,CURRENT_TIMESTAMP,'إضافة موظف إلى السجل',?)")
          .bind(crypto.randomUUID(),id,unit,user.id),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),user.id,"employee_created","employee",id,JSON.stringify({employee_number:employeeNo}))
      ]);
    } catch(e) {
      const message=String(e?.message||"");
      if(/unique|constraint|foreign key/i.test(message)) return json({error:"duplicate_employee_or_invalid_unit"},409);
      console.error("employee_create_transaction_failed",{error_name:e?.name||"Error"});
      return json({error:"employee_creation_temporarily_unavailable"},503);
    }
    return json({created:true,id},201);
  }

  if(path==="/api/admin/security/push-token-rotation"&&method==="POST") {
    if(user.role!=="system_admin") return json({error:"forbidden"},403);
    if(String(env.PUSH_TOKEN_ENCRYPTION_KEY||"").length<32||String(env.PUSH_TOKEN_ENCRYPTION_KEY_V2||"").length<32) return json({error:"legacy_and_v2_push_keys_required"},503);
    const rows=await env.DB.prepare("SELECT id,token_iv,token_ciphertext,token_key_version FROM badge_push_subscriptions WHERE token_key_version<>'v2' LIMIT 50").all();
    let migrated=0,failed=0;
    for(const row of rows.results||[]) {
      try {
        const token=await decryptPushIdentifier(env,row.token_iv,row.token_ciphertext,row.token_key_version||"legacy");
        const encrypted=await encryptPushIdentifier(env,token,"v2");
        const updated=await env.DB.prepare("UPDATE badge_push_subscriptions SET token_ciphertext=?,token_iv=?,token_key_version='v2',updated_at=CURRENT_TIMESTAMP WHERE id=? AND token_key_version=?")
          .bind(encrypted.ciphertext,encrypted.iv,row.id,row.token_key_version||"legacy").run();
        migrated+=Number(updated?.meta?.changes||0);
      } catch { failed++; }
    }
    const remaining=await env.DB.prepare("SELECT COUNT(*) AS n FROM badge_push_subscriptions WHERE token_key_version<>'v2'").first();
    const remainingCount=Number(remaining?.n||0);
    await env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
      .bind(crypto.randomUUID(),user.id,"push_token_key_rotation_batch","system","fcm",JSON.stringify({migrated,remaining:remainingCount,failed})).run();
    return json({migrated,remaining:remainingCount,failed,complete:remainingCount===0,next_step:remainingCount===0?"Set PUSH_TOKEN_ENCRYPTION_ACTIVE_VERSION=v2 after confirming all device sends, then retain the legacy key through the rollback window.":"Run this operation again to process the next batch; keep the legacy key configured."});
  }

  if(path==="/api/admin/mfa/status"&&method==="GET") {
    if(!user||!["system_admin","hr_manager"].includes(user.role)) return json({error:"forbidden"},403);
    return json({enabled:!!Number(user.mfa_enabled),encryption_configured:String(env.ADMIN_MFA_ENCRYPTION_KEY||"").length>=32});
  }
  if(path==="/api/admin/mfa/enroll"&&method==="POST") {
    if(!user||!["system_admin","hr_manager"].includes(user.role)) return json({error:"forbidden"},403);
    if(Number(user.mfa_enabled)) return json({error:"mfa_already_enabled"},409);
    if(String(env.ADMIN_MFA_ENCRYPTION_KEY||"").length<32) return json({error:"admin_mfa_encryption_not_configured"},503);
    const secret=base32Encode(crypto.getRandomValues(new Uint8Array(20)));
    const encrypted=await encryptAdminMfaSecret(env,secret);
    const recoveryCodes=Array.from({length:10},()=>base32Encode(crypto.getRandomValues(new Uint8Array(10))).match(/.{1,4}/g).join("-"));
    const statements=[
      env.DB.prepare("UPDATE users SET mfa_secret_ciphertext=?,mfa_secret_iv=?,mfa_enabled=0,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(encrypted.ciphertext,encrypted.iv,user.id),
      env.DB.prepare("DELETE FROM user_mfa_recovery_codes WHERE user_id=?").bind(user.id),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"mfa_enrollment_started","user",user.id,"{}")
    ];
    for(const code of recoveryCodes) statements.push(env.DB.prepare("INSERT INTO user_mfa_recovery_codes(id,user_id,code_hash) VALUES(?,?,?)").bind(crypto.randomUUID(),user.id,await digest(code.replace(/-/g,""))));
    await env.DB.batch(statements);
    const issuer=encodeURIComponent("قطاع الهاشمية للرعاية الصحية الأولية"),label=encodeURIComponent(user.username);
    const otpauthUrl="otpauth://totp/"+issuer+":"+label+"?secret="+secret+"&issuer="+issuer+"&algorithm=SHA1&digits=6&period=30";
    return json({secret,otpauth_url:otpauthUrl,recovery_codes:recoveryCodes,issuer:"قطاع الهاشمية للرعاية الصحية الأولية",account:user.username});
  }
  if(path==="/api/admin/mfa/confirm"&&method==="POST") {
    if(!user||!["system_admin","hr_manager"].includes(user.role)) return json({error:"forbidden"},403);
    const data=await bodyJson(req),code=String(data?.code||"");
    if(!/^\d{6}$/.test(code)) return json({error:"invalid_mfa_code"},400);
    const row=await env.DB.prepare("SELECT mfa_secret_ciphertext,mfa_secret_iv FROM users WHERE id=?").bind(user.id).first();
    if(!row?.mfa_secret_ciphertext||!row?.mfa_secret_iv) return json({error:"mfa_enrollment_not_started"},409);
    let secret="";
    try{secret=await decryptAdminMfaSecret(env,row.mfa_secret_iv,row.mfa_secret_ciphertext);}
    catch{return json({error:"mfa_verification_unavailable"},503);}
    if(!await verifyTotp(secret,code)) return json({error:"invalid_mfa_code"},401);
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET mfa_enabled=1,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(user.id),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"mfa_enabled","user",user.id,"{}")
    ]);
    return json({enabled:true});
  }

  if(path==="/api/admin/roles"&&method==="GET") {
    if(user.role!=="system_admin")return json({error:"forbidden"},403);
    const roles=await env.DB.prepare("SELECT r.id,r.code,r.name,r.description,r.active,COUNT(DISTINCT a.user_id) AS assigned_users FROM roles r LEFT JOIN user_role_assignments a ON a.role_id=r.id GROUP BY r.id ORDER BY r.name").all();
    const grants=await env.DB.prepare("SELECT role_id,permission_key FROM role_permissions ORDER BY permission_key").all();
    return json({roles:roles.results||[],permissions:grants.results||[],catalog:Object.entries(PERMISSION_CATALOG).filter(([key])=>key!=="users.manage").map(([key,label])=>({key,label}))});
  }
  if(path==="/api/admin/roles"&&method==="POST") {
    if(user.role!=="system_admin")return json({error:"forbidden"},403);
    const data=await bodyJson(req),code=String(data?.code||"").trim().toLowerCase(),name=String(data?.name||"").trim(),description=String(data?.description||"").trim();
    if(!/^[a-z][a-z0-9_]{2,47}$/.test(code)||!name||name.length>120||description.length>500)return json({error:"invalid_role"},400);
    if(code==="system_admin")return json({error:"system_admin_role_is_reserved"},403);
    const id=crypto.randomUUID();
    try{await env.DB.batch([
      env.DB.prepare("INSERT INTO roles(id,code,name,description) VALUES(?,?,?,?)").bind(id,code,name,description),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"role_created","role",id,JSON.stringify({code}))
    ]);}catch{return json({error:"role_code_already_exists_or_database_error"},409);}
    return json({created:true,id},201);
  }
  const rolePermissions=path.match(/^\/api\/admin\/roles\/([0-9a-f-]+)\/permissions$/i);
  if(rolePermissions&&method==="PUT") {
    if(user.role!=="system_admin")return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    if(!Array.isArray(data?.permissions)||data.permissions.length>Object.keys(PERMISSION_CATALOG).length)return json({error:"invalid_permissions"},400);
    const permissions=[...new Set(data.permissions)];
    if(permissions.some(key=>typeof key!=="string"||!Object.prototype.hasOwnProperty.call(PERMISSION_CATALOG,key)))return json({error:"unknown_permission"},400);
    if(permissions.includes("users.manage"))return json({error:"users_manage_reserved_for_system_admin"},403);
    const role=await env.DB.prepare("SELECT id,code,system_managed FROM roles WHERE id=? AND active=1").bind(rolePermissions[1]).first();
    if(!role)return json({error:"role_not_found"},404);
    if(Number(role.system_managed))return json({error:role.code==="badge_operator"?"badge_operator_permissions_are_fixed":"system_managed_role_permissions_are_fixed"},403);
    try{await env.DB.batch([
      env.DB.prepare("DELETE FROM user_permission_scopes WHERE user_id IN (SELECT user_id FROM user_role_assignments WHERE role_id=?)").bind(role.id),
      env.DB.prepare("DELETE FROM role_permissions WHERE role_id=?").bind(role.id),
      ...permissions.map(key=>env.DB.prepare("INSERT INTO role_permissions(role_id,permission_key,granted_by) VALUES(?,?,?)").bind(role.id,key,user.id)),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"role_permissions_replaced","role",role.id,JSON.stringify({permission_count:permissions.length}))
    ]);}catch{return json({error:"role_permission_update_failed"},503);}
    return json({updated:true,permissions});
  }
  const userRole=path.match(/^\/api\/admin\/users\/([0-9a-f-]+)\/role$/i);
  if(userRole&&method==="PUT") {
    if(user.role!=="system_admin")return json({error:"forbidden"},403);
    if(userRole[1]===user.id)return json({error:"system_admin_assignment_is_immutable"},409);
    const data=await bodyJson(req),roleId=String(data?.role_id||"");
    const [target,role]=await Promise.all([
      env.DB.prepare("SELECT id,role FROM users WHERE id=?").bind(userRole[1]).first(),
      env.DB.prepare("SELECT id,code FROM roles WHERE id=? AND active=1").bind(roleId).first()
    ]);
    if(!target||target.role==="system_admin")return json({error:"account_not_delegable"},404);
    if(!role)return json({error:"role_not_found"},404);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM user_permissions WHERE user_id=?").bind(target.id),
      env.DB.prepare("DELETE FROM user_permission_scopes WHERE user_id=?").bind(target.id),
      env.DB.prepare("INSERT INTO user_role_assignments(user_id,role_id,assigned_by,assigned_at) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET role_id=excluded.role_id,assigned_by=excluded.assigned_by,assigned_at=CURRENT_TIMESTAMP").bind(target.id,role.id,user.id),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"user_role_assigned","user",target.id,JSON.stringify({role_code:role.code,legacy_permissions_cleared:true,scopes_cleared:true}))
    ]);
    return json({assigned:true,role_code:role.code});
  }
  if(path==="/api/admin/permissions/catalog"&&method==="GET") {
    if(!await hasPermission(env,user,"users.manage")) return json({error:"forbidden"},403);
    return json({permissions:Object.entries(PERMISSION_CATALOG).map(([key,label])=>({key,label}))});
  }
  if(path==="/api/admin/users"&&method==="GET") {
    if(!await hasPermission(env,user,"users.manage")) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT id,username,display_name,role,active,created_at FROM users ORDER BY created_at").all();
    const roleRows=await env.DB.prepare("SELECT a.user_id,a.role_id,r.code AS assigned_role_code,r.name AS assigned_role_name FROM user_role_assignments a JOIN roles r ON r.id=a.role_id").all();
    const rolesByUser=Object.fromEntries((roleRows.results||[]).map(row=>[row.user_id,row]));
    const grants=await env.DB.prepare("SELECT user_id,permission_key FROM user_permissions UNION SELECT a.user_id,p.permission_key FROM user_role_assignments a JOIN roles r ON r.id=a.role_id AND r.active=1 JOIN role_permissions p ON p.role_id=r.id").all();
    const byUser={};
    for(const grant of grants.results||[])(byUser[grant.user_id]??=[]).push(grant.permission_key);
    return json({users:(rows.results||[]).map(row=>({...row,...(rolesByUser[row.id]||{}),permissions:byUser[row.id]||[]}))});
  }
  const permissionTarget=path.match(/^\/api\/admin\/users\/([0-9a-f-]+)\/permissions$/i);
  if(permissionTarget&&method==="PUT") {
    if(!await hasPermission(env,user,"users.manage")) return json({error:"forbidden"},403);
    if(permissionTarget[1]===user.id) return json({error:"system_admin_permissions_are_immutable"},409);
    const data=await bodyJson(req);
    if(!Array.isArray(data?.permissions)||data.permissions.length>Object.keys(PERMISSION_CATALOG).length) return json({error:"invalid_permissions"},400);
    const permissions=[...new Set(data.permissions)];
    if(permissions.some(key=>typeof key!=="string"||!Object.prototype.hasOwnProperty.call(PERMISSION_CATALOG,key))) return json({error:"unknown_permission"},400);
    // Defense in depth: even if this endpoint is later refactored, no
    // delegated account may receive platform-wide user-management rights.
    if(permissions.includes("users.manage")) return json({error:"users_manage_reserved_for_system_admin"},403);
    const target=await env.DB.prepare("SELECT u.id,u.role,u.active,r.code AS assigned_role_code FROM users u LEFT JOIN user_role_assignments a ON a.user_id=u.id LEFT JOIN roles r ON r.id=a.role_id WHERE u.id=?").bind(permissionTarget[1]).first();
    if(!target||target.role==="system_admin") return json({error:"account_not_delegable"},404);
    if(target.assigned_role_code)return json({error:"dynamic_role_permissions_managed_by_role"},409);
    if(target.role==="hr_manager"&&permissions.some(key=>!["employees.read","employees.write","org.read"].includes(key)))return json({error:"hr_permission_outside_allowed_set"},403);
    try {
      const statements=[
        env.DB.prepare("DELETE FROM user_permission_scopes WHERE user_id=?").bind(target.id),
        env.DB.prepare("DELETE FROM user_permissions WHERE user_id=?").bind(target.id),
        ...permissions.map(key=>env.DB.prepare("INSERT INTO user_permissions(user_id,permission_key,granted_by) VALUES(?,?,?)").bind(target.id,key,user.id)),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"user_permissions_replaced","user",target.id,JSON.stringify({permission_count:permissions.length}))
      ];
      await env.DB.batch(statements);
    } catch(error) {
      console.error("[admin] permission_update_failed",error?.name||"Error");
      return json({error:"permission_update_failed"},503);
    }
    return json({updated:true,permissions});
  }
  const userScopes=path.match(/^\/api\/admin\/users\/([0-9a-f-]+)\/scopes$/i);
  if(userScopes&&method==="PUT") {
    if(user.role!=="system_admin")return json({error:"forbidden"},403);
    const target=await env.DB.prepare("SELECT id,role,active FROM users WHERE id=?").bind(userScopes[1]).first();
    if(!target||target.role==="system_admin")return json({error:"account_not_delegable"},404);
    const data=await bodyJson(req);
    if(!Array.isArray(data?.scopes)||data.scopes.length>100)return json({error:"invalid_scopes"},400);
    const scopes=[],seen=new Set();
    for(const item of data.scopes) {
      const key=String(item?.permission_key||""),unitId=String(item?.org_unit_id||"");
      if(key==="users.manage"||!Object.prototype.hasOwnProperty.call(PERMISSION_CATALOG,key)||!unitId)return json({error:"invalid_scope_entry"},400);
      const unique=key+"|"+unitId;if(seen.has(unique))continue;seen.add(unique);
      const [grant,unit]=await Promise.all([
        hasPermission(env,target,key),
        env.DB.prepare("SELECT 1 AS allowed FROM org_units WHERE id=? AND active=1").bind(unitId).first()
      ]);
      if(!grant||!unit)return json({error:"scope_requires_existing_permission_and_active_unit"},409);
      scopes.push({key,unitId});
    }
    try {
      const statements=[
        env.DB.prepare("DELETE FROM user_permission_scopes WHERE user_id=?").bind(target.id),
        ...scopes.map(scope=>env.DB.prepare("INSERT INTO user_permission_scopes(id,user_id,permission_key,org_unit_id,granted_by) VALUES(?,?,?,?,?)").bind(crypto.randomUUID(),target.id,scope.key,scope.unitId,user.id)),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"user_scopes_replaced","user",target.id,JSON.stringify({scope_count:scopes.length}))
      ];
      await env.DB.batch(statements);
    } catch(error) {
      console.error("[admin] scope_update_failed",error?.name||"Error");
      return json({error:"scope_update_failed"},503);
    }
    return json({updated:true,scope_count:scopes.length});
  }
  if(userScopes&&method==="GET") {
    if(user.role!=="system_admin")return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT s.permission_key,s.org_unit_id,o.name AS org_unit,o.kind FROM user_permission_scopes s JOIN org_units o ON o.id=s.org_unit_id WHERE s.user_id=? ORDER BY s.permission_key,o.name").bind(userScopes[1]).all();
    return json({scopes:rows.results||[]});
  }

  const userUpdate=path.match(/^\/api\/admin\/users\/([0-9a-f-]+)$/i);
  if(userUpdate&&method==="PUT") {
    if(!await hasPermission(env,user,"users.manage")) return json({error:"forbidden"},403);
    if(userUpdate[1]===user.id) return json({error:"cannot_edit_current_admin"},409);
    const data=await bodyJson(req);
    const displayName=String(data?.display_name||"").trim();
    if(displayName.length<3||displayName.length>120) return json({error:"invalid_display_name"},400);
    const result=await env.DB.batch([
      env.DB.prepare("UPDATE users SET display_name=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND role<>'system_admin'").bind(displayName,userUpdate[1]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,'user_profile_updated','user',?,'{}' WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND role<>'system_admin')").bind(crypto.randomUUID(),user.id,userUpdate[1],userUpdate[1])
    ]);
    if(!result[0]?.meta?.changes)return json({error:"account_not_found"},404);
    return json({updated:true});
  }

  if(path==="/api/hr/imports/preview"&&method==="POST") {
    if(user.role!=="system_admin")return json({error:"scoped_import_workflow_not_enabled"},403);
    const data=await bodyJson(req,256*1024);
    if(!data||!["employees","org_units"].includes(data.type)||!Array.isArray(data.rows)||data.rows.length<1||data.rows.length>10)
      return json({error:"invalid_import_chunk_payload",max_rows_per_request:10},400);
    if(data.type==="employees"&&!await hasPermission(env,user,"employees.write"))return json({error:"forbidden"},403);
    if(data.type==="org_units"&&!await hasPermission(env,user,"org.write"))return json({error:"forbidden"},403);
    if(data.type==="employees"&&(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32))return json({error:"server_not_configured"},503);

    const requestedBatchId=data.batch_id?String(data.batch_id):null;
    if(requestedBatchId&&!/^[0-9a-f-]{36}$/i.test(requestedBatchId))return json({error:"invalid_batch_id"},400);
    let batch=requestedBatchId?await env.DB.prepare("SELECT id,import_type,status,source_filename,total_rows,created_by FROM import_batches WHERE id=?").bind(requestedBatchId).first():null;
    const isNew=!requestedBatchId||(!batch&&data.create===true);
    const batchId=requestedBatchId||crypto.randomUUID();
    let totalRows=Number(data.total_rows),fileName="";
    if(isNew){
      if(requestedBatchId&&data.create!==true)return json({error:"import_not_found"},404);
      if(!Number.isSafeInteger(totalRows)||totalRows<1||totalRows>1000||data.rows.length>totalRows)
        return json({error:"invalid_import_total_rows",max_total_rows:1000},400);
      fileName=String(data.source_filename||"workbook.xlsx").replace(/[\/\\\r\n]/g,"_").slice(0,120);
    }else{
      if(!batch)return json({error:"import_not_found"},404);
      if(batch.import_type!==data.type)return json({error:"import_type_mismatch"},409);
      if(batch.status!=="preparing")return json({error:"import_not_preparing"},409);
      if(user.role!=="system_admin"&&batch.created_by!==user.id)return json({error:"import_not_found"},404);
      totalRows=Number(batch.total_rows);fileName=batch.source_filename;
    }

    const rowNumbers=data.rows.map(row=>Number(row?.source_row_number));
    if(rowNumbers.some(n=>!Number.isSafeInteger(n)||n<2||n>totalRows+1)||new Set(rowNumbers).size!==rowNumbers.length)
      return json({error:"invalid_or_duplicate_source_row_number"},400);
    const rowPlaceholders=rowNumbers.map(()=>"?").join(",");
    const existingRowResult=await env.DB.prepare("SELECT row_number,payload_json,errors_json,warnings_json FROM import_batch_rows WHERE batch_id=? AND row_number IN ("+rowPlaceholders+")").bind(batchId,...rowNumbers).all();
    const existingRows=new Map((existingRowResult.results||[]).map(row=>[Number(row.row_number),row]));
    const statements=[];
    let errorsTotal=0,warningsTotal=0,newRows=0;

    if(data.type==="employees"){
      const employeeInputs=[];
      for(const row of data.rows){
        const employeeNo=String(row?.employee_number||"").trim(),fullName=String(row?.full_name||"").trim();
        const national=normalizeNationalId(row?.national_id),nameKey=normalizeName(fullName),phone=normalizePhone(row?.phone_number);
        employeeInputs.push({
          employeeNo,fullName,national,phone,
          jobTitle:String(row?.job_title||"").trim().slice(0,160),
          unitId:row?.org_unit_id?String(row.org_unit_id):null,
          unitPath:String(row?.org_unit_path||"").trim(),
          noKey:employeeNo.toLowerCase(),nameKey,
          nationalHash:national?await hmac(national,env.NATIONAL_ID_PEPPER):""
        });
      }

      const activeUnitIds=new Set(),explicitUnitIds=[...new Set(employeeInputs.map(x=>x.unitId).filter(Boolean))];
      if(explicitUnitIds.length){
        const active=await env.DB.prepare("SELECT id FROM org_units WHERE active=1 AND id IN ("+explicitUnitIds.map(()=>"?").join(",")+")").bind(...explicitUnitIds).all();
        for(const unit of active.results||[])activeUnitIds.add(unit.id);
      }
      const pathInputs=employeeInputs.filter(x=>!x.unitId&&x.unitPath);
      if(pathInputs.length){
        const lastNames=[...new Set(pathInputs.map(x=>x.unitPath.split("/").pop().trim()).filter(Boolean))];
        const paths=await env.DB.prepare(
          "WITH RECURSIVE chain(leaf_id,id,parent_id,name,depth) AS ("+
          "SELECT o.id,o.id,o.parent_id,o.name,0 FROM org_units o WHERE o.active=1 AND trim(o.name) IN ("+lastNames.map(()=>"?").join(",")+") "+
          "UNION ALL SELECT c.leaf_id,p.id,p.parent_id,p.name,c.depth+1 FROM org_units p JOIN chain c ON p.id=c.parent_id WHERE p.active=1 AND c.depth<4) "+
          "SELECT leaf_id,name,depth FROM chain"
        ).bind(...lastNames).all();
        const byLeaf=new Map();
        for(const item of paths.results||[]){
          if(!byLeaf.has(item.leaf_id))byLeaf.set(item.leaf_id,[]);
          byLeaf.get(item.leaf_id).push({name:item.name,depth:Number(item.depth)});
        }
        const unitPathIds=new Map();
        for(const [leaf,parts] of byLeaf){
          parts.sort((a,b)=>b.depth-a.depth);
          const pathKey=normalizeName(parts.map(x=>x.name).join(" "));
          if(unitPathIds.has(pathKey))unitPathIds.set(pathKey,null);else unitPathIds.set(pathKey,leaf);
        }
        for(const input of pathInputs){
          const resolved=unitPathIds.get(normalizeName(input.unitPath));
          if(resolved){input.unitId=resolved;activeUnitIds.add(resolved);}else input.unitPathInvalid=true;
        }
      }

      const existingNumbers=new Set(),existingNational=new Set(),existingNames=new Set();
      const groups=[
        ["lower(employee_number)",employeeInputs.map(x=>x.noKey).filter(Boolean)],
        ["national_id_hash",employeeInputs.map(x=>x.nationalHash).filter(Boolean)],
        ["normalized_name",employeeInputs.map(x=>x.nameKey).filter(Boolean)]
      ].filter(x=>x[1].length);
      if(groups.length){
        const binds=[],where=groups.map(([column,values])=>{binds.push(...values);return column+" IN ("+values.map(()=>"?").join(",")+")";}).join(" OR ");
        const existing=await env.DB.prepare("SELECT employee_number,normalized_name,national_id_hash FROM employees WHERE "+where).bind(...binds).all();
        for(const item of existing.results||[]){
          existingNumbers.add(String(item.employee_number||"").toLowerCase());
          if(item.normalized_name)existingNames.add(item.normalized_name);
          if(item.national_id_hash)existingNational.add(item.national_id_hash);
        }
      }

      const priorNumbers=new Set(),priorNational=new Set(),priorNames=new Set();
      const priorGroups=[
        ["json_extract(payload_json,'$.employee_number_key')",employeeInputs.map(x=>x.noKey).filter(Boolean)],
        ["json_extract(payload_json,'$.national_id_hash')",employeeInputs.map(x=>x.nationalHash).filter(Boolean)],
        ["json_extract(payload_json,'$.normalized_name')",employeeInputs.map(x=>x.nameKey).filter(Boolean)]
      ].filter(x=>x[1].length);
      if(priorGroups.length){
        const binds=[batchId,...rowNumbers],where=priorGroups.map(([column,values])=>{binds.push(...values);return column+" IN ("+values.map(()=>"?").join(",")+")";}).join(" OR ");
        const prior=await env.DB.prepare("SELECT json_extract(payload_json,'$.employee_number_key') AS no_key,json_extract(payload_json,'$.national_id_hash') AS national_hash,json_extract(payload_json,'$.normalized_name') AS name_key FROM import_batch_rows WHERE batch_id=? AND row_number NOT IN ("+rowPlaceholders+") AND ("+where+")").bind(...binds).all();
        for(const item of prior.results||[]){
          if(item.no_key)priorNumbers.add(item.no_key);
          if(item.national_hash)priorNational.add(item.national_hash);
          if(item.name_key)priorNames.add(item.name_key);
        }
      }

      const seenNumbers=new Set(),seenNational=new Set(),seenNames=new Set();
      for(let i=0;i<data.rows.length;i++){
        const row=data.rows[i]||{},rowNumber=rowNumbers[i],input=employeeInputs[i],errors=[],warnings=[];
        const {employeeNo,fullName,national,phone,jobTitle,unitId,unitPathInvalid,noKey,nameKey,nationalHash}=input;
        if(employeeNo.length<2||employeeNo.length>40)errors.push("invalid_employee_number");
        if(fullName.length<5||fullName.length>160)errors.push("invalid_full_name");
        if(national.length<8||national.length>20)errors.push("invalid_national_id");
        if(!validPhone(phone))errors.push("invalid_phone_number");
        if(noKey&&seenNumbers.has(noKey))errors.push("duplicate_employee_number_in_file");else if(noKey)seenNumbers.add(noKey);
        if(nationalHash&&seenNational.has(nationalHash))errors.push("duplicate_national_id_in_file");else if(nationalHash)seenNational.add(nationalHash);
        if(nameKey&&seenNames.has(nameKey))warnings.push("possible_duplicate_name_in_file");else if(nameKey)seenNames.add(nameKey);
        if(noKey&&(existingNumbers.has(noKey)||priorNumbers.has(noKey)))errors.push("employee_number_already_exists_or_repeated_in_batch");
        if(nationalHash&&(existingNational.has(nationalHash)||priorNational.has(nationalHash)))errors.push("national_id_already_exists_or_repeated_in_batch");
        if(nameKey&&(existingNames.has(nameKey)||priorNames.has(nameKey)))warnings.push("possible_duplicate_name_in_registry_or_batch");
        if(unitPathInvalid)errors.push("org_unit_path_not_found_or_ambiguous");
        if(unitId&&!activeUnitIds.has(unitId))errors.push("org_unit_not_found_or_inactive");
        if(!unitId&&!unitPathInvalid)warnings.push("employee_without_org_unit");
        const payload={id:batchId+"-"+rowNumber,employee_number:employeeNo,employee_number_key:noKey,full_name:fullName,normalized_name:nameKey,national_id_hash:nationalHash,job_title:jobTitle,org_unit_id:unitId,phone_number:phone};
        const payloadJson=JSON.stringify(payload),errorsJson=JSON.stringify(errors),warningsJson=JSON.stringify(warnings);
        const previous=existingRows.get(rowNumber);
        if(previous){
          if(previous.payload_json!==payloadJson||previous.errors_json!==errorsJson||previous.warnings_json!==warningsJson)
            return json({error:"import_row_conflict",row_number:rowNumber},409);
          continue;
        }
        errorsTotal+=errors.length;warningsTotal+=warnings.length;newRows++;
        statements.push(env.DB.prepare("INSERT INTO import_batch_rows(id,batch_id,row_number,payload_json,errors_json,warnings_json) VALUES(?,?,?,?,?,?)")
          .bind(payload.id,batchId,rowNumber,payloadJson,errorsJson,warningsJson));
      }
    }else{
      const allowed={sector:[],division:["sector"],center:["division","sector"],unit:["center"]};
      const incomingRefs=[...new Set(data.rows.map(row=>String(row?.ref||"").trim()).filter(Boolean))];
      const parentRefs=[...new Set(data.rows.map(row=>String(row?.parent_ref||"").trim()).filter(Boolean))];
      const allRefs=[...new Set([...incomingRefs,...parentRefs])];
      const refs=new Map();
      if(allRefs.length){
        const priorRefRows=await env.DB.prepare("SELECT json_extract(payload_json,'$.ref') AS ref,json_extract(payload_json,'$.id') AS id,json_extract(payload_json,'$.kind') AS kind,json_extract(payload_json,'$.parent_id') AS parent_id,json_extract(payload_json,'$.name_key') AS name_key FROM import_batch_rows WHERE batch_id=? AND row_number NOT IN ("+rowPlaceholders+") AND json_extract(payload_json,'$.ref') IN ("+allRefs.map(()=>"?").join(",")+")").bind(batchId,...rowNumbers,...allRefs).all();
        for(const item of priorRefRows.results||[]){
          if(item.ref)refs.set(item.ref,{id:item.id,kind:item.kind,parent_id:item.parent_id,name_key:item.name_key});
        }
      }
      const priorSiblingRows=await env.DB.prepare("SELECT json_extract(payload_json,'$.kind') AS kind,json_extract(payload_json,'$.parent_id') AS parent_id,json_extract(payload_json,'$.name_key') AS name_key FROM import_batch_rows WHERE batch_id=? AND row_number NOT IN ("+rowPlaceholders+") AND json_extract(payload_json,'$.kind') IS NOT NULL").bind(batchId,...rowNumbers).all();
      const priorSiblingKeys=new Set((priorSiblingRows.results||[]).map(x=>JSON.stringify([x.kind,x.parent_id,x.name_key])));

      for(let i=0;i<data.rows.length;i++){
        const row=data.rows[i]||{},rowNumber=rowNumbers[i],errors=[],warnings=[];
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
            else{parentKind=p.kind;resolvedParent=p.id;}
          }else if(parentId){
            const p=await env.DB.prepare("SELECT id,kind FROM org_units WHERE id=? AND active=1").bind(parentId).first();
            if(!p)errors.push("parent_unit_not_found_or_inactive");else{parentKind=p.kind;resolvedParent=p.id;}
          }else errors.push("orphan_org_unit_missing_parent");
          if(parentKind&&!allowed[kind]?.includes(parentKind))errors.push("invalid_org_hierarchy_relationship");
        }
        const nameKey=normalizeName(name);
        if(nameKey){
          const existing=await env.DB.prepare("SELECT name FROM org_units WHERE active=1 AND kind=? AND parent_id IS ?").bind(kind,resolvedParent).all();
          if((existing.results||[]).some(x=>normalizeName(x.name)===nameKey))errors.push("org_unit_already_exists");
          const siblingKey=JSON.stringify([kind,resolvedParent,nameKey]);
          if(priorSiblingKeys.has(siblingKey))errors.push("duplicate_org_unit_in_batch");
          if([...refs.values()].some(x=>x.kind===kind&&x.parent_id===resolvedParent&&x.name_key===nameKey))errors.push("duplicate_org_unit_in_file");
        }
        const payload={id:batchId+"-"+rowNumber,name,kind,parent_id:resolvedParent,ref,name_key:nameKey};
        const payloadJson=JSON.stringify(payload),errorsJson=JSON.stringify(errors),warningsJson="[]";
        const previous=existingRows.get(rowNumber);
        if(previous){
          if(previous.payload_json!==payloadJson||previous.errors_json!==errorsJson||previous.warnings_json!==warningsJson)
            return json({error:"import_row_conflict",row_number:rowNumber},409);
          if(ref&&!refs.has(ref)&&Object.prototype.hasOwnProperty.call(allowed,kind))refs.set(ref,{id:payload.id,kind,parent_id:resolvedParent,name_key:nameKey});
          continue;
        }
        errorsTotal+=errors.length;newRows++;
        statements.push(env.DB.prepare("INSERT INTO import_batch_rows(id,batch_id,row_number,payload_json,errors_json,warnings_json) VALUES(?,?,?,?,?,?)")
          .bind(payload.id,batchId,rowNumber,payloadJson,errorsJson,warningsJson));
        if(ref&&!refs.has(ref)&&Object.prototype.hasOwnProperty.call(allowed,kind))refs.set(ref,{id:payload.id,kind,parent_id:resolvedParent,name_key:nameKey});
      }
    }

    if(isNew){
      statements.unshift(env.DB.prepare("INSERT INTO import_batches(id,import_type,status,source_filename,total_rows,error_count,warning_count,created_by) VALUES(?,?,'preparing',?,?,?,?,?)")
        .bind(batchId,data.type,fileName,totalRows,0,0,user.id));
    }
    if(newRows){
      statements.push(env.DB.prepare("UPDATE import_batches SET error_count=error_count+?,warning_count=warning_count+? WHERE id=? AND status='preparing'")
        .bind(errorsTotal,warningsTotal,batchId));
      statements.push(env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
        .bind(crypto.randomUUID(),user.id,isNew?"import_started":"import_chunk_uploaded","import_batch",batchId,JSON.stringify({type:data.type,rows:newRows,error_count:errorsTotal,warning_count:warningsTotal})));
      try{await env.DB.batch(statements);}
      catch(error){
        const message=String(error?.message||"");
        if(message.includes("import_batch_not_preparing"))return json({error:"import_not_preparing"},409);
        if(message.includes("import_batch_rows"))return json({error:"import_chunk_conflict"},409);
        if(message.includes("import_batches"))return json({error:"import_batch_conflict"},409);
        console.error("import_chunk_write_failed",error?.name||"Error");
        return json({error:"import_chunk_temporarily_unavailable"},503);
      }
    }else if(isNew){
      try{await env.DB.batch(statements);}
      catch(error){console.error("import_batch_create_failed",error?.name||"Error");return json({error:"import_batch_temporarily_unavailable"},503);}
    }
    const progress=await env.DB.prepare("SELECT b.total_rows,b.error_count,b.warning_count,(SELECT COUNT(*) FROM import_batch_rows r WHERE r.batch_id=b.id) AS processed_rows FROM import_batches b WHERE b.id=?").bind(batchId).first();
    return json({batch_id:batchId,status:"preparing",total_rows:progress.total_rows,processed_rows:Number(progress.processed_rows||0),error_count:progress.error_count,warning_count:progress.warning_count},isNew?201:200);
  }

  const importFinalize=path.match(/^\/api\/hr\/imports\/([0-9a-f-]+)\/finalize$/i);
  if(importFinalize&&method==="POST") {
    if(user.role!=="system_admin")return json({error:"scoped_import_workflow_not_enabled"},403);
    const batch=await env.DB.prepare("SELECT * FROM import_batches WHERE id=?").bind(importFinalize[1]).first();
    if(!batch)return json({error:"import_not_found"},404);
    const canFinalize=batch.import_type==="employees"?await hasPermission(env,user,"employees.write"):await hasPermission(env,user,"org.write");
    if(!canFinalize)return json({error:"forbidden"},403);
    if(user.role!=="system_admin"&&batch.created_by!==user.id)return json({error:"import_not_found"},404);
    if(batch.status!=="preparing")return json({error:"import_not_preparing"},409);
    const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM import_batch_rows WHERE batch_id=?").bind(batch.id).first();
    if(Number(count?.total||0)!==Number(batch.total_rows))return json({error:"import_incomplete",processed_rows:Number(count?.total||0),total_rows:batch.total_rows},409);
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE import_batches SET status='staged' WHERE id=? AND status='preparing'").bind(batch.id),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"import_preview_completed","import_batch",batch.id,JSON.stringify({total_rows:batch.total_rows,error_count:batch.error_count,warning_count:batch.warning_count}))
    ]);
    if(!results?.[0]?.meta?.changes)return json({error:"import_not_preparing"},409);
    const updated=await env.DB.prepare("SELECT id,total_rows,error_count,warning_count,status FROM import_batches WHERE id=?").bind(batch.id).first();
    return json({batch_id:updated.id,status:updated.status,total_rows:updated.total_rows,error_count:updated.error_count,warning_count:updated.warning_count,can_approve:Number(updated.error_count||0)===0});
  }

  if(path==="/api/hr/imports"&&method==="GET") {
    if(user.role!=="system_admin")return json({error:"scoped_import_workflow_not_enabled"},403);
    if(!await hasPermission(env,user,"employees.read")&&!await hasPermission(env,user,"org.read"))return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT id,import_type,status,source_filename,total_rows,error_count,warning_count,created_at,approved_at,cancelled_at FROM import_batches WHERE (?='system_admin' OR created_by=?) ORDER BY created_at DESC LIMIT 100")
      .bind(user.role,user.id).all();
    return json({imports:rows.results});
  }
  const importDetail=path.match(/^\/api\/hr\/imports\/([0-9a-f-]+)$/i);
  if(importDetail&&method==="GET") {
    if(user.role!=="system_admin")return json({error:"scoped_import_workflow_not_enabled"},403);
    if(!await hasPermission(env,user,"employees.read")&&!await hasPermission(env,user,"org.read"))return json({error:"forbidden"},403);
    const batch=await env.DB.prepare("SELECT * FROM import_batches WHERE id=? AND (?='system_admin' OR created_by=?)").bind(importDetail[1],user.role,user.id).first();
    if(!batch)return json({error:"import_not_found"},404);
    const rows=await env.DB.prepare("SELECT row_number,payload_json,errors_json,warnings_json FROM import_batch_rows WHERE batch_id=? ORDER BY row_number").bind(batch.id).all();
    return json({batch,rows:rows.results.map(r=>{const p=JSON.parse(r.payload_json);delete p.national_id_hash;return {row_number:r.row_number,payload:p,errors:JSON.parse(r.errors_json),warnings:JSON.parse(r.warnings_json)};})});
  }
  const importCancel=path.match(/^\/api\/hr\/imports\/([0-9a-f-]+)\/cancel$/i);
  if(importCancel&&method==="POST") {
    if(user.role!=="system_admin")return json({error:"scoped_import_workflow_not_enabled"},403);
    const batch=await env.DB.prepare("SELECT id,created_by,status,import_type FROM import_batches WHERE id=?").bind(importCancel[1]).first();
    const canCancel=batch?.import_type==="employees"?await hasPermission(env,user,"employees.write"):await hasPermission(env,user,"org.write");
    if(!canCancel)return json({error:"forbidden"},403);
    if(!batch|| (user.role!=="system_admin"&&batch.created_by!==user.id))return json({error:"import_not_found"},404);
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE import_batches SET status='cancelled',cancelled_by=?,cancelled_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('preparing','staged')").bind(user.id,batch.id),
      env.DB.prepare("DELETE FROM import_batch_rows WHERE batch_id=? AND EXISTS (SELECT 1 FROM import_batches b WHERE b.id=? AND b.status='cancelled' AND b.cancelled_by=?)").bind(batch.id,batch.id,user.id),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM import_batches b WHERE b.id=? AND b.status='cancelled' AND b.cancelled_by=?)").bind(crypto.randomUUID(),user.id,"import_cancelled","import_batch",batch.id,"{}",batch.id,user.id)
    ]);
    if(!results?.[0]?.meta?.changes)return json({error:"only_unapproved_imports_can_be_cancelled"},409);
    return json({cancelled:true});
  }
  const importApprove=path.match(/^\/api\/hr\/imports\/([0-9a-f-]+)\/approve$/i);
  if(importApprove&&method==="POST") {
    if(user.role!=="system_admin")return json({error:"scoped_import_workflow_not_enabled"},403);
    const batch=await env.DB.prepare("SELECT * FROM import_batches WHERE id=?").bind(importApprove[1]).first();
    if(!batch)return json({error:"import_not_found"},404);
    if(batch.import_type==="employees"&&!await hasPermission(env,user,"employees.write"))return json({error:"forbidden"},403);
    if(batch.import_type==="org_units"&&!await hasPermission(env,user,"org.write"))return json({error:"forbidden"},403);
    if(user.role!=="system_admin"&&batch.created_by!==user.id)return json({error:"import_not_found"},404);
    if(batch.status!=="staged")return json({error:"import_not_pending"},409);
    if(batch.error_count>0)return json({error:"import_contains_validation_errors",error_count:batch.error_count},409);
    const statements=[
      env.DB.prepare("UPDATE import_batches SET status='approved',approved_by=?,approved_at=CURRENT_TIMESTAMP WHERE id=? AND status='staged'").bind(user.id,batch.id)
    ];
    if(batch.import_type==="employees"){
      statements.push(env.DB.prepare("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash,org_unit_id,job_title,phone_number,source_type,source_import_id,source_row_number) SELECT json_extract(payload_json,'$.id'),json_extract(payload_json,'$.employee_number'),json_extract(payload_json,'$.full_name'),json_extract(payload_json,'$.normalized_name'),json_extract(payload_json,'$.national_id_hash'),json_extract(payload_json,'$.org_unit_id'),json_extract(payload_json,'$.job_title'),json_extract(payload_json,'$.phone_number'),'excel',batch_id,row_number FROM import_batch_rows WHERE batch_id=? AND EXISTS (SELECT 1 FROM import_batches b WHERE b.id=? AND b.status='approved') ORDER BY row_number").bind(batch.id,batch.id));
      statements.push(env.DB.prepare("INSERT INTO employee_unit_history(id,employee_id,org_unit_id,valid_from,reason,source_import_id,changed_by) SELECT lower(hex(randomblob(16))),json_extract(payload_json,'$.id'),json_extract(payload_json,'$.org_unit_id'),CURRENT_TIMESTAMP,'استيراد سجل الموظفين',?,? FROM import_batch_rows WHERE batch_id=? AND EXISTS (SELECT 1 FROM import_batches b WHERE b.id=? AND b.status='approved')").bind(batch.id,user.id,batch.id,batch.id));
    } else {
      statements.push(env.DB.prepare("INSERT INTO org_units(id,parent_id,kind,name,source_type,source_import_id,source_row_number) SELECT json_extract(payload_json,'$.id'),json_extract(payload_json,'$.parent_id'),json_extract(payload_json,'$.kind'),json_extract(payload_json,'$.name'),'excel',batch_id,row_number FROM import_batch_rows WHERE batch_id=? AND EXISTS (SELECT 1 FROM import_batches b WHERE b.id=? AND b.status='approved') ORDER BY row_number").bind(batch.id,batch.id));
    }
    statements.push(env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM import_batches b WHERE b.id=? AND b.status='approved' AND b.approved_by=?)").bind(crypto.randomUUID(),user.id,"import_approved","import_batch",batch.id,JSON.stringify({type:batch.import_type,rows:batch.total_rows}),batch.id,user.id));
    try{
      const results=await env.DB.batch(statements);
      if(!results?.[0]?.meta?.changes)return json({error:"import_not_pending"},409);
    }catch{return json({error:"import_commit_conflict_or_constraint_violation"},409);}
    return json({approved:true,imported:batch.total_rows});
  }

  if(path==="/api/hr/employees/unassigned"&&method==="GET") {
    if(!await hasPermission(env,user,"employees.read"))return json({error:"forbidden"},403);
    if(user.role!=="system_admin")return json({error:"unassigned_employee_registry_is_admin_only"},403);
    const rows=await env.DB.prepare("SELECT e.id,e.employee_number,e.full_name,e.job_title,e.active,e.created_at,e.source_type,o.name AS org_unit FROM employees e LEFT JOIN org_units o ON o.id=e.org_unit_id WHERE e.org_unit_id IS NULL ORDER BY e.full_name LIMIT 1000").all();
    const total=await env.DB.prepare("SELECT COUNT(*) AS total FROM employees WHERE org_unit_id IS NULL").first();
    return json({employees:rows.results,total:Number(total?.total||0)});
  }

  const employeeMove=path.match(/^\/api\/hr\/employees\/([0-9a-f-]+)\/move$/i);
  if(employeeMove&&method==="POST") {
    if(!await hasPermission(env,user,"employees.write"))return json({error:"forbidden"},403);
    const data=await bodyJson(req),targetId=data?.org_unit_id?String(data.org_unit_id):null,reason=String(data?.reason||"").trim();
    if(!targetId||reason.length<3||reason.length>500)return json({error:"target_unit_and_reason_required"},400);
    const [employee,unit]=await Promise.all([
      env.DB.prepare("SELECT id,org_unit_id,created_at FROM employees WHERE id=?").bind(employeeMove[1]).first(),
      env.DB.prepare("SELECT id,kind FROM org_units WHERE id=? AND active=1").bind(targetId).first()
    ]);
    if(!employee)return json({error:"employee_not_found"},404);
    if(!unit)return json({error:"org_unit_not_found_or_inactive"},404);
    if(!await hasScopedPermission(env,user,"employees.write",employee.org_unit_id)||!await hasScopedPermission(env,user,"employees.write",targetId))return json({error:"forbidden_outside_org_scope"},403);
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
    if(!await hasPermission(env,user,"employees.read"))return json({error:"forbidden"},403);
    const employee=await env.DB.prepare("SELECT org_unit_id FROM employees WHERE id=?").bind(employeeHistory[1]).first();
    if(!employee||!await hasScopedPermission(env,user,"employees.read",employee.org_unit_id))return json({error:"employee_not_found"},404);
    const [moves,audits]=await Promise.all([
      env.DB.prepare("WITH RECURSIVE allowed_units(id) AS (SELECT org_unit_id FROM user_permission_scopes WHERE user_id=? AND permission_key='employees.read' UNION SELECT child.id FROM org_units child JOIN allowed_units a ON child.parent_id=a.id) SELECT h.id,h.org_unit_id,o.name AS org_unit,h.valid_from,h.valid_to,h.reason,u.display_name AS changed_by FROM employee_unit_history h LEFT JOIN org_units o ON o.id=h.org_unit_id LEFT JOIN users u ON u.id=h.changed_by WHERE h.employee_id=? AND (?='system_admin' OR h.org_unit_id IN (SELECT id FROM allowed_units)) ORDER BY h.valid_from DESC LIMIT 200").bind(user.id,employeeHistory[1],user.role).all(),
      env.DB.prepare("SELECT a.id,a.action,a.entity_type,a.details_json,a.created_at,u.display_name AS changed_by FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id WHERE (a.entity_type='employee' AND a.entity_id=?) OR (a.entity_type='badge_request' AND a.entity_id IN (SELECT id FROM badge_requests WHERE employee_id=?)) ORDER BY a.created_at DESC LIMIT 200").bind(employeeHistory[1],employeeHistory[1]).all()
    ]);
    const actionLabels={employee_created:"إضافة الموظف",employee_updated:"تعديل بيانات الموظف",employee_deactivated:"إيقاف الخدمة",employee_reactivated:"إعادة تفعيل الخدمة",employee_unit_moved:"نقل تنظيمي",employee_identity_change_requested:"طلب تغيير الهوية الوظيفية",employee_identity_change_approved:"اعتماد تغيير الهوية الوظيفية",employee_identity_change_rejected:"رفض تغيير الهوية الوظيفية",badge_request_submitted:"تقديم طلب باج",badge_request_approved:"اعتماد الباج",badge_request_rejected:"رفض طلب الباج",badge_condition_active:"إعادة تفعيل الباج",badge_condition_damaged:"تسجيل باج تالف",badge_condition_lost:"تسجيل باج مفقود",badge_replacement_requested:"طلب استبدال الباج",badge_printed:"طباعة الباج"};
    const history=(moves.results||[]).map(row=>({id:row.id,event_type:"تعيين/نقل الوحدة",occurred_at:row.valid_from,details:row.org_unit||"غير مرتبط",reason:row.reason||"",changed_by:row.changed_by||"—"}));
    for(const row of audits.results||[]){
      if(["employee_created","employee_unit_moved"].includes(row.action))continue;
      let details={};try{details=JSON.parse(row.details_json||"{}");}catch{}
      const identitySummary=[details.employee_number_changed?"تغيير الرقم الوظيفي":"",details.national_id_changed?"تغيير الرقم الوطني":""].filter(Boolean).join("، ");
      history.push({id:row.id,event_type:actionLabels[row.action]||row.action,occurred_at:row.created_at,details:details.employee_number||identitySummary||details.verification_method||details.from_org_unit_id||details.to_org_unit_id||"—",reason:details.reason||details.note||details.review_reason||"",changed_by:row.changed_by||"—"});
    }
    history.sort((a,b)=>String(b.occurred_at||"").localeCompare(String(a.occurred_at||"")));
    return json({history:history.slice(0,300),source:"employee_unit_history+audit_logs"});
  }

  if(path==="/api/hr/employees/bulk"&&method==="POST") {
    if(!await hasPermission(env,user,"employees.write"))return json({error:"forbidden"},403);
    return json({error:"staged_import_required"},409);
  }

  if(path==="/api/hr/employees"&&method==="GET") {
    if(!await hasPermission(env,user,"employees.read")) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("WITH RECURSIVE allowed_units(id) AS (SELECT org_unit_id FROM user_permission_scopes WHERE user_id=? AND permission_key='employees.read' UNION SELECT child.id FROM org_units child JOIN allowed_units a ON child.parent_id=a.id) SELECT e.id,e.employee_number,e.full_name,e.job_title,e.phone_number,e.org_unit_id,e.active,e.created_at,e.source_type,e.source_import_id,e.source_row_number,o.name AS org_unit FROM employees e LEFT JOIN org_units o ON o.id=e.org_unit_id WHERE (?='system_admin' OR e.org_unit_id IN (SELECT id FROM allowed_units)) ORDER BY e.full_name LIMIT 1000").bind(user.id,user.role).all();
    return json({employees:rows.results});
  }

  if(path==="/api/admin/users"&&method==="POST") {
    if(!await hasPermission(env,user,"users.manage")) return json({error:"forbidden"},403);
    const data=await bodyJson(req); if(!data||typeof data!=="object"||Array.isArray(data)) return json({error:"invalid_json"},400);
    const username=String(data.username||"").trim(), displayName=String(data.display_name||"").trim(), password=String(data.password||"");
    const requestedRole=String(data.role||"hr_manager");
    if(!/^[a-zA-Z0-9._-]{4,40}$/.test(username)||password.length<14||password.length>256||new TextEncoder().encode(password).length>1024||displayName.length<3||displayName.length>120||!["hr_manager","badge_operator"].includes(requestedRole)) return json({error:"invalid_delegated_account"},400);
    const id=crypto.randomUUID(),salt=randomToken();
    let hash;
    try { hash=await passwordHash(password,salt); }
    catch(e) { console.error("[admin] delegated_password_hash_failed",e?.name||"Error"); return json({error:"account_creation_temporarily_unavailable"},503); }
    const badgeRole=requestedRole==="badge_operator"?await env.DB.prepare("SELECT id FROM roles WHERE code='badge_operator' AND active=1").first():null;
    if(requestedRole==="badge_operator"&&!badgeRole)return json({error:"badge_operator_role_not_migrated"},503);
    try {
      const statements=[
        env.DB.prepare("INSERT INTO users(id,username,display_name,password_hash,password_salt,role) VALUES(?,?,?,?,?,'hr_manager')").bind(id,username,displayName,hash,salt),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,requestedRole==="badge_operator"?"badge_operator_account_created":"hr_account_created","user",id,JSON.stringify({role:requestedRole}))
      ];
      if(requestedRole==="badge_operator") {
        statements.push(env.DB.prepare("INSERT INTO user_role_assignments(user_id,role_id,assigned_by,assigned_at) VALUES(?,?,?,CURRENT_TIMESTAMP)").bind(id,badgeRole.id,user.id));
      } else {
        statements.push(...["employees.read","employees.write","org.read"].map(key=>env.DB.prepare("INSERT INTO user_permissions(user_id,permission_key,granted_by) VALUES(?,?,?)").bind(id,key,user.id)));
      }
      await env.DB.batch(statements);
    } catch(e) {
      console.error("[admin] delegated_account_transaction_failed",e?.name||"Error");
      if(/unique|constraint/i.test(String(e?.message||""))) return json({error:"username_already_exists"},409);
      return json({error:"account_creation_temporarily_unavailable"},503);
    }
    return json({created:true,id,role:requestedRole},201);
  }

  const identityChangeCreate=path.match(/^\/api\/hr\/employees\/([0-9a-f-]+)\/identity-change-requests$/i);
  if(identityChangeCreate&&method==="POST") {
    if(!await hasPermission(env,user,"employees.write"))return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    if(!data||typeof data!=="object"||Array.isArray(data))return json({error:"invalid_json"},400);
    const reason=String(data.reason||"").trim();
    const verificationMethod=String(data.verification_method||"");
    const evidenceReference=String(data.evidence_reference||"").trim();
    const proposedEmployeeNumber=data.employee_number===undefined||data.employee_number===null?"":String(data.employee_number).trim();
    const national=normalizeNationalId(data.national_id);
    if(reason.length<10||reason.length>500||!["in_person_document_review","official_hr_record"].includes(verificationMethod)||evidenceReference.length<3||evidenceReference.length>120)
      return json({error:"identity_change_reason_verification_and_evidence_reference_required"},400);
    if((data.employee_number!==undefined&&data.employee_number!==null&&(!/^[A-Za-z0-9/-]{2,40}$/.test(proposedEmployeeNumber)))||
       (data.national_id!==undefined&&data.national_id!==null&&(national.length<8||national.length>20))||
       (!proposedEmployeeNumber&&!national))return json({error:"invalid_identity_change_values"},400);
    if(national&&(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32))return json({error:"identity_verification_not_configured"},503);
    const employee=await env.DB.prepare("SELECT id,org_unit_id,employee_number,national_id_hash,full_name FROM employees WHERE id=? AND active=1").bind(identityChangeCreate[1]).first();
    if(!employee||!await hasScopedPermission(env,user,"employees.write",employee.org_unit_id))return json({error:"employee_not_found"},404);
    const calculatedNationalHash=national?await hmac(national,env.NATIONAL_ID_PEPPER):null;
    const changedEmployeeNumber=proposedEmployeeNumber&&proposedEmployeeNumber!==employee.employee_number?proposedEmployeeNumber:null;
    const proposedNationalHash=calculatedNationalHash&&calculatedNationalHash!==employee.national_id_hash?calculatedNationalHash:null;
    const nextEmployeeNumber=changedEmployeeNumber||employee.employee_number;
    const nextNationalHash=proposedNationalHash||employee.national_id_hash;
    if(!changedEmployeeNumber&&!proposedNationalHash)return json({error:"identity_values_unchanged"},409);
    const pending=await env.DB.prepare("SELECT id FROM employee_identity_change_requests WHERE employee_id=? AND status='pending' LIMIT 1").bind(employee.id).first();
    if(pending)return json({error:"identity_change_request_already_pending"},409);
    if(proposedEmployeeNumber){
      const duplicate=await env.DB.prepare("SELECT id FROM employees WHERE employee_number=? AND id<>? LIMIT 1").bind(proposedEmployeeNumber,employee.id).first();
      if(duplicate)return json({error:"employee_number_already_in_use"},409);
    }
    if(proposedNationalHash){
      const duplicate=await env.DB.prepare("SELECT id FROM employees WHERE national_id_hash=? AND id<>? LIMIT 1").bind(proposedNationalHash,employee.id).first();
      if(duplicate)return json({error:"national_id_already_in_use"},409);
    }
    const requestId=crypto.randomUUID();
    try{
      await env.DB.batch([
        env.DB.prepare("INSERT INTO employee_identity_change_requests(id,employee_id,org_unit_id,requested_by,current_employee_number,current_national_id_hash,proposed_employee_number,proposed_national_id_hash,reason,verification_method,evidence_reference) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
          .bind(requestId,employee.id,employee.org_unit_id,user.id,employee.employee_number,employee.national_id_hash,changedEmployeeNumber,proposedNationalHash,reason,verificationMethod,evidenceReference),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),user.id,"employee_identity_change_requested","employee",employee.id,JSON.stringify({request_id:requestId,verification_method:verificationMethod,evidence_reference:evidenceReference,reason}))
      ]);
    }catch(error){
      const message=String(error?.message||"");
      if(/unique|constraint/i.test(message))return json({error:"identity_change_request_conflict"},409);
      console.error("identity_change_request_create_failed",{error_name:error?.name||"Error"});
      return json({error:"identity_change_request_unavailable"},503);
    }
    return json({created:true,request_id:requestId,status:"pending",national_id_stored_as_hmac:true},201);
  }

  if(path==="/api/admin/identity-change-requests"&&method==="GET") {
    if(!user||user.role!=="system_admin")return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT r.id,r.employee_id,r.org_unit_id,r.reason,r.verification_method,r.evidence_reference,r.proposed_employee_number,CASE WHEN r.proposed_national_id_hash IS NULL THEN 0 ELSE 1 END AS has_national_id_change,r.status,r.created_at,e.full_name,e.employee_number AS current_employee_number,u.display_name AS requested_by_name FROM employee_identity_change_requests r JOIN employees e ON e.id=r.employee_id JOIN users u ON u.id=r.requested_by WHERE r.status='pending' ORDER BY r.created_at ASC LIMIT 200").all();
    return json({requests:rows.results||[]});
  }

  const identityChangeDecision=path.match(/^\/api\/admin\/identity-change-requests\/([0-9a-f-]+)\/decision$/i);
  if(identityChangeDecision&&method==="POST") {
    if(!user||user.role!=="system_admin")return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    const decision=String(data?.decision||"");
    const reviewReason=String(data?.review_reason||"").trim();
    if(!["approved","rejected"].includes(decision)||reviewReason.length<5||reviewReason.length>500)return json({error:"valid_decision_and_review_reason_required"},400);
    const requestRow=await env.DB.prepare("SELECT * FROM employee_identity_change_requests WHERE id=? AND status='pending'").bind(identityChangeDecision[1]).first();
    if(!requestRow)return json({error:"pending_identity_change_request_not_found"},404);
    if(decision==="rejected"){
      const result=await env.DB.batch([
        env.DB.prepare("UPDATE employee_identity_change_requests SET status='rejected',reviewed_by=?,review_reason=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'")
          .bind(user.id,reviewReason,identityChangeDecision[1]),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,'employee_identity_change_rejected','employee',?,? WHERE EXISTS(SELECT 1 FROM employee_identity_change_requests WHERE id=? AND status='rejected' AND reviewed_by=?)")
          .bind(crypto.randomUUID(),user.id,requestRow.employee_id,JSON.stringify({request_id:identityChangeDecision[1],review_reason:reviewReason}),identityChangeDecision[1],user.id)
      ]);
      if(!result[0]?.meta?.changes)return json({error:"identity_change_request_already_reviewed"},409);
      return json({reviewed:true,status:"rejected"});
    }
    const proposedNumber=requestRow.proposed_employee_number||requestRow.current_employee_number;
    const proposedNational=requestRow.proposed_national_id_hash||requestRow.current_national_id_hash;
    const result=await env.DB.batch([
      env.DB.prepare("UPDATE employees SET employee_number=?,national_id_hash=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND employee_number=? AND national_id_hash IS ? AND EXISTS(SELECT 1 FROM employee_identity_change_requests WHERE id=? AND status='pending')")
        .bind(proposedNumber,proposedNational,requestRow.employee_id,requestRow.current_employee_number,requestRow.current_national_id_hash,identityChangeDecision[1]),
      env.DB.prepare("UPDATE employee_identity_change_requests SET status='approved',reviewed_by=?,review_reason=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending' AND EXISTS(SELECT 1 FROM employees WHERE id=? AND employee_number=? AND national_id_hash IS ?)")
        .bind(user.id,reviewReason,identityChangeDecision[1],requestRow.employee_id,proposedNumber,proposedNational),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,'employee_identity_change_approved','employee',?,? WHERE EXISTS(SELECT 1 FROM employee_identity_change_requests WHERE id=? AND status='approved' AND reviewed_by=?)")
        .bind(crypto.randomUUID(),user.id,requestRow.employee_id,JSON.stringify({request_id:identityChangeDecision[1],review_reason:reviewReason,employee_number_changed:!!requestRow.proposed_employee_number,national_id_changed:!!requestRow.proposed_national_id_hash}),identityChangeDecision[1],user.id)
    ]);
    if(!result[1]?.meta?.changes)return json({error:"employee_identity_changed_concurrently_or_request_already_reviewed"},409);
    return json({reviewed:true,status:"approved",employee_updated:Number(result[0]?.meta?.changes||0)===1});
  }

  const employeeEdit=path.match(/^\/api\/hr\/employees\/([0-9a-f-]+)$/i);
  if(employeeEdit&&method==="PUT") {
    if(!await hasPermission(env,user,"employees.write")) return json({error:"forbidden"},403);
    const data=await bodyJson(req); if(!data) return json({error:"invalid_json"},400);
    const fullName=String(data.full_name||"").trim(), employeeNo=String(data.employee_number||"").trim(), national=normalizeNationalId(data.national_id), phone=normalizePhone(data.phone_number), reason=String(data.reason||"").trim();
    if(!env.NATIONAL_ID_PEPPER||env.NATIONAL_ID_PEPPER.length<32) return json({error:"server_not_configured"},503);
    if(fullName.length<5||employeeNo.length<2||!validPhone(phone)||(national&& (national.length<8||national.length>20))||reason.length<3||reason.length>500) return json({error:"invalid_employee_fields_phone_or_change_reason"},400);
    try {
      const current=await env.DB.prepare("SELECT id,org_unit_id,employee_number,national_id_hash FROM employees WHERE id=?").bind(employeeEdit[1]).first();
      if(!current)return json({error:"employee_not_found"},404);
      if(!await hasScopedPermission(env,user,"employees.write",current.org_unit_id))return json({error:"employee_not_found"},404);
      if((data.org_unit_id||null)!==(current.org_unit_id||null))return json({error:"employee_unit_change_requires_move_endpoint"},409);
      const nationalHash=national?await hmac(national,env.NATIONAL_ID_PEPPER):null;
      // Identity keys are immutable through ordinary HR editing. They require a separate
      // verified, reasoned request and explicit system-administrator approval.
      if(employeeNo!==current.employee_number||(nationalHash&&nationalHash!==current.national_id_hash))
        return json({error:"identity_change_requires_verified_approval"},409);
      const details=JSON.stringify({employee_number:employeeNo,reason});
      const results=await env.DB.batch([
        env.DB.prepare("UPDATE employees SET employee_number=?,full_name=?,normalized_name=?,national_id_hash=COALESCE(?,national_id_hash),job_title=?,phone_number=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
          .bind(employeeNo,fullName,normalizeName(fullName),nationalHash,String(data.job_title||""),phone,employeeEdit[1]),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) " +
          "SELECT ?,?,'employee_updated','employee',?,? WHERE EXISTS (SELECT 1 FROM employees WHERE id=? AND employee_number=?)")
          .bind(crypto.randomUUID(),user.id,employeeEdit[1],details,employeeEdit[1],employeeNo)
      ]);
      if(!results[0]?.meta?.changes) return json({error:"employee_not_found"},404);
    } catch(e) {
      const message=String(e?.message||"");
      if(/unique|constraint|foreign key/i.test(message)) return json({error:"duplicate_employee_or_invalid_unit"},409);
      console.error("employee_update_transaction_failed",{error_name:e?.name||"Error"});
      return json({error:"employee_update_temporarily_unavailable"},503);
    }
    return json({updated:true,audit_recorded:true});
  }
  const employeeStatus=path.match(/^\/api\/hr\/employees\/([0-9a-f-]+)\/status$/i);
  if(employeeStatus&&method==="POST") {
    if(!await hasPermission(env,user,"employees.write")) return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    const reason=String(data?.reason||"").trim();
    if(typeof data?.active!=="boolean"||reason.length<3||reason.length>500) return json({error:"active_state_and_reason_required"},400);
    const current=await env.DB.prepare("SELECT org_unit_id,active FROM employees WHERE id=?").bind(employeeStatus[1]).first();
    if(!current||!await hasScopedPermission(env,user,"employees.write",current.org_unit_id))return json({error:"employee_not_found"},404);
    if(Number(current.active)===(data.active?1:0))return json({error:"employee_already_in_requested_state"},409);
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE employees SET active=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND active=?").bind(data.active?1:0,employeeStatus[1],data.active?0:1),
      ...(!data.active?[env.DB.prepare("UPDATE badge_push_subscriptions SET active=0,updated_at=CURRENT_TIMESTAMP WHERE employee_id=? AND EXISTS (SELECT 1 FROM employees WHERE id=? AND active=0)").bind(employeeStatus[1],employeeStatus[1])]:[]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) " +
        "SELECT ?,?,?, 'employee',?,? WHERE EXISTS (SELECT 1 FROM employees WHERE id=? AND active=?)")
        .bind(crypto.randomUUID(),user.id,data.active?"employee_reactivated":"employee_deactivated",employeeStatus[1],JSON.stringify({reason}),employeeStatus[1],data.active?1:0)
    ]);
    if(!results[0]?.meta?.changes) return json({error:"employee_state_changed_concurrently"},409);
    return json({updated:true,active:data.active,audit_recorded:true});
  }
  const disableUser=path.match(/^\/api\/admin\/users\/([0-9a-f-]+)\/disable$/i);
  if(disableUser&&method==="POST") {
    if(!await hasPermission(env,user,"users.manage")) return json({error:"forbidden"},403);
    if(disableUser[1]===user.id) return json({error:"cannot_disable_current_admin"},409);
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE users SET active=0,updated_at=CURRENT_TIMESTAMP WHERE id=? AND role='hr_manager'").bind(disableUser[1]),
      env.DB.prepare("DELETE FROM sessions WHERE user_id=? AND EXISTS (SELECT 1 FROM users WHERE id=? AND active=0)").bind(disableUser[1],disableUser[1]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) " +
        "SELECT ?,?,'hr_account_disabled','user',?,'{}' WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND role='hr_manager' AND active=0)")
        .bind(crypto.randomUUID(),user.id,disableUser[1],disableUser[1])
    ]);
    if(!results[0]?.meta?.changes) return json({error:"hr_user_not_found"},404);
    return json({disabled:true});
  }
  const enableUser=path.match(/^\/api\/admin\/users\/([0-9a-f-]+)\/enable$/i);
  if(enableUser&&method==="POST") {
    if(!await hasPermission(env,user,"users.manage")) return json({error:"forbidden"},403);
    if(enableUser[1]===user.id) return json({error:"cannot_change_current_admin"},409);
    const result=await env.DB.batch([
      env.DB.prepare("UPDATE users SET active=1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND role='hr_manager' AND active=0").bind(enableUser[1]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,'hr_account_enabled','user',?,'{}' WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND role='hr_manager' AND active=1)").bind(crypto.randomUUID(),user.id,enableUser[1],enableUser[1])
    ]);
    if(!result[0]?.meta?.changes) return json({error:"inactive_hr_user_not_found"},404);
    return json({enabled:true});
  }
  if(path==="/api/admin/registration-coverage"&&method==="GET") {
    if(!await hasPermission(env,user,"employees.read"))return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("WITH RECURSIVE allowed_units(id) AS (SELECT org_unit_id FROM user_permission_scopes WHERE user_id=? AND permission_key='employees.read' UNION SELECT child.id FROM org_units child JOIN allowed_units a ON child.parent_id=a.id), latest AS (SELECT employee_id,status,submitted_at,ROW_NUMBER() OVER(PARTITION BY employee_id ORDER BY submitted_at DESC) AS rn FROM badge_requests) SELECT e.id,e.employee_number,e.full_name,e.job_title,e.active,e.org_unit_id,o.name AS org_unit,o.kind AS org_kind,l.status AS request_status,l.submitted_at FROM employees e LEFT JOIN org_units o ON o.id=e.org_unit_id LEFT JOIN latest l ON l.employee_id=e.id AND l.rn=1 WHERE (?='system_admin' OR e.org_unit_id IN (SELECT id FROM allowed_units)) ORDER BY o.name,e.full_name LIMIT 1000").bind(user.id,user.role).all();
    const employees=rows.results||[];
    const counts={total:employees.length,not_registered:0,pending:0,approved:0,rejected:0,printed:0,inactive:0};
    for(const row of employees){
      if(!row.active){counts.inactive++;continue;}
      if(!row.request_status)counts.not_registered++;
      else if(Object.prototype.hasOwnProperty.call(counts,row.request_status))counts[row.request_status]++;
    }
    return json({employees,counts,generated_at:new Date().toISOString()});
  }

  if(path==="/api/admin/registry-quality"&&method==="GET") {
    if(user.role!=="system_admin")return json({error:"forbidden"},403);
    const [rows,aggregate]=await Promise.all([
      env.DB.prepare(`WITH duplicate_names AS (SELECT normalized_name,COUNT(*) AS n FROM employees GROUP BY normalized_name HAVING COUNT(*)>1),
        current_history AS (SELECT employee_id,org_unit_id,ROW_NUMBER() OVER(PARTITION BY employee_id ORDER BY valid_from DESC,created_at DESC) AS rn FROM employee_unit_history WHERE valid_to IS NULL)
        SELECT e.id,e.employee_number,e.full_name,e.job_title,e.phone_number,e.org_unit_id,e.active,e.source_type,e.updated_at,o.name AS org_unit,
        CASE WHEN e.phone_number IS NULL OR trim(e.phone_number)='' THEN 1 ELSE 0 END AS missing_phone,
        CASE WHEN e.job_title IS NULL OR trim(e.job_title)='' THEN 1 ELSE 0 END AS missing_job_title,
        CASE WHEN e.org_unit_id IS NULL OR o.id IS NULL THEN 1 ELSE 0 END AS missing_org_unit,
        CASE WHEN h.employee_id IS NOT NULL AND COALESCE(h.org_unit_id,'')<>COALESCE(e.org_unit_id,'') THEN 1 ELSE 0 END AS org_reference_mismatch,
        COALESCE(dname.n,0) AS duplicate_name_count
        FROM employees e LEFT JOIN org_units o ON o.id=e.org_unit_id
        LEFT JOIN current_history h ON h.employee_id=e.id AND h.rn=1
        LEFT JOIN duplicate_names dname ON dname.normalized_name=e.normalized_name
        ORDER BY e.full_name LIMIT 1000`).all(),
      env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN phone_number IS NULL OR trim(phone_number)='' THEN 1 ELSE 0 END) AS missing_phone,
        SUM(CASE WHEN job_title IS NULL OR trim(job_title)='' THEN 1 ELSE 0 END) AS missing_job_title,
        SUM(CASE WHEN org_unit_id IS NULL OR NOT EXISTS(SELECT 1 FROM org_units o WHERE o.id=employees.org_unit_id) THEN 1 ELSE 0 END) AS missing_org_unit,
        SUM(CASE WHEN EXISTS(SELECT 1 FROM employee_unit_history h WHERE h.employee_id=employees.id AND h.valid_to IS NULL AND COALESCE(h.org_unit_id,'')<>COALESCE(employees.org_unit_id,'')) THEN 1 ELSE 0 END) AS org_reference_mismatch
        FROM employees`).first()
    ]);
    const employees=(rows.results||[]).map(row=>{
      const issues=[];
      if(row.missing_phone)issues.push("missing_phone");
      if(row.missing_job_title)issues.push("missing_job_title");
      if(row.missing_org_unit)issues.push("missing_org_unit");
      if(row.org_reference_mismatch)issues.push("org_reference_mismatch");
      if(row.duplicate_name_count>1)issues.push("duplicate_normalized_name");
      return {...row,issues};
    });
    return json({employees,counts:{employees:Number(aggregate?.total||0),returned:employees.length,with_issues:employees.filter(x=>x.issues.length).length,missing_phone:Number(aggregate?.missing_phone||0),missing_job_title:Number(aggregate?.missing_job_title||0),missing_org_unit:Number(aggregate?.missing_org_unit||0),org_reference_mismatch:Number(aggregate?.org_reference_mismatch||0),duplicate_normalized_name:employees.filter(x=>x.duplicate_name_count>1).length},read_only:true,generated_at:new Date().toISOString()});
  }

  if(path==="/api/admin/requests"&&method==="GET") {
    if(!await hasPermission(env,user,"requests.read")) return json({error:"forbidden"},403);
    const sql=user.role==="system_admin"
      ? "SELECT r.id,r.status,r.badge_condition,r.condition_note,r.condition_updated_at,r.revoked_at,r.revocation_reason,r.renewal_of_request_id,r.badge_number,r.submitted_at,r.replacement_of_request_id,r.replacement_reason,EXISTS(SELECT 1 FROM badge_requests rr WHERE rr.replacement_of_request_id=r.id AND rr.status<>'rejected') AS replacement_pending,e.employee_number,e.full_name,e.job_title,o.name AS org_unit FROM badge_requests r JOIN employees e ON e.id=r.employee_id LEFT JOIN org_units o ON o.id=e.org_unit_id ORDER BY r.submitted_at DESC LIMIT 500"
      : "WITH RECURSIVE scoped_units(id) AS (SELECT org_unit_id FROM user_permission_scopes WHERE user_id=? AND permission_key='requests.read' UNION SELECT child.id FROM org_units child JOIN scoped_units parent ON child.parent_id=parent.id) SELECT r.id,r.status,r.badge_condition,r.condition_note,r.condition_updated_at,r.revoked_at,r.revocation_reason,r.renewal_of_request_id,r.badge_number,r.submitted_at,r.replacement_of_request_id,r.replacement_reason,EXISTS(SELECT 1 FROM badge_requests rr WHERE rr.replacement_of_request_id=r.id AND rr.status<>'rejected') AS replacement_pending,e.employee_number,e.full_name,e.job_title,o.name AS org_unit FROM badge_requests r JOIN employees e ON e.id=r.employee_id LEFT JOIN org_units o ON o.id=e.org_unit_id WHERE e.org_unit_id IN (SELECT id FROM scoped_units) ORDER BY r.submitted_at DESC LIMIT 500";
    const rows=user.role==="system_admin"?await env.DB.prepare(sql).all():await env.DB.prepare(sql).bind(user.id).all();
    return json({requests:rows.results||[]});
  }
  const conditionMatch=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/condition$/i);
  if(conditionMatch&&method==="POST") {
    if(!await hasPermission(env,user,"badges.condition")) return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    if(!["active","damaged","lost"].includes(data?.condition)||String(data.note||"").trim().length<3) return json({error:"valid_condition_and_reason_required"},400);
    const current=await env.DB.prepare("SELECT r.status,r.badge_condition,r.revoked_at,e.org_unit_id FROM badge_requests r JOIN employees e ON e.id=r.employee_id WHERE r.id=?").bind(conditionMatch[1]).first();
    if(!current||!await hasScopedPermission(env,user,"badges.condition",current.org_unit_id)) return json({error:"badge_not_found"},404);
    if(!["approved","printed"].includes(current.status)) return json({error:"badge_not_issued"},409);
    if(current.revoked_at) return json({error:"badge_already_revoked"},409);
    if(current.badge_condition==="replaced") return json({error:"replaced_badge_is_final"},409);
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE badge_requests SET badge_condition=?,condition_note=?,condition_updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('approved','printed') AND revoked_at IS NULL AND NOT EXISTS (SELECT 1 FROM badge_requests r WHERE r.replacement_of_request_id=badge_requests.id AND r.status<>'rejected')")
        .bind(data.condition,String(data.note).trim().slice(0,500),conditionMatch[1]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) " +
        "SELECT ?,?,?, 'badge_request',?,? WHERE EXISTS (SELECT 1 FROM badge_requests WHERE id=? AND badge_condition=? AND status IN ('approved','printed'))")
        .bind(crypto.randomUUID(),user.id,"badge_condition_"+data.condition,conditionMatch[1],JSON.stringify({reason:String(data.note).trim().slice(0,200)}),conditionMatch[1],data.condition)
    ]);
    if(!results[0]?.meta?.changes) return json({error:"badge_condition_not_updated"},409);
    return json({updated:true,condition:data.condition});
  }
  const revokeMatch=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/revoke$/i);
  if(revokeMatch&&method==="POST") {
    if(!await hasPermission(env,user,"badges.revoke")||!await hasPermission(env,user,"requests.read")) return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    const reason=String(data?.reason||"").trim();
    if(reason.length<5||reason.length>500) return json({error:"revocation_reason_required"},400);
    const current=await env.DB.prepare("SELECT r.id,r.employee_id,r.status,r.revoked_at,e.org_unit_id FROM badge_requests r JOIN employees e ON e.id=r.employee_id WHERE r.id=?").bind(revokeMatch[1]).first();
    if(!current||!await hasScopedPermission(env,user,"requests.read",current.org_unit_id)||!await hasScopedPermission(env,user,"badges.revoke",current.org_unit_id)) return json({error:"badge_not_found"},404);
    if(current.revoked_at) return json({revoked:true,already_revoked:true},200);
    if(!["approved","printed"].includes(current.status)) return json({error:"only_issued_badges_can_be_revoked"},409);
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE badge_requests SET revoked_at=CURRENT_TIMESTAMP,revoked_by=?,revocation_reason=? WHERE id=? AND revoked_at IS NULL AND status IN ('approved','printed')").bind(user.id,reason,revokeMatch[1]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT ?,?,'badge_revoked','badge_request',?,? WHERE EXISTS (SELECT 1 FROM badge_requests WHERE id=? AND revoked_by=? AND revoked_at IS NOT NULL)").bind(crypto.randomUUID(),user.id,revokeMatch[1],JSON.stringify({reason:reason.slice(0,500)}),revokeMatch[1],user.id),
      env.DB.prepare("INSERT OR IGNORE INTO employee_notifications(id,employee_id,event_type,title,body,related_request_id,dedupe_key) SELECT ?,employee_id,'badge.revoked','تم إلغاء الباج','تم إلغاء صلاحية الباج. يرجى مراجعة إدارة القطاع.',?,? FROM badge_requests WHERE id=? AND revoked_by=? AND revoked_at IS NOT NULL").bind(crypto.randomUUID(),revokeMatch[1],"badge-revoked:"+revokeMatch[1],revokeMatch[1],user.id)
    ]);
    if(!results[0]?.meta?.changes) return json({error:"badge_revocation_not_applied"},409);
    await sendBadgePush(env,current.employee_id,"badge.revoked","تم إلغاء الباج","تم إلغاء صلاحية الباج. يرجى مراجعة إدارة القطاع.");
    return json({revoked:true,request_id:revokeMatch[1]});
  }
  const replacementMatch=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/replace$/i);
  if(replacementMatch&&method==="POST") {
    if(!await hasPermission(env,user,"requests.review")) return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    const reason=String(data?.reason||"").trim();
    if(reason.length<3||reason.length>500) return json({error:"replacement_reason_required"},400);
    const original=await env.DB.prepare(
      "SELECT r.id,r.employee_id,r.portrait_key,r.design_id,r.status,r.badge_condition,r.valid_until,r.revoked_at,e.active AS employee_active,e.org_unit_id " +
      "FROM badge_requests r JOIN employees e ON e.id=r.employee_id WHERE r.id=?"
    ).bind(replacementMatch[1]).first();
    if(!original||!await hasScopedPermission(env,user,"requests.review",original.org_unit_id)) return json({error:"badge_not_found"},404);
    if(original.revoked_at||!original.employee_active||!["approved","printed"].includes(original.status)||!["damaged","lost"].includes(original.badge_condition)||original.valid_until<baghdadToday())
      return json({error:"only_damaged_or_lost_issued_badges_can_be_replaced"},409);
    const existing=await env.DB.prepare(
      "SELECT id FROM badge_requests WHERE replacement_of_request_id=? AND status<>'rejected' LIMIT 1"
    ).bind(original.id).first();
    if(existing) return json({error:"replacement_request_already_exists"},409);
    const newRequestId=crypto.randomUUID();
    try {
      const results=await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO badge_requests(id,employee_id,portrait_key,design_id,status,badge_condition," +
          "replacement_of_request_id,replacement_reason,valid_until) " +
          "SELECT ?,original.employee_id,original.portrait_key,original.design_id,'pending','active',original.id,?,original.valid_until " +
          "FROM badge_requests original WHERE original.id=? AND original.status IN ('approved','printed') " +
          "AND original.badge_condition IN ('damaged','lost') AND original.revoked_at IS NULL " +
          "AND NOT EXISTS (SELECT 1 FROM badge_requests WHERE replacement_of_request_id=original.id AND status<>'rejected') " +
          "AND NOT EXISTS (SELECT 1 FROM badge_requests pending WHERE pending.employee_id=original.employee_id AND pending.status='pending') " +
          "AND original.valid_until>=? AND EXISTS (SELECT 1 FROM employees e WHERE e.id=original.employee_id AND e.active=1)"
        ).bind(newRequestId,reason,original.id,baghdadToday()),
        env.DB.prepare(
          "INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) " +
          "SELECT ?,?,'badge_replacement_requested','badge_request',?,? " +
          "WHERE EXISTS (SELECT 1 FROM badge_requests WHERE id=? AND status='pending')"
        ).bind(crypto.randomUUID(),user.id,newRequestId,JSON.stringify({original_request_id:original.id,reason:reason.slice(0,200)}),newRequestId)
      ]);
      if(!results[0]?.meta?.changes) {
        const pending=await env.DB.prepare(
          "SELECT id FROM badge_requests WHERE employee_id=? AND status='pending' LIMIT 1"
        ).bind(original.employee_id).first();
        return json({error:pending?"employee_has_pending_request":"replacement_conflict_retry_after_refresh"},409);
      }
    } catch(error) {
      const duplicate=await env.DB.prepare(
        "SELECT id FROM badge_requests WHERE replacement_of_request_id=? AND status<>'rejected' LIMIT 1"
      ).bind(original.id).first();
      if(duplicate) return json({error:"replacement_request_already_exists"},409);
      const pending=await env.DB.prepare(
        "SELECT id FROM badge_requests WHERE employee_id=? AND status='pending' LIMIT 1"
      ).bind(original.employee_id).first();
      if(pending) return json({error:"employee_has_pending_request"},409);
      throw error;
    }
    await sendBadgePush(env,original.employee_id,"badge.replacement_requested",
      "تم تسجيل طلب استبدال الباج","تم تسجيل طلب استبدال الباج وهو بانتظار مراجعة الإدارة.");
    return json({created:true,request_id:newRequestId,status:"pending",replacement_of:original.id},201);
  }

  const review=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/review$/i);
  if(review&&method==="POST") {
    if(!await hasPermission(env,user,"requests.review")) return json({error:"forbidden"},403);
    const data=await bodyJson(req); if(!["approved","rejected"].includes(data?.status)) return json({error:"invalid_status"},400);
    if(data.status==="rejected"&&!String(data.note||"").trim()) return json({error:"rejection_reason_required"},400);
    const target=await env.DB.prepare(
      "SELECT r.employee_id,r.replacement_of_request_id,r.replacement_reason,e.active AS employee_active,e.org_unit_id " +
      "FROM badge_requests r JOIN employees e ON e.id=r.employee_id WHERE r.id=? AND r.status='pending'"
    ).bind(review[1]).first();
    if(!target||!await hasScopedPermission(env,user,"requests.review",target.org_unit_id)) return json({error:"request_not_found_or_out_of_scope"},404);
    if(data.status==="approved"&&!target.employee_active) return json({error:"employee_inactive"},409);
    const issueYear=baghdadYear();
    const validUntil=badgeValidUntil();
    const badgeNumber=data.status==="approved"?"BHID-"+issueYear+"-"+crypto.randomUUID().replace(/-/g,"").slice(0,20).toUpperCase():null;
    const note=String(data.note||"").slice(0,500);
    const action="badge_request_"+data.status;
    let results;
    if(data.status==="approved"&&target.replacement_of_request_id) {
      const original=await env.DB.prepare("SELECT id,badge_condition FROM badge_requests WHERE id=?")
        .bind(target.replacement_of_request_id).first();
      if(!original||!["damaged","lost"].includes(original.badge_condition))
        return json({error:"original_badge_no_longer_replaceable"},409);
      results=await env.DB.batch([
        env.DB.prepare(
          "UPDATE badge_requests SET badge_condition='replaced',condition_note=?,condition_updated_at=CURRENT_TIMESTAMP " +
          "WHERE id=? AND badge_condition IN ('damaged','lost') AND status IN ('approved','printed') " +
          "AND EXISTS (SELECT 1 FROM badge_requests r WHERE r.id=? AND r.status='pending' AND r.replacement_of_request_id=badge_requests.id) " +
          "AND EXISTS (SELECT 1 FROM employees e WHERE e.id=badge_requests.employee_id AND e.active=1)"
        ).bind(("تم اعتماد طلب الاستبدال: "+(target.replacement_reason||"")).slice(0,500),original.id,review[1]),
        env.DB.prepare(
          "UPDATE badge_requests SET status='approved',badge_number=?,valid_until=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,review_note=? " +
          "WHERE id=? AND status='pending' AND EXISTS (SELECT 1 FROM badge_requests old WHERE old.id=badge_requests.replacement_of_request_id AND old.badge_condition='replaced') " +
          "AND EXISTS (SELECT 1 FROM employees e WHERE e.id=badge_requests.employee_id AND e.active=1)"
        ).bind(badgeNumber,validUntil,user.id,note,review[1]),
        env.DB.prepare(
          "INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) " +
          "SELECT ?,?,?,'badge_request',?,? WHERE EXISTS (SELECT 1 FROM badge_requests WHERE id=? AND status='approved' AND reviewed_by=?) " +
          "AND NOT EXISTS (SELECT 1 FROM audit_logs WHERE action=? AND entity_id=?)"
        ).bind(crypto.randomUUID(),user.id,action,review[1],JSON.stringify({replacement_of_request_id:target.replacement_of_request_id}),review[1],user.id,action,review[1]),
        env.DB.prepare(
          "INSERT OR IGNORE INTO employee_notifications(id,employee_id,event_type,title,body,related_request_id,dedupe_key) " +
          "SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM badge_requests WHERE id=? AND status='approved' AND reviewed_by=?)"
        ).bind(crypto.randomUUID(),target.employee_id,"badge.approved","تمت الموافقة على طلب الباج","تمت الموافقة على طلبك. راجع المنصة لاستكمال إجراءات استلام الباج.",review[1],"badge.approved:"+review[1],review[1],user.id)
      ]);
      if(!results[0]?.meta?.changes||!results[1]?.meta?.changes) return json({error:"replacement_approval_conflict"},409);
    } else {
      results=await env.DB.batch([
        env.DB.prepare(
          "UPDATE badge_requests SET status=?,badge_number=COALESCE(?,badge_number),valid_until=CASE WHEN ?='approved' THEN ? ELSE valid_until END,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,review_note=? " +
          "WHERE id=? AND status='pending' AND (?='rejected' OR EXISTS (SELECT 1 FROM employees e WHERE e.id=badge_requests.employee_id AND e.active=1))"
        ).bind(data.status,badgeNumber,data.status,validUntil,user.id,note,review[1],data.status),
        env.DB.prepare(
          "INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) " +
          "SELECT ?,?,?, 'badge_request',?,? WHERE EXISTS (SELECT 1 FROM badge_requests WHERE id=? AND status=? AND reviewed_by=?) " +
          "AND NOT EXISTS (SELECT 1 FROM audit_logs WHERE action=? AND entity_id=?)"
        ).bind(crypto.randomUUID(),user.id,action,review[1],JSON.stringify({replacement_of_request_id:target.replacement_of_request_id||null}),review[1],data.status,user.id,action,review[1]),
        env.DB.prepare(
          "INSERT OR IGNORE INTO employee_notifications(id,employee_id,event_type,title,body,related_request_id,dedupe_key) " +
          "SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM badge_requests WHERE id=? AND status=? AND reviewed_by=?)"
        ).bind(crypto.randomUUID(),target.employee_id,"badge."+data.status,data.status==="approved"?"تمت الموافقة على طلب الباج":"تحديث طلب الباج",data.status==="approved"?"تمت الموافقة على طلبك. راجع المنصة لاستكمال الإجراءات.":"تعذر قبول طلب الباج. راجع المنصة أو إدارة الموارد البشرية.",review[1],"badge."+data.status+":"+review[1],review[1],data.status,user.id)
      ]);
      if(!results[0]?.meta?.changes) return json({error:"request_not_pending"},409);
    }
    await sendBadgePush(env,target.employee_id,"badge."+data.status,
      data.status==="approved"?"تمت الموافقة على طلب الباج":"تحديث طلب الباج",
      data.status==="approved"?"تمت الموافقة على طلبك. راجع المنصة لاستكمال الإجراءات.":"تعذر قبول طلب الباج. راجع المنصة أو إدارة الموارد البشرية.");
    return json({reviewed:true,status:data.status});
  }

  const photoMatch=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/photo$/i);
  if(photoMatch&&method==="GET") {
    if(!await hasPermission(env,user,"requests.read")) return json({error:"forbidden"},403);
    if(!env.BABYLON_HEALTH_FILES) return json({error:"private_storage_not_configured"},503);
    const row=await env.DB.prepare("SELECT r.portrait_key,e.org_unit_id FROM badge_requests r JOIN employees e ON e.id=r.employee_id WHERE r.id=?").bind(photoMatch[1]).first();
    if(!row||!await hasScopedPermission(env,user,"requests.read",row.org_unit_id)) return json({error:"not_found"},404);
    const response=await getPrivateFileResponse(env,row.portrait_key);
    if(!response) return json({error:"photo_not_found"},404);
    const headers=new Headers(response.headers);headers.set("Content-Disposition","inline; filename=portrait");
    return new Response(response.body,{headers});
  }

  const printedMatch=path.match(new RegExp("^/api/admin/requests/([0-9a-f-]+)/printed$","i"));
  if(printedMatch&&method==="POST") {
    if(!await hasPermission(env,user,"requests.print")) return json({error:"forbidden"},403);
    const existing=await env.DB.prepare("SELECT r.status,r.badge_condition,r.valid_until,r.revoked_at,r.employee_id,e.org_unit_id FROM badge_requests r JOIN employees e ON e.id=r.employee_id WHERE r.id=?").bind(printedMatch[1]).first();
    if(!existing||!await hasScopedPermission(env,user,"requests.print",existing.org_unit_id)) return json({error:"request_not_found"},404);
    if(existing.revoked_at) return json({error:"badge_revoked_no_printing"},409);
    if(existing.status==="printed") return json({printed:true,already_printed:true,audit_recorded:false});
    if(existing.status!=="approved") return json({error:"request_must_be_approved_before_printing"},409);
    if(existing.badge_condition!=="active") return json({error:"badge_not_active_no_printing"},409);
    const dateParts=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Baghdad",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    const today=dateParts.find(part=>part.type==="year").value+"-"+dateParts.find(part=>part.type==="month").value+"-"+dateParts.find(part=>part.type==="day").value;
    if(existing.valid_until<today) return json({error:"badge_expired"},409);
    try {
      const results=await env.DB.batch([
        env.DB.prepare("UPDATE badge_requests SET status='printed' WHERE id=? AND status='approved' AND badge_condition='active' AND revoked_at IS NULL AND valid_until>=?")
          .bind(printedMatch[1],today),
        env.DB.prepare(
          "INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) " +
          "SELECT ?,?,'badge_printed','badge_request',?,'{}' WHERE EXISTS (SELECT 1 FROM badge_requests WHERE id=? AND status='printed') " +
          "AND NOT EXISTS (SELECT 1 FROM audit_logs WHERE action='badge_printed' AND entity_id=?)"
        ).bind(crypto.randomUUID(),user.id,printedMatch[1],printedMatch[1],printedMatch[1]),
        env.DB.prepare(
          "INSERT OR IGNORE INTO employee_notifications(id,employee_id,event_type,title,body,related_request_id,dedupe_key) " +
          "SELECT ?,employee_id,'badge.ready_for_pickup','الباج جاهز للاستلام','تم تسجيل إصدار الباج. يرجى مراجعة الإدارة لاستلامه.',id,? " +
          "FROM badge_requests WHERE id=? AND status='printed'"
        ).bind(crypto.randomUUID(),"badge.ready_for_pickup:"+printedMatch[1],printedMatch[1])
      ]);
      if(!results[0]?.meta?.changes) return json({error:"request_state_changed_retry"},409);
    } catch(e) {
      console.error("[badge] print_transition_failed",e?.name||"Error");
      return json({error:"print_status_temporarily_unavailable"},503);
    }
    await sendBadgePush(env,existing.employee_id,"badge.printed","الباج جاهز للاستلام","تم تسجيل إصدار الباج. يرجى مراجعة الإدارة لاستلامه.");
    return json({printed:true,audit_recorded:true});
  }

  const cardMatch=path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/card$/i);
  if(cardMatch&&method==="GET") {
    if(!await hasPermission(env,user,"requests.print")) return json({error:"forbidden"},403);
    const row=await env.DB.prepare("SELECT r.id,r.status,r.badge_condition,r.badge_number,r.valid_until,r.revoked_at,e.employee_number,e.full_name,e.job_title,e.org_unit_id,o.name AS org_unit,d.id AS design_id FROM badge_requests r JOIN employees e ON e.id=r.employee_id LEFT JOIN org_units o ON o.id=e.org_unit_id LEFT JOIN badge_designs d ON d.id=r.design_id AND d.active=1 AND d.approved=1 WHERE r.id=?").bind(cardMatch[1]).first();
    if(!row||!await hasScopedPermission(env,user,"requests.print",row.org_unit_id)) return json({error:"badge_not_found"},404);
    if(row.revoked_at) return json({error:"badge_revoked_no_printing"},409);
    if(!["approved","printed"].includes(row.status)) return json({error:"approved_request_required"},409);
    if(!row.design_id) return json({error:"approved_design_required"},409);
    const officialLogoSetting=await env.DB.prepare("SELECT value FROM settings WHERE key='official_logo_key'").first();
    if(!officialLogoSetting?.value) return json({error:"official_logo_required"},409);
    const officialLogoObject=await env.BABYLON_HEALTH_FILES.get(officialLogoSetting.value);
    if(!officialLogoObject) return json({error:"official_logo_file_missing"},409);
    if(!row.badge_number) return json({error:"badge_number_not_assigned"},409);
    if(row.badge_condition!=="active") return json({error:"badge_not_active"},409);
    const dateParts=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Baghdad",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    const todayIraq=dateParts.find(part=>part.type==="year").value+"-"+dateParts.find(part=>part.type==="month").value+"-"+dateParts.find(part=>part.type==="day").value;
    if(String(row.valid_until||"")<todayIraq) return json({error:"badge_expired"},409);
    const esc=s=>String(s||"").replace(/[&<>"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));
    const unitRows=row.org_unit_id?await env.DB.prepare("WITH RECURSIVE path(id,parent_id,kind,name,depth) AS (SELECT id,parent_id,kind,name,0 FROM org_units WHERE id=? UNION ALL SELECT o.id,o.parent_id,o.kind,o.name,p.depth+1 FROM org_units o JOIN path p ON o.id=p.parent_id WHERE p.depth<8) SELECT kind,name,depth FROM path ORDER BY depth DESC").bind(row.org_unit_id).all():{results:[]};
    const unitLabels={sector:"القطاع",division:"الشعبة",center:"المركز الصحي",unit:"الوحدة"};
    const workplaceText=(unitRows.results||[]).filter(item=>item.kind!=="sector").map(item=>(unitLabels[item.kind]||"الوحدة")+": "+item.name).join(" / ")||"غير محدد";
    const validUntil=String(row.valid_until||badgeValidUntil()).slice(0,10).split("-").reverse().join("/");
    const photoUrl="/api/admin/requests/"+row.id+"/photo";
    const verifyUrl=new URL("/api/public/badge-status",url.origin); verifyUrl.searchParams.set("number",row.badge_number);
    const badgeSizeOptions={cr80:{label:"CR80 / ID-1",width:53.98,height:85.60},nominal:{label:"54 × 86 مم",width:54,height:86},"60x90":{label:"60 × 90 مم",width:60,height:90},"70x100":{label:"70 × 100 مم",width:70,height:100}};
    const badgeSizeKey=String(url.searchParams.get("size")||"cr80");
    const customWidth=Number(url.searchParams.get("width")),customHeight=Number(url.searchParams.get("height"));
    const customValid=badgeSizeKey==="custom"&&Number.isFinite(customWidth)&&Number.isFinite(customHeight)&&customWidth>=45&&customWidth<=100&&customHeight>=60&&customHeight<=140;
    const selectedBadgeSize=customValid?{label:"مخصص",width:Math.round(customWidth*10)/10,height:Math.round(customHeight*10)/10}:(badgeSizeOptions[badgeSizeKey]||badgeSizeOptions.cr80);
    const badgeWidth=selectedBadgeSize.width,badgeHeight=selectedBadgeSize.height,badgeSizeLabel=selectedBadgeSize.label;
    const front=row.design_id?"/api/admin/designs/"+row.design_id+"/front":"";
    const back=row.design_id?"/api/admin/designs/"+row.design_id+"/back":"";
    const html="<!doctype html><html lang='ar' dir='rtl'><meta charset='utf-8'><meta name='viewport' content='width=device-width'><title>طباعة الباج</title><style>@page{size:"+badgeWidth+"mm "+badgeHeight+"mm;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;width:"+badgeWidth+"mm;font-family:Tahoma,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}.sheet{width:"+badgeWidth+"mm;height:"+badgeHeight+"mm;page-break-after:always;break-after:page;position:relative;overflow:hidden;background:#fff}.sheet:last-of-type{page-break-after:auto;break-after:auto}.bg{position:absolute;inset:0;width:"+badgeWidth+"mm;height:"+badgeHeight+"mm;object-fit:cover;z-index:0}.content{position:relative;z-index:2;height:100%;padding:10mm 2mm 1.5mm;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:flex-start}.punch-safe{position:absolute;z-index:1;top:0;left:0;width:100%;height:10mm;background:#fff}.punch-guide{position:absolute;z-index:3;top:2.1mm;left:50%;transform:translateX(-50%);width:5mm;height:5mm;border:.2mm dashed #718096;border-radius:50%;pointer-events:none}.qr-wrap{width:27mm;height:27mm;display:flex;align-items:center;justify-content:center;margin:2mm auto 1mm;background:#fff;padding:1mm}.qr-wrap canvas,.qr-wrap img{width:25mm!important;height:25mm!important;image-rendering:pixelated}.logo{width:10mm;height:10mm;object-fit:contain;margin-bottom:.5mm}.portrait{width:21mm;height:23mm;object-fit:cover;border:1px solid #777;border-radius:1mm;margin:.8mm}.name{font-weight:bold;font-size:11pt;margin-top:.8mm;line-height:1.2}.meta{font-size:7pt;line-height:1.35}.field-label{font-size:6.5pt;color:#394b5e}.value{font-size:10pt;font-weight:bold;line-height:1.3}.badge-no{font-size:7pt;font-weight:bold;letter-spacing:.4px;margin-top:1mm}.workplace{font-size:8pt;font-weight:bold;line-height:1.2;overflow-wrap:anywhere}.backtext{margin:auto;font-size:9pt;font-weight:bold;color:#092e57;line-height:1.7}.validity{font-size:10pt;font-weight:bold;color:#a9232b;margin-top:4mm}.no-print{padding:10px} @media print{.no-print{display:none}}</style><style>@media screen{html,body{width:100%;min-height:100%;background:#edf2f7}.no-print{position:sticky;top:0;z-index:10;display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;background:#fff;border-bottom:1px solid #d8e1eb;box-shadow:0 3px 12px #102a430f;font:14px Tahoma,Arial,sans-serif}.preview-intro{width:min(100%,760px);margin:14px auto;padding:12px 16px;background:#fff;border:1px solid #d8e1eb;border-radius:10px;color:#23415f;font:13px/1.7 Tahoma,Arial,sans-serif;text-align:center}.preview-stage{display:flex;flex-wrap:wrap;justify-content:center;align-items:flex-start;gap:22px;padding:18px 12px 30px}.preview-stage .sheet{flex:0 0 "+badgeWidth+"mm;box-shadow:0 8px 28px #102a4326;border:1px solid #cbd5e1}.preview-stage .sheet:before{content:'معاينة بالمقاس "+badgeSizeLabel+" ("+badgeWidth+" × "+badgeHeight+" مم)';position:absolute;top:1mm;left:1mm;z-index:5;background:#ffffffdf;color:#42566c;font:5.5pt Tahoma,Arial,sans-serif;padding:1mm;border-radius:1mm}.preview-stage .sheet:first-of-type:before{content:'الوجه الأمامي – "+badgeSizeLabel+"'}.preview-stage .sheet:last-of-type:before{content:'الوجه الخلفي – "+badgeSizeLabel+"'}}@media screen and (max-width:420px){.preview-stage{gap:14px;padding:12px 4px}.preview-stage .sheet{transform-origin:top center;max-width:calc(100vw - 20px)}}@media print{.preview-intro{display:none}.preview-stage{display:block;padding:0}.preview-stage .sheet{box-shadow:none;border:0}.preview-stage .sheet:before{display:none}}</style><div class='no-print'><strong>معاينة الباج قبل الطباعة</strong><label for='badgeSize'>حجم الهوية</label><select id='badgeSize'><option value='cr80'>CR80 / ID-1 (53.98 × 85.60)</option><option value='nominal'>54 × 86 مم</option><option value='60x90'>60 × 90 مم</option><option value='70x100'>70 × 100 مم</option><option value='custom'>مخصص</option></select><label for='badgeWidth'>العرض مم</label><input id='badgeWidth' type='number' min='45' max='100' step='0.1' value='"+badgeWidth+"' style='display:none'><label for='badgeHeight'>الارتفاع مم</label><input id='badgeHeight' type='number' min='60' max='140' step='0.1' value='"+badgeHeight+"' style='display:none'><span id='badgeSizeStatus' aria-live='polite'></span><button onclick='window.print()'>طباعة الوجهين</button> <button id='markPrinted' disabled>تأكيد إتمام الطباعة</button><span id='printStatus'></span></div><script src='/vendor/qrcode.min.js'></script><script>document.addEventListener('DOMContentLoaded',()=>{const qrNode=document.getElementById('badgeQr');if(window.QRCode&&qrNode){new QRCode(qrNode,{text:'"+verifyUrl.toString()+"',width:420,height:420,correctLevel:QRCode.CorrectLevel.M});}else if(qrNode){qrNode.textContent='QR غير متاح؛ تحقق من الاتصال';}});const sizeSelect=document.getElementById('badgeSize'),widthInput=document.getElementById('badgeWidth'),heightInput=document.getElementById('badgeHeight'),sizeStatus=document.getElementById('badgeSizeStatus');sizeSelect.value='"+badgeSizeKey+"';const showCustom=()=>{const custom=sizeSelect.value==='custom';widthInput.style.display=custom?'inline-block':'none';heightInput.style.display=custom?'inline-block':'none';};const applySize=()=>{const key=sizeSelect.value,next=new URL(location.href);next.searchParams.set('size',key);if(key==='custom'){const width=Number(widthInput.value),height=Number(heightInput.value);if(!Number.isFinite(width)||!Number.isFinite(height)||width<45||width>100||height<60||height>140){sizeStatus.textContent='المقاس المخصص: العرض 45–100 مم والارتفاع 60–140 مم.';return;}next.searchParams.set('width',String(width));next.searchParams.set('height',String(height));}else{next.searchParams.delete('width');next.searchParams.delete('height');}location.assign(next.toString());};showCustom();sizeSelect.onchange=()=>{showCustom();applySize();};widthInput.onchange=applySize;heightInput.onchange=applySize;if(sizeSelect.value==='custom'&&!("+customValid+")){sizeStatus.textContent='المقاس المخصص غير صالح؛ تم استخدام CR80.';}document.getElementById('markPrinted').onclick=async()=>{const r=await fetch('/api/admin/requests/"+row.id+"/printed',{method:'POST'});document.getElementById('printStatus').textContent=r.ok?'تم تسجيل الباج كمطبوع':'تعذر تحديث الحالة';};</script><div class='preview-intro'>راجع الوجه الأمامي والخلفي، وتأكد من وضوح الصورة والاسم ورقم الباج ورمز QR. لا تبدأ الطباعة إلا بعد اكتمال تحميل العناصر.</div><main class='preview-stage'><section class='sheet'>"+(front?"<img class='bg' src='"+front+"' alt=''>":"")+"<div class='punch-safe' aria-hidden='true'></div><div class='punch-guide' aria-hidden='true'></div><div class='content'><img class='logo' src='/api/public/logo' alt='هوية القطاع'><div class='meta'>جمهورية العراق<br>قطاع الهاشمية للرعاية الصحية الأولية<br>باج تعريفي</div><img class='portrait' src='"+photoUrl+"' alt='صورة الموظف'><div class='field-label'>الاسم</div><div class='name'>"+esc(row.full_name)+"</div><div class='field-label'>العنوان الوظيفي</div><div class='value'>"+esc(row.job_title)+"</div><div class='field-label'>محل العمل</div><div class='workplace'>"+esc(workplaceText)+"</div><div class='badge-no'>رقم الباج: "+esc(row.badge_number||"غير مرقم")+"</div></div></section><section class='sheet'>"+(back?"<img class='bg' src='"+back+"' alt=''>":"")+"<div class='punch-guide' aria-hidden='true'></div><div class='content'><div id='badgeQr' class='qr-wrap' aria-label='رمز التحقق من الباج'></div><div class='backtext'>امسح الرمز للتحقق من صلاحية الباج<br>قطاع الهاشمية للرعاية الصحية الأولية<br>هذه البطاقة تعريفية وتُستخدم لأغراض العمل الرسمي فقط.</div><div class='validity'>صالح لغاية "+esc(validUntil)+"</div></div></section></main></html>";
    const badgeFilename="Al-Hashimiyah-Health-Sector-ID-"+String(row.badge_number||"badge").replace(/[^A-Za-z0-9_-]/g,"")+".html";
    const badgeDownloadScript=[
      "document.getElementById('printBadge').onclick=async()=>{",
      " const status=document.getElementById('printStatus');",
      " try{",
      "  const images=Array.from(document.images);",
      "  await Promise.all(images.map(img=>img.complete?Promise.resolve():new Promise(resolve=>{let settled=false;const finish=()=>{if(settled)return;settled=true;clearTimeout(timer);resolve();};const timer=setTimeout(finish,15000);img.addEventListener('load',finish,{once:true});img.addEventListener('error',finish,{once:true});if(img.complete)finish();})));",
      "  if(images.some(img=>!img.complete||img.naturalWidth===0)) throw new Error('badge_assets_not_loaded');",
      "  if(!document.querySelector('#badgeQr canvas, #badgeQr img')) throw new Error('badge_qr_not_ready');",
      "  window.print();",
      "  document.getElementById('markPrinted').disabled=false;status.textContent='إذا اكتملت الطباعة فعلياً، اضغط تأكيد إتمام الطباعة لتسجيلها.';",
      " }catch(error){status.textContent='تعذر تجهيز الصور أو رمز التحقق. حدّث الصفحة وحاول مجدداً.';}",
      "};",
      "document.getElementById('downloadBadge').onclick=async()=>{",
      " const button=document.getElementById('downloadBadge');",
      " const status=document.getElementById('downloadStatus');",
      " button.disabled=true;status.textContent='جارٍ تجهيز نسخة مستقلة...';",
      " try{",
      "  if(!document.querySelector('#badgeQr canvas, #badgeQr img')) throw new Error('badge_qr_not_ready');",
      "  const clone=document.documentElement.cloneNode(true);",
      "  const sourceImages=Array.from(document.images),targetImages=Array.from(clone.querySelectorAll('img'));",
      "  await Promise.all(sourceImages.map(async(source,index)=>{",
      "   const target=targetImages[index];if(!target)return;",
      "   const imageUrl=source.currentSrc||source.src;if(!imageUrl)throw new Error('badge_image_url_missing');",
      "   if(imageUrl.startsWith('data:')){target.src=imageUrl;return;}",
      "   const response=await fetch(imageUrl,{credentials:'same-origin',cache:'no-store'});if(!response.ok)throw new Error('badge_image_download_failed');",
      "   const imageBlob=await response.blob();",
      "   const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('badge_image_read_failed'));reader.readAsDataURL(imageBlob);});",
      "   target.src=String(dataUrl);",
      "  }));",
      "  const sourceCanvases=Array.from(document.querySelectorAll('canvas')),targetCanvases=Array.from(clone.querySelectorAll('canvas'));",
      "  sourceCanvases.forEach((canvas,index)=>{const target=targetCanvases[index];if(!target)return;const image=document.createElement('img');for(const attribute of Array.from(target.attributes))image.setAttribute(attribute.name,attribute.value);image.src=canvas.toDataURL('image/png');image.alt='رمز التحقق من الباج';target.replaceWith(image);});",
      "  const toolbar=clone.querySelector('.no-print');",
      "  if(toolbar)toolbar.innerHTML=\"<button onclick='window.print()'>طباعة الوجهين / حفظ PDF</button><span>نسخة مستقلة محفوظة على جهازك. لإنشاء PDF اختر حفظ كـ PDF من نافذة الطباعة. تحتوي هذه النسخة بيانات شخصية؛ احفظها في جهاز آمن.</span>\";",
      "  clone.querySelectorAll('script').forEach(script=>script.remove());",
      "  const title=clone.querySelector('title');if(title)title.textContent='نسخة باج تعريفية محفوظة على الجهاز';",
      "  const documentType='<!doctype html>\\n';",
      "  const fileBlob=new Blob([documentType,clone.outerHTML],{type:'text/html;charset=utf-8'});",
      "  const objectUrl=URL.createObjectURL(fileBlob),link=document.createElement('a');",
      "  link.href=objectUrl;",
      "  link.download="+JSON.stringify(badgeFilename)+";",
      "  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);",
      "  status.textContent='تم تنزيل النسخة المستقلة. افتح الملف من جهازك للطباعة حتى دون اتصال.';",
      " }catch(error){status.textContent='تعذر تنزيل الباج. تأكد من تحميل الصور ورمز QR ثم أعد المحاولة.';}",
      " finally{button.disabled=false;}",
      "};"
    ].join("");
    const printableHtml=html
      .replace("<button onclick='window.print()'>طباعة الوجهين</button>","<button id='printBadge'>طباعة الوجهين / حفظ PDF</button> <button id='downloadBadge'>تنزيل نسخة الباج إلى الجهاز</button> <span>النسخة المنزلة تتضمن بيانات الموظف وصورته؛ احفظها على جهاز آمن.</span>")
      .replace("<span id='printStatus'></span>","<span id='printStatus'></span> <span id='downloadStatus' role='status' aria-live='polite'></span>")
      .replace("</script><div class='preview-intro'>",badgeDownloadScript+"</script><div class='preview-intro'>");
    return new Response(printableHtml,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net;"}});
  }
  const designFile=path.match(/^\/api\/admin\/designs\/([0-9a-f-]+)\/(front|back)$/i);
  if(designFile&&method==="GET") {
    const canReadAll=await hasPermission(env,user,"designs.read");
    const canPrint=await hasPermission(env,user,"requests.print");
    if(!canReadAll&&!canPrint) return json({error:"forbidden"},403);
    if(!env.BABYLON_HEALTH_FILES) return json({error:"private_storage_not_configured"},503);
    const col=designFile[2]==="front"?"front_key":"back_key";
    const row=await env.DB.prepare("SELECT "+col+" AS object_key,approved FROM badge_designs WHERE id=?").bind(designFile[1]).first();
    if(!row||(!canReadAll&&!row.approved)) return json({error:"not_found"},404);
    const response=await getPrivateFileResponse(env,row.object_key);
    if(!response) return json({error:"file_not_found"},404);
    return response;
  }

  if(path==="/api/admin/stats"&&method==="GET") {
    if(!await hasPermission(env,user,"stats.read")) return json({error:"forbidden"},403);
    const [employees,activeEmployees,requests,byStatus,byCondition,units,users]=await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS n FROM employees").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM employees WHERE active=1").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM badge_requests").first(),
      env.DB.prepare("SELECT status,COUNT(*) AS n FROM badge_requests GROUP BY status").all(),
      env.DB.prepare("SELECT CASE WHEN revoked_at IS NOT NULL THEN 'revoked' ELSE badge_condition END AS badge_condition,COUNT(*) AS n FROM badge_requests WHERE status IN ('approved','printed') GROUP BY CASE WHEN revoked_at IS NOT NULL THEN 'revoked' ELSE badge_condition END").all(),
      env.DB.prepare("SELECT kind,COUNT(*) AS n FROM org_units WHERE active=1 GROUP BY kind").all(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role='hr_manager' AND active=1").first()
    ]);
    return json({employees:employees.n,activeEmployees:activeEmployees.n,badgeRequests:requests.n,requestsByStatus:byStatus.results,badgeConditions:byCondition.results,orgUnits:units.results,activeHrManagers:users.n});
  }
  if(path==="/api/admin/audit"&&method==="GET") {
    if(!await hasPermission(env,user,"audit.read")) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT a.id,a.action,a.entity_type,a.entity_id,a.details_json,a.created_at,u.display_name AS actor FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id ORDER BY a.created_at DESC LIMIT 200").all();
    return json({events:rows.results});
  }
  if(path==="/api/admin/settings/national-id-capture"&&method==="POST") {
    if(user.role!=="system_admin") return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    if(typeof data?.enabled!=="boolean") return json({error:"invalid_setting"},400);
    const value=data.enabled?"1":"0";
    await env.DB.batch([
      env.DB.prepare("INSERT INTO settings(key,value) VALUES('national_id_capture_required',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP").bind(value),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"national_id_capture_requirement_updated","setting","national_id_capture_required",JSON.stringify({enabled:data.enabled}))
    ]);
    return json({updated:true,enabled:data.enabled});
  }

  if(path==="/api/admin/settings"&&method==="GET") {
    if(!await hasPermission(env,user,"branding.write")) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT key,value,updated_at FROM settings").all();
    return json({settings:rows.results});
  }
  if(path==="/api/org-units"&&method==="GET") {
    if(!await hasPermission(env,user,"org.read")) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("WITH RECURSIVE allowed_units(id) AS (SELECT org_unit_id FROM user_permission_scopes WHERE user_id=? AND permission_key='org.read' UNION SELECT child.id FROM org_units child JOIN allowed_units a ON child.parent_id=a.id) SELECT id,parent_id,kind,name FROM org_units WHERE active=1 AND (?='system_admin' OR id IN (SELECT id FROM allowed_units)) ORDER BY kind,name").bind(user.id,user.role).all();
    return json({org_units:rows.results});
  }
  if(path==="/api/admin/org-units"&&method==="POST") {
    if(!await hasPermission(env,user,"org.write")) return json({error:"forbidden"},403);
    const data=await bodyJson(req);
    if(!data||!["sector","division","center","unit"].includes(data.kind)||String(data.name||"").trim().length<2) return json({error:"invalid_org_unit"},400);
    const parentId=data.parent_id||null;
    if(data.kind==="sector"&&parentId) return json({error:"sector_cannot_have_parent"},400);
    if(data.kind!=="sector"&&!parentId) return json({error:"parent_required_for_this_unit_type"},400);
    if(parentId) {
      const parent=await env.DB.prepare("SELECT kind FROM org_units WHERE id=? AND active=1").bind(parentId).first();
      if(!parent) return json({error:"parent_unit_not_found"},404);
      const allowed={division:["sector"],center:["division","sector"],unit:["center"]};
      if(!allowed[data.kind]?.includes(parent.kind)) return json({error:"invalid_parent_unit_type"},400);
    }
    const id=crypto.randomUUID();
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO org_units(id,parent_id,kind,name) VALUES(?,?,?,?)").bind(id,parentId,data.kind,String(data.name).trim()),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),user.id,"org_unit_created","org_unit",id,JSON.stringify({kind:data.kind}))
      ]);
    } catch(error) {
      const message=String(error?.message||"");
      if(/unique|constraint|foreign key/i.test(message)) return json({error:"org_unit_conflict_or_invalid_parent"},409);
      console.error("org_unit_create_transaction_failed",{error_name:error?.name||"Error"});
      return json({error:"org_unit_creation_temporarily_unavailable"},503);
    }
    return json({created:true,id},201);
  }
  if(path==="/api/admin/org-units/bulk"&&method==="POST") {
    if(user.role!=="system_admin")return json({error:"forbidden"},403);
    const data=await bodyJson(req,128*1024);
    if(!Array.isArray(data?.org_units)||data.org_units.length<1||data.org_units.length>10)
      return json({error:"invalid_org_units_batch",max_rows:10},400);
    const allowed={division:["sector"],center:["division","sector"],unit:["center"]};
    const staged=new Map(),statements=[];
    for(let index=0;index<data.org_units.length;index++) {
      const item=data.org_units[index],id=String(item?.id||""),name=String(item?.name||"").trim(),kind=String(item?.kind||""),parentId=item?.parent_id?String(item.parent_id):null;
      if(!/^[0-9a-f-]{36}$/i.test(id)||name.length<2||name.length>120||!["sector","division","center","unit"].includes(kind))
        return json({error:"invalid_org_unit",row:index+1},400);
      if(staged.has(id))return json({error:"duplicate_org_unit_id",row:index+1},409);
      if(kind==="sector"&&parentId)return json({error:"sector_cannot_have_parent",row:index+1},400);
      if(kind!=="sector"&&!parentId)return json({error:"parent_required_for_this_unit_type",row:index+1},400);
      if(parentId) {
        const stagedParent=staged.get(parentId);
        let parentKind=stagedParent?.kind;
        if(!parentKind) {
          const parent=await env.DB.prepare("SELECT kind FROM org_units WHERE id=? AND active=1").bind(parentId).first();
          parentKind=parent?.kind;
        }
        if(!parentKind)return json({error:"parent_unit_not_found_or_not_preceding",row:index+1},409);
        if(!allowed[kind]?.includes(parentKind))return json({error:"invalid_parent_unit_type",row:index+1},400);
      }
      staged.set(id,{kind});
      statements.push(
        env.DB.prepare("INSERT INTO org_units(id,parent_id,kind,name) VALUES(?,?,?,?)").bind(id,parentId,kind,name),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),user.id,"org_unit_created","org_unit",id,JSON.stringify({kind,source:"bulk_import"}))
      );
    }
    try {
      await env.DB.batch(statements);
    } catch(error) {
      const message=String(error?.message||"");
      if(/unique|constraint|foreign key/i.test(message))return json({error:"org_unit_conflict_or_invalid_parent"},409);
      console.error("org_unit_bulk_create_failed",error?.name||"Error");
      return json({error:"org_unit_bulk_creation_temporarily_unavailable"},503);
    }
    return json({created:data.org_units.length},201);
  }
  const orgUnitRoute=path.match(/^\/api\/admin\/org-units\/([0-9a-f-]+)$/i);
  if(orgUnitRoute&&method==="PUT") {
    if(!await hasPermission(env,user,"org.write")) return json({error:"forbidden"},403);
    const data=await bodyJson(req),name=String(data?.name||"").trim();
    if(name.length<2||name.length>120)return json({error:"invalid_org_unit"},400);
    const current=await env.DB.prepare("SELECT id,parent_id,kind,active FROM org_units WHERE id=?").bind(orgUnitRoute[1]).first();
    if(!current||!current.active)return json({error:"org_unit_not_found"},404);
    const parentId=data.parent_id||null;
    if(current.kind==="sector"&&parentId)return json({error:"sector_cannot_have_parent"},400);
    if(current.kind!=="sector"&&!parentId)return json({error:"parent_required_for_this_unit_type"},400);
    if(parentId) {
      const parent=await env.DB.prepare("SELECT id,kind FROM org_units WHERE id=? AND active=1").bind(parentId).first();
      if(!parent)return json({error:"parent_unit_not_found"},404);
      const allowed={division:["sector"],center:["division","sector"],unit:["center"]};
      if(!allowed[current.kind]?.includes(parent.kind))return json({error:"invalid_parent_unit_type"},400);
      const cycle=await env.DB.prepare("WITH RECURSIVE descendants(id) AS (SELECT id FROM org_units WHERE parent_id=? UNION ALL SELECT child.id FROM org_units child JOIN descendants d ON child.parent_id=d.id) SELECT 1 AS found FROM descendants WHERE id=? LIMIT 1").bind(current.id,parentId).first();
      if(cycle)return json({error:"org_unit_cycle_not_allowed"},409);
    }
    try {
      await env.DB.batch([
        env.DB.prepare("UPDATE org_units SET name=?,parent_id=? WHERE id=?").bind(name,parentId,current.id),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"org_unit_updated","org_unit",current.id,JSON.stringify({name,parent_id:parentId}))
      ]);
    } catch(error) {
      if(/unique|constraint|foreign key/i.test(String(error?.message||"")))return json({error:"org_unit_conflict_or_invalid_parent"},409);
      console.error("org_unit_update_failed",error?.name||"Error");
      return json({error:"org_unit_update_temporarily_unavailable"},503);
    }
    return json({updated:true});
  }
  const deactivateOrg=path.match(/^\/api\/admin\/org-units\/([0-9a-f-]+)\/deactivate$/i);
  if(deactivateOrg&&method==="POST") {
    if(!await hasPermission(env,user,"org.write"))return json({error:"forbidden"},403);
    const id=deactivateOrg[1];
    const unit=await env.DB.prepare("SELECT id,active FROM org_units WHERE id=?").bind(id).first();
    if(!unit||!unit.active)return json({error:"org_unit_not_found"},404);
    const child=await env.DB.prepare("SELECT id FROM org_units WHERE parent_id=? AND active=1 LIMIT 1").bind(id).first();
    if(child)return json({error:"active_child_units_exist"},409);
    const employee=await env.DB.prepare("SELECT id FROM employees WHERE org_unit_id=? AND active=1 LIMIT 1").bind(id).first();
    if(employee)return json({error:"active_employees_assigned"},409);
    try{
      await env.DB.batch([
        env.DB.prepare("UPDATE org_units SET active=0 WHERE id=? AND active=1").bind(id),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"org_unit_deactivated","org_unit",id,"{}")
      ]);
    }catch(error){
      if(/constraint|foreign key/i.test(String(error?.message||"")))return json({error:"org_unit_has_active_dependents"},409);
      console.error("org_unit_deactivation_failed",error?.name||"Error");
      return json({error:"org_unit_deactivation_temporarily_unavailable"},503);
    }
    return json({deactivated:true});
  }
  if(path==="/api/public/logo"&&method==="GET") {
    const setting=await env.DB.prepare("SELECT value FROM settings WHERE key='official_logo_key'").first();
    if(!setting||!env.BABYLON_HEALTH_FILES) return json({error:"logo_not_configured"},404);
    const response=await getPrivateFileResponse(env,setting.value,{publicCache:true});
    return response||json({error:"logo_not_found"},404);
  }
  if(path==="/api/admin/logo"&&method==="POST") {
    if(!await hasPermission(env,user,"branding.write")) return json({error:"forbidden"},403);
    if(!env.BABYLON_HEALTH_FILES) return json({error:"private_storage_not_configured"},503);
    const form=await boundedFormData(req,3*1024*1024);
    if(!form) return json({error:"request_too_large_or_invalid_multipart"},413);
    const file=form.get("logo");
    const sanitizedLogo=await sanitizeImageFile(file,["image/jpeg","image/png","image/webp"],2*1024*1024);
    if(!sanitizedLogo) return json({error:"logo_must_be_valid_image_under_2mb"},400);
    const key="official/logo/"+crypto.randomUUID();
    await putPrivateFile(env,key,sanitizedLogo);
    const previous=await env.DB.prepare("SELECT value FROM settings WHERE key='official_logo_key'").first();
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO settings(key,value,updated_by) VALUES('official_logo_key',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(key,user.id),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"official_logo_updated","setting","official_logo_key","{}")
      ]);
    } catch(error) {
      await deletePrivateFile(env,key);
      throw error;
    }
    if(previous?.value&&previous.value!==key) {
      try { await deletePrivateFile(env,previous.value); }
      catch(error) { console.error("old_logo_cleanup_failed",error?.name||"Error"); }
    }
    return json({updated:true});
  }
  if(path==="/api/admin/designs"&&method==="POST") {
    if(!await hasPermission(env,user,"designs.write")) return json({error:"forbidden"},403);
    if(!env.BABYLON_HEALTH_FILES) return json({error:"private_storage_not_configured"},503);
    const form=await boundedFormData(req,11*1024*1024);
    if(!form) return json({error:"request_too_large_or_invalid_multipart"},413);
    const name=String(form.get("name")||"").trim(), front=form.get("front"), back=form.get("back");
    const sanitizedFront=await sanitizeImageFile(front,["image/jpeg","image/png","image/webp"],5*1024*1024);
    const sanitizedBack=await sanitizeImageFile(back,["image/jpeg","image/png","image/webp"],5*1024*1024);
    if(name.length<2||!sanitizedFront||!sanitizedBack) return json({error:"design_requires_valid_front_and_back_images_under_5mb"},400);
    const id=crypto.randomUUID(), frontKey="designs/"+id+"/front", backKey="designs/"+id+"/back";
    await putPrivateFile(env,frontKey,sanitizedFront);
    try { await putPrivateFile(env,backKey,sanitizedBack); } catch(e) { await deletePrivateFile(env,frontKey); throw e; }
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO badge_designs(id,name,front_key,back_key,approved,active,created_by) VALUES(?,?,?, ?,0,0,?)").bind(id,name,frontKey,backKey,user.id),
        env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"badge_design_uploaded","badge_design",id,"{}")
      ]);
    } catch(error) {
      await deletePrivateFile(env,frontKey);
      await deletePrivateFile(env,backKey);
      throw error;
    }
    return json({created:true,id,status:"pending_approval"},201);
  }
  if(path==="/api/admin/designs"&&method==="GET") {
    if(!await hasPermission(env,user,"designs.read")) return json({error:"forbidden"},403);
    const rows=await env.DB.prepare("SELECT id,name,approved,active,created_at FROM badge_designs ORDER BY created_at DESC").all();
    return json({designs:rows.results});
  }
  const designApprove=path.match(/^\/api\/admin\/designs\/([0-9a-f-]+)\/approve$/i);
  if(designApprove&&method==="POST") {
    if(!await hasPermission(env,user,"designs.write")) return json({error:"forbidden"},403);
    const target=await env.DB.prepare("SELECT id FROM badge_designs WHERE id=?").bind(designApprove[1]).first();
    if(!target) return json({error:"design_not_found"},404);
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE badge_designs SET active=0 WHERE active=1"),
      env.DB.prepare("UPDATE badge_designs SET approved=1,active=1 WHERE id=?").bind(designApprove[1]),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) " +
        "SELECT ?,?,'badge_design_approved','badge_design',?,'{}' WHERE EXISTS (SELECT 1 FROM badge_designs WHERE id=? AND approved=1 AND active=1)")
        .bind(crypto.randomUUID(),user.id,designApprove[1],designApprove[1])
    ]);
    if(!results[1]?.meta?.changes) return json({error:"design_not_found"},404);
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
    headers.set("Content-Security-Policy",
      "default-src 'self'; " +
      "script-src 'self' https://cdn.jsdelivr.net https://www.gstatic.com https://www.googletagmanager.com 'wasm-unsafe-eval'; " +
      "style-src 'self' 'unsafe-inline'; " +
      "img-src 'self' data: blob:; " +
      "font-src 'self' data: https://fonts.gstatic.com; " +
      "connect-src 'self' https://cdn.jsdelivr.net https://www.gstatic.com https://www.googleapis.com https://firebase.googleapis.com https://firebaseinstallations.googleapis.com https://fcmregistrations.googleapis.com https://fcm.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.google-analytics.com https://region1.google-analytics.com https://analytics.google.com; " +
      "worker-src 'self' blob: https://cdn.jsdelivr.net https://www.gstatic.com; " +
      "media-src 'self' blob:; " +
      "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
    );
  }
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}

export default {
  async fetch(request,env) {
    let response;
    try { response=await route(request,env); }
    catch(e) {
      const requestId=crypto.randomUUID();
      console.error("worker_request_failed",{
        request_id:requestId,
        path:new URL(request.url).pathname,
        method:request.method,
        error_name:e?.name||"Error",
        error_message:String(e?.message||"unknown").slice(0,240)
      });
      response=json({error:"service_temporarily_unavailable",request_id:requestId},503);
    }
    return secureResponse(response,request);
  }
};
