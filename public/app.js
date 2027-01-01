const $=s=>document.querySelector(s);
const scriptLoads=new Map();
function loadScript(src,globalName){
 if(window[globalName])return Promise.resolve(window[globalName]);
 if(scriptLoads.has(src))return scriptLoads.get(src);
 const promise=new Promise((resolve,reject)=>{
  const script=document.createElement("script");script.src=src;script.async=true;
  script.onload=()=>window[globalName]?resolve(window[globalName]):reject(new Error("تعذر تهيئة المكتبة المطلوبة."));
  script.onerror=()=>{scriptLoads.delete(src);reject(new Error("تعذر تحميل المكتبة. تحقق من الاتصال ثم أعد المحاولة."));};
  document.head.appendChild(script);
 });
 scriptLoads.set(src,promise);return promise;
}


function adminDialog({title,message,mode="confirm",defaultValue="",options=[]}){
 return new Promise(resolve=>{
  const dialog=document.createElement("dialog");
  dialog.setAttribute("aria-labelledby","adminDialogTitle");
  dialog.style.cssText="width:min(92vw,460px);max-width:460px;border:1px solid #d8dee8;border-radius:14px;padding:0;box-shadow:0 18px 55px #0003;color:#172033";
  const form=document.createElement("form");form.method="dialog";form.style.cssText="padding:22px;display:grid;gap:14px";
  const heading=document.createElement("h2");heading.id="adminDialogTitle";heading.textContent=title;heading.style.cssText="font-size:1.2rem;margin:0";
  const description=document.createElement("p");description.textContent=message;description.style.cssText="margin:0;line-height:1.7;color:#475569";
  form.append(heading,description);
  let field=null;
  if(mode==="text"||mode==="choice"){
   field=mode==="text"?document.createElement("textarea"):document.createElement("select");
   field.setAttribute("aria-label",title);field.style.cssText="width:100%;box-sizing:border-box;padding:11px;border:1px solid #94a3b8;border-radius:8px;font:inherit";
   if(mode==="text"){field.rows=3;field.maxLength=500;field.required=true;field.minLength=3;field.value=defaultValue;field.placeholder="اكتب السبب (3 أحرف على الأقل)";}
   else for(const item of options){const option=document.createElement("option");option.value=item.value;option.textContent=item.label;field.append(option);}
   form.append(field);
  }
  const actions=document.createElement("div");actions.style.cssText="display:flex;gap:10px;justify-content:flex-start;flex-wrap:wrap";
  const cancel=document.createElement("button");cancel.type="button";cancel.textContent="إلغاء";cancel.className="secondary";
  const submit=document.createElement("button");submit.type="submit";submit.textContent=mode==="confirm"?"تأكيد":"متابعة";
  cancel.addEventListener("click",()=>dialog.close("cancel"));
  actions.append(cancel,submit);form.append(actions);dialog.append(form);document.body.append(dialog);
  const finish=value=>{dialog.remove();resolve(value);};
  dialog.addEventListener("close",()=>finish(dialog.returnValue==="submit"?(mode==="confirm"?true:field?.value??null):null),{once:true});
  form.addEventListener("submit",event=>{event.preventDefault();if(field&&mode==="text"&&field.value.trim().length<3){field.setCustomValidity("اكتب سبباً لا يقل عن ثلاثة أحرف.");field.reportValidity();field.setCustomValidity("");return;}if(field&&!field.reportValidity())return;dialog.close("submit");});
  dialog.addEventListener("click",event=>{if(event.target===dialog)dialog.close("cancel");});
  dialog.showModal();(field||submit).focus();
 });
}

const msg=(s,ok=false)=>{const e=$("#message");e.textContent=s;e.className=ok?"ok":"error";};
function refreshOfficialLogo(){
 const logo=$("#officialLogo"),fallback=$("#logoFallback");
 if(!logo||!fallback)return;
 logo.addEventListener("load",()=>{logo.hidden=false;fallback.hidden=true;},{once:true});
 logo.addEventListener("error",()=>{logo.hidden=true;fallback.hidden=false;},{once:true});
 if(logo.complete){
  if(logo.naturalWidth>0){logo.hidden=false;fallback.hidden=true;}
  else{logo.hidden=true;fallback.hidden=false;}
 }
}
refreshOfficialLogo();
async function api(path,options={}) {
 const requestMethod=String(options.method||"GET").toUpperCase();
 if(requestMethod!=="GET"&&navigator.onLine===false){const error=new Error("لا يمكن إرسال المعاملة دون اتصال. لم تُحفظ محلياً؛ أعد الاتصال ثم أرسلها من جديد.");error.code="offline_writes_disabled";throw error;}
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort("request_timeout"),20000);
 try {
  const r=await fetch(path,{credentials:"same-origin",...options,signal:options.signal||controller.signal});
  const contentType=r.headers.get("content-type")||"";
  const data=contentType.includes("application/json")
   ? await r.json().catch(()=>({error:"invalid_json_response"}))
   : {error:"non_json_response"};
  if(!r.ok){const failure=new Error(data.error||("http_"+r.status));failure.status=r.status;failure.requestId=data.request_id||null;throw failure;}
  if(!contentType.includes("application/json")) throw new Error("non_json_response");
  return data;
 } catch(error) {
  if(error?.name==="AbortError"||controller.signal.aborted) throw new Error("request_timeout");
  if(error instanceof TypeError) throw new Error(requestMethod==="GET"?"network_error":"تعذر الاتصال بالخادم. لم تُحفظ المعاملة محلياً؛ أعد الاتصال ثم أعد الإرسال.");
  throw error;
 } finally { clearTimeout(timeout); }
}
function show(id){document.querySelectorAll(".view").forEach(x=>x.hidden=true);$(id).hidden=false;}
function updateConnectivityNotice(){
 const notice=$("#offlineNotice");
 if(!notice)return;
 const offline=navigator.onLine===false;
 notice.hidden=!offline;
 notice.textContent=offline
  ?"أنت حالياً دون اتصال. يمكن فتح الواجهة وموارد OCR التي سبق تنزيلها فقط؛ لا تُحفظ الطلبات أو تعديلات الموظفين محلياً ولا تتم مزامنتها تلقائياً."
  :"";
}
window.addEventListener("online",updateConnectivityNotice);
window.addEventListener("offline",updateConnectivityNotice);
updateConnectivityNotice();

function initializePanelPages(panelSelector){
 const panel=$(panelSelector);
 if(!panel||panel.dataset.pagesReady==="1")return;
 const nav=panel.querySelector(".dashboard-nav");
 if(!nav)return;
 const links=[...nav.querySelectorAll("a[href^='#']")];
 const entries=links.map(link=>({link,target:panel.querySelector(link.getAttribute("href"))})).filter(item=>item.target);
 if(!entries.length)return;
 const pages=[];
 for(let i=0;i<entries.length;i++){
  const heading=entries[i].target,nextTarget=entries[i+1]?.target||null;
  const page=document.createElement("section");
  page.className="admin-page";
  page.dataset.pageId=heading.id;
  heading.parentNode.insertBefore(page,heading);
  let node=heading;
  while(node&&node!==nextTarget){
   const next=node.nextSibling;
   page.appendChild(node);
   node=next;
  }
  pages.push(page);
 }
 const activate=(id,shouldFocus=false)=>{
  const selected=pages.find(page=>page.dataset.pageId===id)||pages[0];
  pages.forEach(page=>{page.hidden=page!==selected;});
  entries.forEach(({link,target})=>{
   const active=target===selected.firstElementChild;
   link.classList.toggle("active",active);
   if(active)link.setAttribute("aria-current","page");
   else link.removeAttribute("aria-current");
  });
  if(shouldFocus){
   const heading=selected.querySelector("h2,h3,h4")||selected;
   heading.setAttribute("tabindex","-1");
   heading.focus({preventScroll:true});
  }
  selected.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
  loadAdminPageData(panelSelector,selected.dataset.pageId);
 };
 links.forEach(link=>link.addEventListener("click",event=>{
  event.preventDefault();
  const id=link.getAttribute("href").slice(1);
  history.pushState(null,"","#"+id);
  activate(id,true);
 }));
 panel._activatePage=activate;
 panel.dataset.pagesReady="1";
 activate(location.hash.slice(1));
 panel.addEventListener("keydown",event=>{
  if(event.key!=="Home"&&event.key!=="End")return;
  const current=pages.findIndex(page=>!page.hidden);
  const next=event.key==="Home"?0:pages.length-1;
  if(current<0)return;
  event.preventDefault();
  history.pushState(null,"","#"+pages[next].dataset.pageId);
  activate(pages[next].dataset.pageId,true);
 });
}
function initializeAdminPages(){
 const [includeAdmin=true,includeHr=true]=arguments;
 if(includeAdmin)initializePanelPages("#adminPanel");
 if(includeHr)initializePanelPages("#hrPanel");
}
// Fetch only the dataset belonging to the visible administrative section.
// This reduces startup requests and avoids spending device/network resources on
// hidden sections. Each section is loaded once per page session; explicit
// refresh actions continue to call their loader directly.
function loadAdminPageData(panelSelector,pageId){
 const panel=$(panelSelector),page=panel?.querySelector(".admin-page[data-page-id='"+pageId+"']");
 if(!panel||!page||page.dataset.dataLoaded==="1")return;
 const isSystemAdmin=window.currentUserRole==="system_admin";
 const grants=window.employeePermissions||new Set();
 const tasks={
  statsSection:()=>{if(isSystemAdmin||grants.has("stats.read"))loadStats();},
  requestsSection:()=>{if(isSystemAdmin||grants.has("requests.read"))loadRequests();},
  identityChangeRequestsSection:()=>{if(isSystemAdmin)loadIdentityChangeRequests();},
  registrationCoverageSection:()=>{if(isSystemAdmin||window.canReadEmployees)loadRegistrationCoverage();},
  registryQualitySection:()=>{if(isSystemAdmin)loadRegistryQuality();},
  rolesManagementSection:()=>{if(isSystemAdmin)loadDynamicRoles();},
  auditSection:()=>{if(isSystemAdmin||grants.has("audit.read"))loadAudit();},
  designsSection:()=>{if(isSystemAdmin||grants.has("designs.read")||grants.has("designs.write"))loadDesigns();},
  employeesSection:()=>{if(window.canReadEmployees){loadEmployees();loadEmployeeImports();}},
  orgSection:()=>{if(isSystemAdmin||grants.has("org.read")||grants.has("org.write")){loadUnits();loadOrgImports();}},
  usersSection:()=>{if(isSystemAdmin)loadHrUsers();},
  hrAccountsSection:()=>{if(isSystemAdmin)loadHrUsers();}
 };
 const task=tasks[pageId];
 if(!task)return;
 page.dataset.dataLoaded="1";
 task();
}
function applyDelegatedDashboardAccess(grants){
 const pages=[
  ["statsSection",grants.has("stats.read")],
  ["usersSection",false],
  ["auditSection",grants.has("audit.read")],
  ["hrAccountsSection",false],
  ["orgSection",grants.has("org.write")],
  ["brandingSection",grants.has("branding.write")],
  ["designsSection",grants.has("designs.read")||grants.has("designs.write")],
  ["requestsSection",grants.has("requests.read")],["identityChangeRequestsSection",false],
  ["registrationCoverageSection",false],["registryQualitySection",false],["rolesManagementSection",false]
 ];
 for(const [id,allowed] of pages){
  const heading=$("#"+id);
  const page=heading?.closest(".admin-page");
  if(page)page.hidden=!allowed;
  const nav=$("#adminPanel a[href='#"+id+"']");
  if(nav)nav.hidden=!allowed;
 }
 const hasAdminPages=pages.some(([id,allowed])=>allowed&&id!=="usersSection"&&id!=="hrAccountsSection");
 $("#adminPanel").hidden=!hasAdminPages;
 if(window.currentUserRole!=="system_admin"&&grants.has("requests.read"))$("#adminPanel")._activatePage?.("requestsSection");
}
window.addEventListener("popstate",()=>{
 const visiblePanel=$("#adminPanel:not([hidden])")||$("#hrPanel:not([hidden])");
 if(visiblePanel&&visiblePanel._activatePage)visiblePanel._activatePage(location.hash.slice(1));
});

let verifiedToken=null, cameraStream=null, idCaptured=false, pushModulePromise=null;
let nationalIdCaptureRequired=true,portraitApproved=false;
document.addEventListener("visibilitychange",()=>{
 if(document.visibilityState==="visible"&&verifiedToken&&"Notification" in window&&Notification.permission==="granted"){
  if(!pushModulePromise)pushModulePromise=import("/push.js");
  pushModulePromise.then(()=>window.BadgePush?.refresh(verifiedToken)).catch(()=>{});
 }
});
async function refreshAuth(){
 try{
  const setup=await api("/api/setup/status");
  $("#bootstrapPanel").hidden=!(setup.bootstrap_available||!setup.database_schema_ready);
  $("#bootstrapAdmin").disabled=!(setup.database_schema_ready&&setup.bootstrap_configured);
  if(setup.bootstrap_available||!setup.database_schema_ready){
   const missing=[];
   if(!setup.database_schema_ready)missing.push("قاعدة D1 غير مهيأة أو لم تُطبّق عليها ترحيلات الجداول؛ لا يمكن إنشاء المسؤول قبل تهيئة المخطط.");
   if(!setup.bootstrap_configured)missing.push("BOOTSTRAP_SECRET غير متاح في بيئة Worker الحالية؛ احفظ السر ثم نفّذ Deploy.");
   const optional=[];
   if(!setup.identity_verification_configured)optional.push("بعد إنشاء المسؤول، أضف NATIONAL_ID_PEPPER لتفعيل مطابقة هوية الموظفين.");
   if(!setup.private_storage_configured)optional.push("اربط BABYLON_HEALTH_FILES قبل رفع الصور والتصاميم.");
   $("#bootstrapReadiness").textContent=missing.length?missing.join(" "):"يمكن إنشاء مسؤول النظام الآن. "+optional.join(" ");
   $("#bootstrapReadiness").className=missing.length?"error":(optional.length?"notice":"ok");
  }
 }catch{$("#bootstrapPanel").hidden=false;$("#bootstrapAdmin").disabled=true;$("#bootstrapReadiness").textContent="تعذر فحص إعدادات التهيئة أو الاتصال بقاعدة D1. تحقق من ربط DB وتطبيق الترحيلات قبل إنشاء المسؤول." ;$("#bootstrapReadiness").className="error";}
 try{const d=await api("/api/auth/me");
  if(d.user&&["system_admin","hr_manager"].includes(d.user.role)&&!d.user.mfa_enabled){
   $("#mfaSetupPanel").hidden=false;$("#mfaVerifyPanel").hidden=true;$("#loginBox").hidden=true;$("#verifyPanel").hidden=true;$("#requestPanel").hidden=true;$("#staff").hidden=true;$("#bootstrapPanel").hidden=true;
   try{const mfa=await api("/api/admin/mfa/status");$("#mfaSetupStatus").textContent=mfa.encryption_configured?"فعّل تطبيق المصادقة ثم اضغط إنشاء مفتاح المصادقة.":"إعداد ADMIN_MFA_ENCRYPTION_KEY غير موجود في Cloudflare Preview؛ لا يمكن تفعيل MFA قبل إضافته.";
   }catch{$("#mfaSetupStatus").textContent="تعذر فحص إعداد MFA. تحقق من إعداد Worker.";}
   return;
  }
  $("#mfaSetupPanel").hidden=true;
  if(d.user){const p=await api("/api/auth/permissions");const grants=new Set(p.permissions||[]);const assignedRole=d.user.assigned_role_code||null;const effectiveRole=assignedRole||d.user.role;window.currentUserRole=effectiveRole;window.employeePermissions=grants;window.canWriteEmployees=effectiveRole==="system_admin"||grants.has("employees.write");window.canReadEmployees=effectiveRole==="system_admin"||grants.has("employees.read");window.canReadOrg=effectiveRole==="system_admin"||grants.has("org.read");const adminKeys=["stats.read","requests.read","audit.read","org.read","org.write","designs.read","designs.write","branding.write","users.read"];const hasAdminAccess=effectiveRole==="system_admin"||adminKeys.some(key=>grants.has(key));const hasHrAccess=effectiveRole==="system_admin"||grants.has("employees.read");const roleLabels={system_admin:"مسؤول النظام",hr_manager:"مدير الموارد البشرية",badge_operator:"مسؤول إصدار الباج"};const roleLabel=roleLabels[effectiveRole]||effectiveRole;$("#who").textContent=d.user.display_name+" – "+roleLabel;show("#staff");$("#loginBox").hidden=true;$("#verifyPanel").hidden=true;$("#bootstrapPanel").hidden=true;$("#staff").hidden=false;$("#hrPanel").hidden=!hasHrAccess;$("#adminPanel").hidden=!hasAdminAccess;if(effectiveRole==="system_admin"){initializeAdminPages(true,false);loadAdminNationalIdCaptureSetting();}else if(assignedRole){initializeAdminPages(hasAdminAccess,hasHrAccess);if(hasAdminAccess)applyDelegatedDashboardAccess(grants);if(hasHrAccess){const canWrite=grants.has("employees.write");["#addEmployee","#cancelEmployeeEdit","#excelFile","#confirmExcelImport","#cancelExcelImport","#downloadExcelTemplate"].forEach(sel=>{const node=$(sel);if(node)node.hidden=!canWrite;});const importSection=$("#importSection");if(importSection&&!canWrite)importSection.hidden=true;const employeeForm=$("#empNo")?.closest(".grid");if(employeeForm)employeeForm.hidden=!canWrite;}}else if(effectiveRole==="hr_manager"){initializeAdminPages(false,true);const canWrite=grants.has("employees.write");["#addEmployee","#cancelEmployeeEdit","#excelFile","#confirmExcelImport","#cancelExcelImport","#downloadExcelTemplate"].forEach(sel=>{const node=$(sel);if(node)node.hidden=!canWrite;});const importSection=$("#importSection");if(importSection&&!canWrite)importSection.hidden=true;const employeeForm=$("#empNo")?.closest(".grid");if(employeeForm)employeeForm.hidden=!canWrite;}return;}}catch(error){
  if(error?.status===401){
   $("#mfaSetupPanel").hidden=true;$("#mfaVerifyPanel").hidden=true;$("#loginBox").hidden=false;$("#verifyPanel").hidden=false;$("#requestPanel").hidden=true;$("#staff").hidden=true;
   return;
  }
  $("#loginBox").hidden=true;$("#verifyPanel").hidden=true;$("#requestPanel").hidden=true;$("#staff").hidden=true;
  const reason=error?.message==="network_error"?"تعذر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة.":
   error?.message==="request_timeout"?"استغرق الخادم وقتاً أطول من المتوقع. لم يتم تأكيد حالة تسجيل الدخول؛ أعد المحاولة.":
   "خدمة تسجيل الدخول غير متاحة مؤقتاً. لم يتم تسجيل خروجك تلقائياً؛ أعد المحاولة لاحقاً.";
  msg(reason+" لا تعِد إرسال أي طلب سابق قبل التحقق من حالته.",false);
  return;
 }
 $("#mfaSetupPanel").hidden=true;$("#mfaVerifyPanel").hidden=true;$("#loginBox").hidden=false;$("#verifyPanel").hidden=false;$("#requestPanel").hidden=true;$("#staff").hidden=true;
}
let liveOcrTimer=null,liveOcrActive=false,liveOcrBusy=false,liveOcrLastText="",liveOcrStarted=false,liveOcrCandidate="",liveOcrCandidateHits=0;
async function stopLiveOcr(){liveOcrActive=false;if(liveOcrTimer!==null){clearTimeout(liveOcrTimer);liveOcrTimer=null;}const status=$("#ocrLiveStatus");if(status&&status.textContent.includes("جارٍ"))status.textContent="التعرف التلقائي: متوقف";}
async function stopCamera(){await stopLiveOcr();if(cameraStream){cameraStream.getTracks().forEach(t=>t.stop());cameraStream=null;}["#idVideo","#portraitVideo"].forEach(s=>{const v=$(s);if(v)v.srcObject=null;});if(liveOcrBusy){const deadline=Date.now()+12000;while(liveOcrBusy&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,100));}}
document.addEventListener("visibilitychange",()=>{if(document.hidden){stopCamera();const status=$("#cameraStatus");if(status&&$("#idCamera")&&!$("#idCamera").hidden)status.textContent="توقفت الكاميرا عند مغادرة الصفحة؛ أعد تشغيلها.";$("#takeId").disabled=true;$("#takeIdInline").disabled=true;}});
$("#checkBadgeStatus").onclick=async()=>{
 const number=$("#badgeStatusNumber").value.trim().toUpperCase(), output=$("#badgeStatusResult");
 output.textContent="جارٍ التحقق…";
 try{
  const response=await fetch("/api/public/badge-status?number="+encodeURIComponent(number),{headers:{"Accept":"application/json"},cache:"no-store"});
  const data=await response.json();
  const labels={active:"الباج صالح وسليم.",lost:"الباج مفقود وموقوف.",damaged:"الباج تالف وموقوف.",replaced:"الباج مستبدل وغير صالح.",revoked:"تم إلغاء صلاحية الباج.",expired:"انتهت صلاحية الباج.",not_issued:"لم يتم إصدار الباج بعد.",not_found:"رقم الباج غير موجود.",inactive:"الباج غير فعال.",invalid_number:"صيغة رقم الباج غير صحيحة."};
  output.textContent=labels[data.status]||"تعذر التحقق من حالة الباج.";
  output.className=data.valid?"ok":"error";
  if(data.valid_until)output.textContent+=" تاريخ النفاذ: "+data.valid_until;
 }catch{output.textContent="تعذر الاتصال بخدمة التحقق.";output.className="error";}
};
async function startCamera(videoId){
 await stopCamera();
 if(!window.isSecureContext)throw new Error("يلزم فتح المنصة عبر HTTPS حتى يسمح المتصفح باستخدام الكاميرا.");
 if(!navigator.mediaDevices||typeof navigator.mediaDevices.getUserMedia!=="function")throw new Error("هذا المتصفح لا يتيح الكاميرا. حدّث Chrome أو افتح المنصة من متصفح حديث.");
 const v=$(videoId);
 const attempts=[
  {audio:false,video:{facingMode:{ideal:"environment"},width:{ideal:1920},height:{ideal:1080}}},
  {audio:false,video:{facingMode:"environment"}},
  {audio:false,video:true}
 ];
 let lastError=null;
 for(const constraints of attempts){
  try{cameraStream=await navigator.mediaDevices.getUserMedia(constraints);break;}
  catch(error){lastError=error;if(error?.name==="NotAllowedError"||error?.name==="SecurityError"||error?.name==="NotFoundError")break;}
 }
 if(!cameraStream){
  const reasons={NotAllowedError:"رفض المتصفح إذن الكاميرا. افتح إعدادات الموقع واسمح باستخدام الكاميرا ثم أعد المحاولة.",SecurityError:"المتصفح منع الوصول إلى الكاميرا لأسباب أمنية.",NotFoundError:"لم يتم العثور على كاميرا متاحة.",NotReadableError:"الكاميرا مستخدمة من تطبيق آخر. أغلق تطبيق الكاميرا وأعد المحاولة.",OverconstrainedError:"تعذر تشغيل الكاميرا بالمواصفات المطلوبة."};
  throw new Error(reasons[lastError?.name]||"تعذر الوصول إلى الكاميرا ("+(lastError?.name||"unknown")+").");
 }
 v.srcObject=cameraStream;
 v.muted=true;v.playsInline=true;
 await new Promise((resolve,reject)=>{
  if(v.readyState>=2&&v.videoWidth){resolve();return;}
  const timer=setTimeout(()=>reject(new Error("انتهت مهلة انتظار بث الكاميرا. أعد تشغيلها وتأكد من عدم حجب العدسة.")),10000);
  v.onloadedmetadata=()=>{clearTimeout(timer);resolve();};
  v.onerror=()=>{clearTimeout(timer);reject(new Error("تعذر عرض بث الكاميرا داخل الصفحة."));};
 });
 try{await v.play();}catch{throw new Error("تم فتح الكاميرا لكن المتصفح منع عرض الصورة. اضغط تشغيل الكاميرا مرة أخرى.");}
 if(!v.videoWidth)throw new Error("الكاميرا تعمل دون صورة قابلة للالتقاط. أعد المحاولة.");
 const track=cameraStream.getVideoTracks()[0];
 const settings=track?.getSettings?.()||{};
 const status=$("#cameraStatus");
 if(status)status.textContent=(settings.facingMode==="environment"?"الكاميرا الخلفية جاهزة":"الكاميرا جاهزة")+" · "+v.videoWidth+"×"+v.videoHeight;
 return true;
}
function snap(videoId,canvasId){
 const v=$(videoId),c=$(canvasId);if(!v.videoWidth)throw Error("الكاميرا غير جاهزة");
 c.width=v.videoWidth;c.height=v.videoHeight;c.getContext("2d").drawImage(v,0,0);
 return c;
}
async function evaluatePortraitQuality(image,width,height){
 const status=$("#portraitQualityStatus");
 if(width<480||height<480||width*height<500000)throw Error("الصورة منخفضة الدقة. استخدم صورة لا يقل ضلعها الأقصر عن 480 بكسل.");
 const sample=document.createElement("canvas");sample.width=160;sample.height=200;
 const context=sample.getContext("2d",{willReadFrequently:true});if(!context)throw Error("تعذر فحص جودة الصورة محلياً.");
 context.drawImage(image,0,0,160,200);
 const pixels=context.getImageData(0,0,160,200).data;
 let sum=0,sumSq=0;
 const gray=new Float32Array(160*200);
 for(let i=0,p=0;i<pixels.length;i+=4,p++){const value=(pixels[i]*299+pixels[i+1]*587+pixels[i+2]*114)/1000;gray[p]=value;sum+=value;sumSq+=value*value;}
 const count=gray.length,mean=sum/count,contrast=Math.sqrt(Math.max(0,sumSq/count-mean*mean));
 let edgeSum=0,edgeSq=0,edgeCount=0;
 for(let y=1;y<199;y++)for(let x=1;x<159;x++){const i=y*160+x;const lap=gray[i-160]+gray[i+160]+gray[i-1]+gray[i+1]-4*gray[i];edgeSum+=lap;edgeSq+=lap*lap;edgeCount++;}
 const blurVariance=Math.max(0,edgeSq/edgeCount-(edgeSum/edgeCount)**2);
 if(mean<38)throw Error("الصورة مظلمة جداً ولا تظهر ملامح الوجه. أعد التصوير بإضاءة أمامية.");
 if(mean>224)throw Error("الصورة شديدة السطوع. ابتعد عن الضوء المباشر وأعد التصوير.");
 if(contrast<18)throw Error("التباين ضعيف جداً. اختر خلفية وإضاءة أفضل.");
 if(blurVariance<8)throw Error("الصورة غير واضحة أو مهزوزة. ثبّت الهاتف وأعد التصوير.");
 let faceDetected=null;
 if("FaceDetector" in window){
  try{const detector=new FaceDetector({fastMode:true,maxDetectedFaces:3});const faces=await detector.detect(image);faceDetected=faces.length>0;if(!faceDetected)throw Error("لم يتم اكتشاف وجه في الصورة. يجب أن تكون صورة شخصية أمامية وواضحة.");}
  catch(error){if(error?.message?.includes("لم يتم اكتشاف وجه"))throw error;faceDetected=null;}
 }
 if(status)status.textContent="فحص الجودة: الدقة "+width+"×"+height+"، الإضاءة والتباين والحدة مقبولة مبدئياً. "+(faceDetected===true?"تم اكتشاف وجه.":"تعذر فحص وجود الوجه آلياً في هذا المتصفح؛ يلزم تأكيدك البصري.");
 return {width,height,mean,contrast,blurVariance,faceDetected,requiresManualConfirmation:faceDetected!==true};
}
function whitenUniformBackground(canvas){
 const ctx=canvas.getContext("2d",{willReadFrequently:true});
 if(!ctx)return {applied:false,reason:"canvas_unavailable"};
 const width=canvas.width,height=canvas.height,image=ctx.getImageData(0,0,width,height),data=image.data;
 const corners=[[0,0],[width-1,0],[0,height-1],[width-1,height-1]].map(([x,y])=>{
  const i=(y*width+x)*4;return [data[i],data[i+1],data[i+2]];
 });
 const distance=(i,color)=>Math.sqrt((data[i]-color[0])**2+(data[i+1]-color[1])**2+(data[i+2]-color[2])**2);
 const mask=new Uint8Array(width*height),queue=new Int32Array(width*height);let head=0,tail=0;
 const add=(x,y)=>{
  if(x<0||y<0||x>=width||y>=height)return;
  const p=y*width+x;if(mask[p])return;
  const i=p*4;
  const d0=distance(i,corners[0]),d1=distance(i,corners[1]),d2=distance(i,corners[2]),d3=distance(i,corners[3]);
  if(Math.min(d0,d1,d2,d3)>48)return;
  mask[p]=1;queue[tail++]=p;
 };
 for(let x=0;x<width;x++){add(x,0);add(x,height-1);}
 for(let y=1;y<height-1;y++){add(0,y);add(width-1,y);}
 while(head<tail){
  const p=queue[head++],x=p%width,y=(p/width)|0;
  add(x-1,y);add(x+1,y);add(x,y-1);add(x,y+1);
 }
 const ratio=tail/(width*height);
 if(ratio<0.08||ratio>0.78)return {applied:false,reason:"background_not_uniform",ratio};
 for(let p=0;p<width*height;p++)if(mask[p]){const i=p*4;data[i]=255;data[i+1]=255;data[i+2]=255;data[i+3]=255;}
 ctx.putImageData(image,0,0);
 return {applied:true,ratio};
}
async function drawPortraitPreview(source){
 const canvas=$("#portraitPreview"),ctx=canvas.getContext("2d");
 let image=source,bitmap=null;
 try{
  if(!(source instanceof HTMLCanvasElement)){
   if(!("createImageBitmap" in window)){canvas.hidden=true;return false;}
   bitmap=await createImageBitmap(source);image=bitmap;
  }
  const width=image.width||image.videoWidth,height=image.height||image.videoHeight;
  if(!width||!height)throw Error("تعذر قراءة أبعاد الصورة.");
  window.portraitQuality=await evaluatePortraitQuality(image,width,height);
  const targetRatio=4/5,sourceRatio=width/height;
  let sx=0,sy=0,sw=width,sh=height;
  if(sourceRatio>targetRatio){sw=height*targetRatio;sx=(width-sw)/2;}
  else{sh=width/targetRatio;sy=Math.max(0,Math.min(height-sh,(height-sh)*0.28));}
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,sx,sy,sw,sh,0,0,canvas.width,canvas.height);
  const background=whitenUniformBackground(canvas);
  canvas.hidden=false;portraitApproved=false;
  $("#approvePortrait").disabled=false;$("#rejectPortrait").disabled=false;
  $("#portraitApprovalStatus").textContent=background.applied?"تم القص ومحاولة جعل الخلفية بيضاء. راجع الحواف والملامح بعناية ثم اعتمد الصورة.":"تم القص إلى 4:5. لم تكن الخلفية متجانسة بما يكفي لإزالتها تلقائياً؛ ارفع صورة بخلفية فاتحة أو التقط صورة جديدة.";
  $("#portraitApprovalStatus").className="notice";
  return true;
 }finally{if(bitmap&&typeof bitmap.close==="function")bitmap.close();}
}
function clearPortraitPreview(){
 const canvas=$("#portraitPreview"),ctx=canvas.getContext("2d");
 ctx.clearRect(0,0,canvas.width,canvas.height);canvas.hidden=true;window.portraitQuality=null;const status=$("#portraitQualityStatus");if(status)status.textContent="سيتم فحص دقة الصورة والإضاءة والوضوح محلياً قبل الإرسال.";const confirm=$("#portraitFaceConfirm");if(confirm)confirm.checked=false;
}
let ocrWorkerPromise=null;
function normalizeOcrDigits(value){
 return String(value||"").replace(/[٠-٩]/g,c=>"٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[۰-۹]/g,c=>"۰۱۲۳۴۵۶۷۸۹".indexOf(c));
}
function cropIdCardRegion(source){
 const width=source.width||source.videoWidth,height=source.height||source.videoHeight;
 if(!width||!height)throw new Error("تعذر تحديد أبعاد صورة البطاقة.");
 const x=Math.round(width*.08),y=Math.round(height*.12);
 const cropWidth=Math.max(1,Math.round(width*.84)),cropHeight=Math.max(1,Math.round(height*.76));
 const canvas=document.createElement("canvas");
 canvas.width=cropWidth;canvas.height=cropHeight;
 canvas.getContext("2d",{willReadFrequently:true}).drawImage(source,x,y,cropWidth,cropHeight,0,0,cropWidth,cropHeight);
 return canvas;
}
function extractOcrName(text){
 const lines=String(text||"").split(/\r?\n/).map(line=>line.replace(/\s+/g," ").trim()).filter(Boolean);
 const label=/^(?:الاسم(?:\s+(?:الكامل|الثلاثي|الرباعي))?|full\s*name|name)\s*[:：\-]?\s*(.*)$/i;
 const clean=value=>String(value||"").replace(/[^ \u0600-\u06FF]/g," ").replace(/\s+/g," ").trim();
 for(let i=0;i<lines.length;i++){
  if(/اسم\s+(?:الأم|الام|الزوج|الزوجة)/.test(lines[i]))continue;
  const match=lines[i].match(label);
  if(!match)continue;
  const inline=clean(match[1]);
  if(inline.split(" ").filter(Boolean).length>=2)return inline;
  if(i+1<lines.length){
   const next=clean(lines[i+1]);
   if(next.split(" ").filter(Boolean).length>=2&&!/^(?:تاريخ|الجنسية|العنوان|محافظة|قضاء|ناحية)/.test(next))return next;
  }
 }
 return "";
}
function extractOcrNumberCandidates(text){
 const normalized=normalizeOcrDigits(text);
 return [...new Set((normalized.match(/(?:^|\D)(\d{8,20})(?=\D|$)/g)||[]).map(value=>value.replace(/\D/g,"")))];
}
function prepareOcrImage(source){
 const maxWidth=2400,scale=Math.min(1,maxWidth/source.width);
 const canvas=document.createElement("canvas");
 canvas.width=Math.max(1,Math.round(source.width*scale));canvas.height=Math.max(1,Math.round(source.height*scale));
 const ctx=canvas.getContext("2d",{willReadFrequently:true});
 ctx.drawImage(source,0,0,canvas.width,canvas.height);
 const image=ctx.getImageData(0,0,canvas.width,canvas.height),d=image.data;
 for(let i=0;i<d.length;i+=4){
  const gray=Math.min(255,Math.max(0,((d[i]*299+d[i+1]*587+d[i+2]*114)/1000-128)*1.35+128));
  d[i]=d[i+1]=d[i+2]=gray;
 }
 ctx.putImageData(image,0,0);
 return canvas;
}
async function getOcrWorker(Tesseract){
 if(ocrWorkerPromise)return ocrWorkerPromise;
 ocrWorkerPromise=(async()=>{
  if(typeof Tesseract.createWorker==="function"){
   const worker=await Tesseract.createWorker("ara+eng",1,{logger:m=>{
    if(m.status==="loading language traineddata")$("#ocrProgress").textContent="تحميل نموذج اللغة العربية والإنجليزية…";
    if(m.status==="recognizing text")$("#ocrProgress").textContent="قراءة النص: "+Math.round((m.progress||0)*100)+"٪";
   }});
   if(typeof worker.setParameters==="function") await worker.setParameters({tessedit_pageseg_mode:"6",preserve_interword_spaces:"1"});
   return worker;
  }
  return null;
 })().catch(error=>{ocrWorkerPromise=null;throw error;});
 return ocrWorkerPromise;
}
async function ocrCanvas(canvas){
 $("#ocrProgress").textContent="تهيئة محرك القراءة المحلي…";
 let Tesseract;
 try{Tesseract=await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js","Tesseract");}
 catch(firstError){
  try{Tesseract=await loadScript("https://unpkg.com/tesseract.js@5.1.1/dist/tesseract.min.js","Tesseract");}
  catch{throw new Error("تعذر تحميل محرك OCR. تحقق من الإنترنت ثم أعد المحاولة؛ الصورة لا تُرسل إلى الخادم.");}
 }
 const prepared=prepareOcrImage(cropIdCardRegion(canvas));
 let result;
 const worker=await getOcrWorker(Tesseract);
 if(worker)result=await worker.recognize(prepared);
 else result=await Tesseract.recognize(prepared,"ara+eng",{logger:m=>{if(m.status==="recognizing text")$("#ocrProgress").textContent="قراءة النص: "+Math.round((m.progress||0)*100)+"٪";}});
 const text=String(result?.data?.text||"").trim();
 $("#ocrText").value=text;
 // OCR suggestions are never treated as verified identity.
 const nameLine=extractOcrName(text);
 if(nameLine&&!$("#fullName").value.trim())$("#fullName").value=nameLine;
 const candidates=extractOcrNumberCandidates(text);
 if(candidates.length===1){
  if(!$("#nationalId").value.trim())$("#nationalId").value=candidates[0];
  $("#ocrProgress").textContent="تم استخراج رقم محتمل. راجعه يدوياً قبل التحقق.";
 }else if(candidates.length>1){
  $("#ocrProgress").textContent="تمت القراءة، لكن ظهرت عدة أرقام. أدخل الرقم الوطني الصحيح يدوياً.";
 }else{
  $("#ocrProgress").textContent=text?"تم استخراج النص دون تحديد رقم وطني موثوق. أدخل الرقم يدوياً.":"لم يتم استخراج نص واضح. حسّن الإضاءة وثبّت البطاقة ثم أعد الالتقاط.";
 }
 return text;
}
async function startLiveOcr(video){
 await stopLiveOcr();
 liveOcrActive=true;liveOcrLastText="";liveOcrStarted=false;liveOcrCandidate="";liveOcrCandidateHits=0;
 const status=$("#ocrLiveStatus");
 if(status)status.textContent="التعرف التلقائي: تهيئة محرك القراءة…";
 try{
  let Tesseract;
  try{Tesseract=await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js","Tesseract");}
  catch{Tesseract=await loadScript("https://unpkg.com/tesseract.js@5.1.1/dist/tesseract.min.js","Tesseract");}
  if(!liveOcrActive||!cameraStream)return;
  const worker=await getOcrWorker(Tesseract);
  if(!liveOcrActive||!cameraStream)return;
  liveOcrStarted=true;
  if(status)status.textContent="التعرف التلقائي: يعمل محلياً – ثبّت البطاقة بوضوح";
  const scan=async()=>{
   if(!liveOcrActive||!cameraStream||liveOcrBusy)return;
   liveOcrBusy=true;
   try{
    if(video.readyState>=2&&video.videoWidth>0){
     const frame=document.createElement("canvas");
     const scale=Math.min(1,1400/video.videoWidth);
     frame.width=Math.max(1,Math.round(video.videoWidth*scale));
     frame.height=Math.max(1,Math.round(video.videoHeight*scale));
     frame.getContext("2d",{willReadFrequently:true}).drawImage(video,0,0,frame.width,frame.height);
     const prepared=prepareOcrImage(cropIdCardRegion(frame));
     const result=await worker.recognize(prepared);
     if(!liveOcrActive||!cameraStream)return;
     const text=String(result?.data?.text||"").trim();
     const candidates=extractOcrNumberCandidates(text);
     const nameLine=extractOcrName(text);
     if(text&&text!==liveOcrLastText){
      liveOcrLastText=text;$("#ocrText").value=text;
      if(nameLine&&!$("#fullName").value.trim())$("#fullName").value=nameLine;
     }
     if(candidates.length===1){
      if(candidates[0]===liveOcrCandidate)liveOcrCandidateHits++;
      else{liveOcrCandidate=candidates[0];liveOcrCandidateHits=1;}
      if(liveOcrCandidateHits>=2){
       if(!$("#nationalId").value.trim())$("#nationalId").value=candidates[0];
       if(status)status.textContent="التعرف التلقائي: رُصد رقم متكرر في قراءتين. راجعه ثم التقط البطاقة لتثبيت القراءة.";
       await stopLiveOcr();
       return;
      }
      if(status)status.textContent="التعرف التلقائي: رُصد رقم محتمل؛ يجري التأكد من ثبات القراءة…";
     }else{
      liveOcrCandidate="";liveOcrCandidateHits=0;
      if(status)status.textContent=candidates.length>1?"التعرف التلقائي: رُصدت أرقام متعددة؛ حسّن وضع البطاقة أو أدخل الرقم يدوياً.":"التعرف التلقائي: جارٍ البحث عن النص والرقم…";
     }
    }
   }catch(error){
    if(status)status.textContent="التعرف التلقائي: تعذرت القراءة مؤقتاً؛ ثبّت البطاقة وحسّن الإضاءة.";
   }finally{
    liveOcrBusy=false;
    if(liveOcrActive&&cameraStream)liveOcrTimer=setTimeout(scan,1800);
   }
  };
  scan();
 }catch(error){
  liveOcrActive=false;
  if(status)status.textContent="التعرف التلقائي غير متاح: "+(error.message||"تعذر تحميل المحرك")+"؛ يمكنك الالتقاط اليدوي بعد تحميل المكتبة.";
 }
}
async function captureNationalCard(){
 const button=$("#takeId");
 try{
  const c=snap("#idVideo","#idCanvas");
  button.disabled=true;$("#takeIdInline").disabled=true;
  $("#ocrProgress").textContent="تم التقاط الصورة. يجري تحليلها محلياً…";
  await stopCamera();
  await ocrCanvas(c);
  idCaptured=true;
  msg("انتهت قراءة البطاقة محلياً. راجع الاسم والرقم الوطني وصححهما قبل التحقق.",true);
 }catch(e){idCaptured=false;$("#ocrProgress").textContent=e.message||"تعذرت قراءة البطاقة.";msg(e.message||"تعذرت قراءة البطاقة.");}
 finally{button.disabled=false;$("#takeIdInline").disabled=false;}
}
$("#captureId").onclick=async()=>{
 const panel=$("#idCamera");panel.hidden=false;
 $("#takeId").disabled=true;$("#takeIdInline").disabled=true;
 $("#cameraStatus").textContent="جارٍ طلب إذن الكاميرا…";
 try{await startCamera("#idVideo");$("#takeId").disabled=false;$("#takeIdInline").disabled=false;$("#ocrProgress").textContent="ضع البطاقة كاملة داخل الإطار وتجنب الانعكاس والظلال.";startLiveOcr($("#idVideo"));}
 catch(e){await stopCamera();panel.hidden=false;$("#cameraStatus").textContent="تعذر تشغيل الكاميرا";$("#ocrProgress").textContent=e.message;msg("تعذر تشغيل الكاميرا: "+e.message);}
};
$("#takeId").onclick=captureNationalCard;
$("#takeIdInline").onclick=captureNationalCard;
$("#closeIdCamera").onclick=async()=>{await stopCamera();$("#idCamera").hidden=true;$("#takeId").disabled=true;};

async function openEmployeeNotification(item){
 try{
  if(!verifiedToken)throw Error("أعد التحقق من هويتك لفتح الإشعار.");
  await api("/api/employee/notifications/read",{method:"POST",headers:{"Content-Type":"application/json","X-Employee-Verification":verifiedToken},body:JSON.stringify({notification_id:item.id})}).catch(()=>{});
  const data=await api("/api/employee/badge-status",{method:"GET",headers:{"X-Employee-Verification":verifiedToken}});
  const badge=data.badge,panel=$("#employeeBadgeStatusPanel"),body=$("#employeeBadgeStatusContent");
  panel.hidden=false;
  if(!badge)body.textContent="لا يوجد طلب باج مرتبط بهذا الحساب.";
  else{
   const states={pending:"قيد المراجعة",approved:"تمت الموافقة",rejected:"مرفوض",printed:"جاهز للاستلام"};
   const conditions={active:"فعال",damaged:"تالف",lost:"مفقود",replaced:"مستبدل"};
   body.innerHTML="<p><strong>حالة الطلب:</strong> "+esc(states[badge.status]||badge.status)+"</p>"+
    "<p><strong>رقم الباج:</strong> "+esc(badge.badge_number||"لم يصدر بعد")+"</p>"+
    "<p><strong>حالة الباج:</strong> "+esc(badge.revoked_at?"ملغى":conditions[badge.badge_condition]||"غير محددة")+"</p>"+
    "<p><strong>تاريخ الانتهاء:</strong> "+esc(badge.valid_until||"—")+"</p>"+
    (badge.renewal_of_request_id?"<p><strong>نوع الطلب:</strong> طلب تجديد بعد انتهاء الصلاحية</p>":"")+(badge.revocation_reason?"<p><strong>سبب الإلغاء:</strong> "+esc(badge.revocation_reason)+"</p>":"")+(badge.review_note?"<p><strong>ملاحظة الإدارة:</strong> "+esc(badge.review_note)+"</p>":"");
  }
  panel.scrollIntoView({behavior:"smooth",block:"start"});await loadEmployeeNotifications();
 }catch(error){msg("تعذر فتح الإشعار: "+error.message);}
}
async function loadEmployeeNotifications(){
 const list=$("#employeeNotificationList"),count=$("#employeeUnreadCount");
 if(!list||!verifiedToken)return;
 list.textContent="جارٍ تحميل الإشعارات…";
 try{
  const data=await api("/api/employee/notifications",{method:"GET",headers:{"X-Employee-Verification":verifiedToken}});
  count.textContent="إشعارات غير مقروءة: "+Number(data.unread_count||0);
  const rows=Array.isArray(data.notifications)?data.notifications:[];
  if(!rows.length){list.innerHTML="<p class='muted'>لا توجد إشعارات حتى الآن.</p>";return;}
  list.innerHTML=rows.map(item=>{
   const date=item.created_at?new Date(item.created_at.replace(" ","T")+"Z").toLocaleString("ar-IQ"):"";
   return "<article class='card notification-item' role='button' tabindex='0' data-notification-open='"+esc(item.id)+"' style='margin:8px 0;padding:12px;border-right:4px solid "+(item.read_at?"#cbd5e1":"#d8b34f")+";cursor:pointer'>"+
    "<div class='actions'><strong>"+esc(item.title)+"</strong><span class='muted'>"+(item.read_at?"مقروء":"جديد")+"</span></div>"+
    "<p>"+esc(item.body)+"</p><small class='muted'>"+esc(date)+"</small><p class='muted'>اضغط لفتح حالة الباج المرتبطة</p></article>";
  }).join("");
  list.querySelectorAll("[data-notification-open]").forEach(card=>{
   const item=rows.find(row=>row.id===card.dataset.notificationOpen);
   const activate=()=>item&&openEmployeeNotification(item);
   card.addEventListener("click",activate);
   card.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();activate();}});
  });
 }catch(error){list.textContent=error.message==="verification_expired"?"انتهت صلاحية التحقق. أعد التحقق من هويتك لعرض الإشعارات.":"تعذر تحميل الإشعارات: "+error.message;}
}
$("#refreshEmployeeNotifications")?.addEventListener("click",loadEmployeeNotifications);
$("#approvePortrait")?.addEventListener("click",()=>{
 if(!window.portraitFile||!window.portraitQuality){msg("اختر صورة صالحة أولاً.");return;}
 portraitApproved=true;$("#portraitApprovalStatus").textContent="اعتمدت الصورة. يمكنك الآن إرسال طلب الباج.";$("#portraitApprovalStatus").className="ok";
});
$("#rejectPortrait")?.addEventListener("click",()=>{
 portraitApproved=false;window.portraitFile=null;$("#portraitFile").value="";clearPortraitPreview();
 $("#portraitApprovalStatus").textContent="تم رفض الصورة. ارفع صورة جديدة أو التقط صورة أخرى.";$("#portraitApprovalStatus").className="notice";
});
async function loadIdentityCaptureSetting(){
 try{
  const data=await api("/api/public/identity-settings");nationalIdCaptureRequired=data.national_id_capture_required!==false;
  $("#idCaptureRequirementStatus").textContent=nationalIdCaptureRequired
   ?"التقاط البطاقة الوطنية مطلوب حالياً قبل التحقق."
   :"التقاط البطاقة الوطنية معطّل بقرار مسؤول النظام. يبقى إدخال الرقم الوطني ومطابقته مع سجل الموظفين إلزامياً.";
  $("#idCaptureRequirementStatus").className=nationalIdCaptureRequired?"notice":"muted";
  $("#idCaptureControls").hidden=!nationalIdCaptureRequired;
 }catch{nationalIdCaptureRequired=true;}
}
async function loadAdminNationalIdCaptureSetting(){
 try{
  const data=await api("/api/admin/settings");
  const setting=(data.settings||[]).find(row=>row.key==="national_id_capture_required");
  if(setting)$("#nationalIdCaptureEnabled").checked=setting.value!=="0";
 }catch(error){$("#nationalIdCaptureAdminStatus").textContent="تعذر تحميل إعداد البطاقة الوطنية: "+error.message;}
}
$("#saveNationalIdCaptureSetting")?.addEventListener("click",async()=>{
 const button=$("#saveNationalIdCaptureSetting"),enabled=$("#nationalIdCaptureEnabled").checked;button.disabled=true;
 try{
  const data=await api("/api/admin/settings/national-id-capture",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({enabled})});
  $("#nationalIdCaptureAdminStatus").textContent=data.enabled?"تم تفعيل طلب التقاط البطاقة الوطنية.":"تم تعطيل طلب التقاط البطاقة الوطنية؛ بقي التحقق بالرقم الوطني إلزامياً.";
  $("#nationalIdCaptureAdminStatus").className="ok";
 }catch(error){$("#nationalIdCaptureAdminStatus").textContent=error.message;$("#nationalIdCaptureAdminStatus").className="error";}
 finally{button.disabled=false;}
});
loadIdentityCaptureSetting();


$("#verify").onclick=async()=>{try{
 const full_name=$("#fullName").value.trim(),national_id=$("#nationalId").value.trim();
 if(nationalIdCaptureRequired&&!idCaptured)throw Error("يجب التقاط صورة البطاقة الوطنية مباشرة بالكاميرا أولاً.");
 if(!full_name||!national_id)throw Error("أدخل الاسم والرقم الوطني بعد مراجعة قراءة البطاقة.");
 const d=await api("/api/employee/verify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({full_name,national_id})});
 verifiedToken=d.verification_token;window.badgeVerificationToken=verifiedToken;$("#verifiedName").textContent=d.employee.full_name+" – "+d.employee.employee_number;
 const workflow=d.workflow||{};
 $("#newBadgeRequestForm").hidden=!!(workflow.pending_request||workflow.active_badge);
 $("#employeeWorkflowStatus").textContent=workflow.pending_request
  ?"لديك طلب باج قيد المراجعة. ستظهر هنا قرارات الإدارة فور تسجيلها."
  :workflow.active_badge
   ?"لديك باج معتمد وفعال. ستظهر هنا إشعارات جاهزية الاستلام وأي تحديثات لاحقة."
   :"لا يوجد طلب معلق أو باج فعال. يمكنك تقديم طلب إصدار باج جديد.";
 await loadEmployeeNotifications();
 if("Notification" in window&&Notification.permission==="granted"){
  if(!pushModulePromise)pushModulePromise=import("/push.js");
  pushModulePromise.then(()=>window.BadgePush?.refresh(verifiedToken)).catch(()=>{});
 }
 $("#requestPanel").hidden=false;$("#verifyPanel").hidden=true;msg("تمت مطابقة بياناتك مع سجل الموظفين. أكمل الصورة الشخصية.",true);
 }catch(e){
  msg(e.message);
 }};
$("#enablePush").onclick=async()=>{
 const button=$("#enablePush"),status=$("#pushStatus");
 try{
  if(!pushModulePromise)pushModulePromise=import("/push.js");
  await pushModulePromise;
  if(!window.BadgePush)throw Error("مكوّن إشعارات الهاتف لم يكتمل تحميله.");
  button.disabled=true;status.textContent="جارٍ تفعيل الإشعارات وربط الهاتف…";
  await window.BadgePush.enable(verifiedToken);
  button.textContent="تم تفعيل إشعارات هذا الهاتف";
  $("#disablePush").hidden=false;
  status.textContent="سيصلك تنبيه عند استلام طلب الباج أو الموافقة عليه أو رفضه أو جاهزيته للاستلام.";
  status.className="ok";
 }catch(error){status.textContent=error.message||"تعذر تفعيل الإشعارات.";status.className="error";button.disabled=false;}
};
$("#testPush").onclick=async()=>{
 const button=$("#testPush"),status=$("#pushStatus");
 try{
  if(!verifiedToken)throw Error("أعد التحقق من بيانات الموظف قبل الاختبار.");
  button.disabled=true;status.textContent="جارٍ إرسال إشعار تجريبي إلى هذا الهاتف…";
  const result=await api("/api/employee/push/test",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({verification_token:verifiedToken})});
  status.textContent="أرسل الخادم الإشعار إلى Firebase بنجاح. تحقق من ظهور التنبيه على الجهاز.";
  status.className="ok";
 }catch(error){status.textContent=error.message||"فشل اختبار Firebase.";status.className="error";}
 finally{button.disabled=false;}
};
$("#rotatePushKeys").onclick=async()=>{
 const button=$("#rotatePushKeys"),status=$("#pushKeyRotationStatus");
 if(!await adminDialog({title:"تأكيد تدوير مفاتيح Firebase",message:"سيتم إعادة تشفير دفعة لا تتجاوز 50 رمز إشعار في قاعدة Preview. تأكد أنك أضفت المفتاحين V1 وV2 إلى بيئة Preview.",mode:"confirm"}))return;
 try{
  button.disabled=true;status.textContent="جارٍ ترحيل دفعة مفاتيح…";
  const result=await api("/api/admin/security/push-token-rotation",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
  status.textContent="تم ترحيل "+result.migrated+" رمز. المتبقي: "+result.remaining+". "+(result.complete?"اكتمل ترحيل السجلات؛ لا تغيّر المفتاح النشط قبل التحقق من الإرسال.":"أعد تشغيل العملية لترحيل الدفعة التالية.");
  status.className=result.failed?"error":"ok";
 }catch(error){status.textContent=error.message||"تعذر ترحيل مفاتيح الإشعارات.";status.className="error";}
 finally{button.disabled=false;}
};
$("#disablePush").onclick=async()=>{
 const button=$("#disablePush"),enableButton=$("#enablePush"),status=$("#pushStatus");
 try{
  button.disabled=true;status.textContent="جارٍ إيقاف إشعارات هذا الهاتف…";
  if(!pushModulePromise)pushModulePromise=import("/push.js");
  await pushModulePromise;
  await window.BadgePush.disable(verifiedToken);
  button.hidden=true;button.disabled=false;$("#testPush").hidden=true;enableButton.hidden=false;enableButton.disabled=false;
  enableButton.textContent="تفعيل إشعارات الهاتف مجاناً";
  status.textContent="تم إيقاف إشعارات هذا الجهاز.";
  status.className="ok";
 }catch(error){status.textContent=error.message||"تعذر إيقاف الإشعارات.";status.className="error";button.disabled=false;}
};
let deferredInstallPrompt=null;
window.addEventListener("beforeinstallprompt",event=>{
 event.preventDefault();
 deferredInstallPrompt=event;
 const button=$("#installApp");
 if(button)button.hidden=false;
});
window.addEventListener("appinstalled",()=>{
 deferredInstallPrompt=null;
 const button=$("#installApp");
 if(button)button.hidden=true;
});
$("#installApp").onclick=async()=>{
 const button=$("#installApp");
 if(!deferredInstallPrompt){msg("التثبيت غير متاح حالياً. استخدم قائمة المتصفح ثم اختر إضافة إلى الشاشة الرئيسية.");return;}
 const promptEvent=deferredInstallPrompt;
 deferredInstallPrompt=null;
 try{
  await Reflect.apply(promptEvent.prompt,promptEvent,[]);
  const choice=await promptEvent.userChoice;
  // The browser consumes this prompt event even when the visitor dismisses it.
  button.hidden=true;
  if(choice?.outcome!=="accepted")msg("لم يتم التثبيت. يمكنك المحاولة لاحقاً عند ظهور خيار التثبيت مجدداً أو استخدام قائمة المتصفح.");
 }catch(error){msg("تعذر فتح نافذة التثبيت: "+(error.message||"خطأ غير معروف"));}
};
let nfcReader=null,nfcAbortController=null;
$("#startNfcRead").onclick=async()=>{
 const status=$("#nfcStatus"),start=$("#startNfcRead"),stop=$("#stopNfcRead");
 if(!("NDEFReader" in window)){status.textContent="هذا المتصفح لا يدعم Web NFC. جرّب Chrome على Android مع تفعيل NFC؛ وحتى عند توفره لا يستطيع هذا الفحص قراءة بيانات الشريحة الوطنية المحمية أو إرسال APDU.";return;}
 if(!window.isSecureContext){status.textContent="يلزم HTTPS لتشغيل NFC.";return;}
 try{
  nfcAbortController=new AbortController();nfcReader=new NDEFReader();
  nfcReader.onreading=event=>{
   const records=[];
   for(const record of event.message.records){
    if(record.recordType==="text"){
     try{const decoder=new TextDecoder(record.encoding||"utf-8");records.push(decoder.decode(record.data));}catch{}
    }else records.push("[سجل NFC من النوع: "+record.recordType+"]");
   }
   const text=records.join("\n").slice(0,4000);
   if(text){$("#ocrText").value=($("#ocrText").value+"\n"+text).trim();status.textContent="تمت قراءة سجل NDEF عام. راجع النص يدوياً؛ لم يتم إثبات هوية حامل البطاقة.";}
   else status.textContent="تم اكتشاف وسم NFC لكنه لا يحتوي سجلات نصية قابلة للعرض.";
  };
  nfcReader.onreadingerror=()=>{status.textContent="تعذر قراءة سجل NDEF. قد تكون الشريحة محمية أو تستخدم بروتوكولاً غير مدعوم في Web NFC.";};
  await nfcReader.scan({signal:nfcAbortController.signal});
  start.disabled=true;stop.disabled=false;
  status.textContent="قرّب البطاقة من ظهر الهاتف. هذا الفحص ينتظر NDEF فقط ولا ينفذ أوامر الشريحة الوطنية.";
 }catch(error){status.textContent=error?.name==="NotAllowedError"?"رفض المستخدم إذن NFC.":error?.name==="NotSupportedError"?"NFC غير متاح في هذا الجهاز.":"تعذر بدء NFC: "+(error?.message||"خطأ غير معروف");}
};
$("#stopNfcRead").onclick=()=>{nfcAbortController?.abort();nfcAbortController=null;nfcReader=null;$("#startNfcRead").disabled=false;$("#stopNfcRead").disabled=true;$("#nfcStatus").textContent="تم إيقاف فحص NFC.";};
$("#cameraPortrait").onclick=async()=>{try{await startCamera("#portraitVideo");$("#portraitCamera").hidden=false;}catch(e){msg("تعذر تشغيل الكاميرا: "+e.message)}};
$("#takePortrait").onclick=async()=>{try{const c=snap("#portraitVideo","#portraitCanvas");await stopCamera();$("#portraitCamera").hidden=true;c.toBlob(async b=>{if(!b){msg("تعذر تجهيز الصورة");return;}try{window.portraitFile=new File([b],"portrait.jpg",{type:"image/jpeg"});await drawPortraitPreview(c);}catch(e){window.portraitFile=null;clearPortraitPreview();msg(e.message);}},"image/jpeg",.88);}catch(e){msg(e.message)}};
$("#portraitFile").onchange=async e=>{const f=e.target.files?.[0];if(!f)return;if(!["image/jpeg","image/png","image/webp"].includes(f.type)||f.size<1||f.size>5*1024*1024){e.target.value="";window.portraitFile=null;clearPortraitPreview();msg("اختر صورة JPEG أو PNG أو WebP لا تتجاوز 5 ميغابايت.");return;}try{const previewed=await drawPortraitPreview(f);window.portraitFile=f;if(!previewed)msg("تم اختيار الصورة. المعاينة غير مدعومة في هذا المتصفح.",true);}catch(error){e.target.value="";window.portraitFile=null;clearPortraitPreview();msg("تعذر معاينة الصورة: "+error.message);}};
async function processImageInWorker(file,maxSide,quality) {
 if(!("Worker" in window)||!("createImageBitmap" in window)||!("OffscreenCanvas" in window))return null;
 return new Promise(resolve=>{
  let worker;
  try{worker=new Worker("/image-worker.js");}catch{return resolve(null);}
  const timer=setTimeout(()=>{worker.terminate();resolve(null);},30000);
  worker.onmessage=event=>{
   clearTimeout(timer);worker.terminate();
   if(event.data&&event.data.ok&&event.data.blob)resolve(event.data.blob);
   else resolve(null);
  };
  worker.onerror=()=>{clearTimeout(timer);worker.terminate();resolve(null);};
  worker.postMessage({file,maxSide,quality});
 });
}
async function sanitizePortrait(file) {
 if(!file||!file.type.startsWith("image/"))throw Error("اختر ملف صورة صالحاً.");
 if(file.size>15*1024*1024)throw Error("حجم الصورة الأصلية أكبر من 15 ميغابايت.");
 const memory=Number(navigator.deviceMemory)||4,cores=Number(navigator.hardwareConcurrency)||4;
 const constrained=memory<=2||cores<=2||(navigator.connection&&navigator.connection.saveData);
 const maxSide=constrained?1100:1500,quality=constrained?0.78:0.84;
 let blob=await processImageInWorker(file,maxSide,quality);
 if(!blob){
  const bitmap=await createImageBitmap(file);
  try{
   const scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height));
   const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw Error("المتصفح لا يدعم معالجة الصور.");
   ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("تعذر تجهيز الصورة")),"image/jpeg",quality));
  }finally{bitmap.close();}
 }
 const bitmap=await createImageBitmap(blob);
 try{
  const targetWidth=640,targetHeight=800,targetRatio=targetWidth/targetHeight,ratio=bitmap.width/bitmap.height;
  let sx=0,sy=0,sw=bitmap.width,sh=bitmap.height;
  if(ratio>targetRatio){sw=bitmap.height*targetRatio;sx=(bitmap.width-sw)/2;}
  else{sh=bitmap.width/targetRatio;sy=Math.max(0,Math.min(bitmap.height-sh,(bitmap.height-sh)*0.28));}
  const output=document.createElement("canvas");output.width=targetWidth;output.height=targetHeight;
  const ctx=output.getContext("2d",{alpha:false});if(!ctx)throw Error("تعذر إنشاء صورة الباج.");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,targetWidth,targetHeight);ctx.drawImage(bitmap,sx,sy,sw,sh,0,0,targetWidth,targetHeight);
  whitenUniformBackground(output);
  blob=await new Promise((resolve,reject)=>output.toBlob(b=>b?resolve(b):reject(new Error("تعذر حفظ الصورة المعدلة")),"image/jpeg",quality));
 }finally{bitmap.close();}
 if(blob.size>5*1024*1024)throw Error("حجم الصورة بعد المعالجة أكبر من الحد المسموح.");
 return new File([blob],"employee-portrait.jpg",{type:"image/jpeg"});
}
$("#submitRequest").onclick=async()=>{const btn=$("#submitRequest");try{if(!verifiedToken||!window.portraitFile)throw Error("يجب التحقق واختيار الصورة الشخصية أولاً.");if(!portraitApproved)throw Error("راجع الصورة واضغط اعتماد الصورة الشخصية قبل إرسال الطلب.");if(!window.portraitQuality)throw Error("تعذر فحص جودة الصورة. أعد اختيار الصورة أو التقطها من الكاميرا.");if(window.portraitQuality?.requiresManualConfirmation&&!$("#portraitFaceConfirm").checked)throw Error("أكد يدوياً أن الوجه واضح والملامح ظاهرة قبل إرسال الصورة.");btn.disabled=true;btn.textContent="جارٍ تجهيز الصورة وإرسال الطلب…";const cleanPhoto=await sanitizePortrait(window.portraitFile);const phone=$("#requestPhone").value.trim();if(!/^((07[0-9]{9})|(\+9647[0-9]{9})|(009647[0-9]{9}))$/.test(phone.replace(/[\s().-]/g,"")))throw Error("أدخل رقم هاتف عراقي صحيحاً.");const form=new FormData();form.append("verification_token",verifiedToken);form.append("portrait",cleanPhoto);form.append("phone_number",phone);await api("/api/employee/request",{method:"POST",body:form});verifiedToken=null;window.portraitFile=null;clearPortraitPreview();$("#portraitFile").value="";$("#requestPanel").hidden=true;$("#verifyPanel").hidden=false;idCaptured=false;msg("تم إرسال طلبك بنجاح، وهو بانتظار اعتماد الإدارة.",true);}catch(e){const errors={request_already_pending:"لديك طلب باج قيد المراجعة بالفعل. لا يمكن إرسال طلب آخر حتى يُحسم الطلب الحالي.",active_badge_already_exists:"لديك باج فعال حالياً. لا يمكن إصدار باج جديد. استخدم إجراء الاستبدال بعد تسجيل الباج تالفاً أو مفقوداً.",employee_already_has_active_badge:"يوجد باج فعال لهذا الموظف بالفعل. يجب معالجة حالة الباج الحالي أولاً."};if(["request_already_pending","active_badge_already_exists","employee_already_has_active_badge"].includes(e.message)){verifiedToken=null;window.badgeVerificationToken=null;window.portraitFile=null;clearPortraitPreview();$("#portraitFile").value="";$("#requestPanel").hidden=true;$("#verifyPanel").hidden=false;}msg(errors[e.message]||e.message)}finally{btn.disabled=false;btn.textContent="إرسال الطلب إلى الإدارة";}};
$("#bootstrapAdmin").onclick=async()=>{
 const button=$("#bootstrapAdmin"),output=$("#bootstrapResult");
 const username=$("#firstAdminUser").value.trim(),displayName=$("#firstAdminName").value.trim(),password=$("#firstAdminPass").value,secret=$("#bootstrapSecret").value;
 output.textContent="";output.className="muted";
 if(!/^[a-zA-Z0-9._-]{4,40}$/.test(username)){output.textContent="اسم المستخدم يجب أن يتكون من 4 إلى 40 حرفاً إنجليزياً أو رقماً أو (._-).";output.className="error";return;}
 if(displayName.length<3||displayName.length>120){output.textContent="أدخل اسماً ظاهراً من 3 إلى 120 حرفاً.";output.className="error";return;}
 if(password.length<14||password.length>256){output.textContent="كلمة المرور يجب أن تكون بين 14 و256 حرفاً.";output.className="error";return;}
 if(secret.length<32){output.textContent="سر التهيئة يجب أن يكون 32 حرفاً على الأقل. لا ترسله لأي شخص.";output.className="error";return;}
 button.disabled=true;button.textContent="جارٍ إنشاء الحساب…";output.textContent="يتم الاتصال بالخادم والتحقق من بيانات التهيئة.";
 try{
  const result=await api("/api/setup/bootstrap",{method:"POST",headers:{"Content-Type":"application/json","X-Bootstrap-Secret":secret},body:JSON.stringify({username,display_name:displayName,password})});
  if(!result.created)throw new Error("unexpected_response");
  output.textContent="تم إنشاء مسؤول النظام بنجاح. يمكنك الآن تسجيل الدخول.";
  output.className="ok";$("#bootstrapSecret").value="";$("#firstAdminPass").value="";
  await refreshAuth();
 }catch(error){
  const messages={
   unauthorized:"سر التهيئة لا يطابق BOOTSTRAP_SECRET في بيئة Worker الحالية. يجب أن يتطابق السر مع البيئة التي فتحتها: Preview أو Production.",
   bootstrap_already_used:"التهيئة مستخدمة بالفعل أو يوجد حساب في قاعدة البيانات المرتبطة بهذا النشر.",
   bootstrap_failed:"تعذر إكمال معاملة إنشاء المسؤول في قاعدة البيانات. لم نعد المحاولة تلقائياً؛ راجع سجل Worker باستخدام رقم التتبع الظاهر.",

   invalid_admin_fields:"بيانات الحساب غير مطابقة للشروط.",
   server_not_configured:"إعداد BOOTSTRAP_SECRET غير موجود أو أقصر من 32 حرفاً في Worker الحالي.",
   identity_verification_not_configured:"لم يتم إعداد NATIONAL_ID_PEPPER. يلزم هذا السر لمطابقة هوية الموظفين، وليس لإنشاء مسؤول النظام أو تسجيل دخوله.",
   private_storage_not_configured:"ربط BABYLON_HEALTH_FILES مطلوب لرفع الصور والتصاميم، وليس لإنشاء مسؤول النظام.",
   database_schema_not_ready:"قاعدة D1 غير مهيأة بالكامل. طبّق جميع ملفات migrations بالترتيب ثم أعد تحميل الصفحة.",
   origin_not_allowed:"رفض الخادم مصدر الطلب. أعد فتح المنصة من عنوانها الرسمي.",
   network_error:"تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.",
   request_timeout:"لم يستجب الخادم خلال 20 ثانية. افحص حالة التهيئة قبل إعادة المحاولة.",
   non_json_response:"الخادم لم يُرجع JSON؛ قد تكون هناك مشكلة نشر أو خطأ داخلي في Worker.",
   invalid_json_response:"أعاد الخادم استجابة JSON غير مكتملة."
  };
  const detail=messages[error.message]||(/^http_\d+$/.test(error.message)?("استجاب الخادم برمز "+error.message.slice(5)+". راجع سجلات Worker لمعرفة السبب."):("فشل إنشاء الحساب: "+error.message));
  const trace=error.requestId?" رقم التتبع: "+error.requestId:"";
  output.textContent=detail+trace;output.className="error";msg(detail+trace);
 }finally{button.disabled=false;button.textContent="إنشاء مسؤول النظام الأول";}
};
$("#beginMfaSetup").onclick=async()=>{
 const button=$("#beginMfaSetup"),status=$("#mfaSetupStatus");
 try{
  button.disabled=true;status.textContent="جارٍ إنشاء مفتاح مصادقة مشفر…";
  const result=await api("/api/admin/mfa/enroll",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
  $("#mfaSecret").value=result.secret;$("#mfaOtpAuth").value=result.otpauth_url;$("#mfaRecoveryCodes").value=(result.recovery_codes||[]).join("\\n");$("#mfaRecoverySaved").checked=false;$("#mfaEnrollDetails").hidden=false;
  status.textContent="أضف الحساب إلى تطبيق المصادقة باستخدام المفتاح أعلاه، ثم أدخل الرمز الحالي لتأكيد التفعيل. احفظ المفتاح في مكان آمن.";
 }catch(error){status.textContent=error.message==="admin_mfa_encryption_not_configured"?"أضف ADMIN_MFA_ENCRYPTION_KEY كـ Secret في Cloudflare Preview ثم أعد المحاولة.":error.message||"تعذر إنشاء مفتاح MFA.";}
 finally{button.disabled=false;}
};
$("#copyMfaRecoveryCodes").onclick=async()=>{
 const text=$("#mfaRecoveryCodes").value;
 try{await navigator.clipboard.writeText(text);$("#mfaSetupStatus").textContent="تم نسخ رموز الاسترداد. احفظها في مدير كلمات مرور آمن.";}
 catch{$("#mfaSetupStatus").textContent="تعذر النسخ التلقائي. حدد النص وانسخه يدوياً إلى مكان آمن.";}
};
$("#confirmMfa").onclick=async()=>{
 const button=$("#confirmMfa"),status=$("#mfaSetupStatus"),code=$("#mfaSetupCode").value.trim();
 if(!$("#mfaRecoverySaved").checked){status.textContent="احفظ رموز الاسترداد أولاً ثم أكد ذلك قبل إكمال التفعيل.";status.className="error";return;}
 try{
  button.disabled=true;status.textContent="جارٍ التحقق من رمز المصادقة…";
  await api("/api/admin/mfa/confirm",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code})});
  $("#mfaSecret").value="";$("#mfaOtpAuth").value="";$("#mfaSetupCode").value="";$("#mfaEnrollDetails").hidden=true;
  status.textContent="تم تفعيل المصادقة الثنائية. سيُطلب الرمز في كل تسجيل دخول جديد.";
  status.className="ok";await refreshAuth();
 }catch(error){status.textContent=error.message==="invalid_mfa_code"?"الرمز غير صحيح أو انتهت صلاحيته. أدخل الرمز الحالي من التطبيق.":error.message||"تعذر تفعيل MFA.";status.className="error";}
 finally{button.disabled=false;}
};
$("#verifyMfaLogin").onclick=async()=>{
 const button=$("#verifyMfaLogin"),status=$("#mfaLoginStatus"),code=$("#mfaLoginCode").value.trim();
 try{
  if(!window.mfaChallengeToken)throw Error("انتهت جلسة التحقق. أعد تسجيل الدخول.");
  button.disabled=true;status.textContent="جارٍ التحقق من الرمز…";
  await api("/api/auth/mfa/verify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({challenge_token:window.mfaChallengeToken,code})});
  window.mfaChallengeToken=null;$("#mfaLoginCode").value="";$("#mfaVerifyPanel").hidden=true;
  msg("تم التحقق بخطوتين وتسجيل الدخول.",true);await refreshAuth();
 }catch(error){status.textContent=error.message==="invalid_mfa_code"?"رمز المصادقة غير صحيح. حاول مجدداً.":error.message==="mfa_challenge_expired"?"انتهت صلاحية طلب المصادقة. أعد تسجيل الدخول.":error.message||"تعذر التحقق من MFA.";status.className="error";}
 finally{button.disabled=false;}
};
$("#login").onclick=async()=>{
 const button=$("#login"),name=$("#username").value.trim(),secret=$("#password").value;
 if(!name||!secret){msg("أدخل اسم المستخدم وكلمة المرور أولاً.");(!name?$("#username"):$("#password")).focus();return;}
 setButtonBusy(button,true,"جارٍ التحقق…");
 try{
  const result=await api("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:name,password:secret})});
  $("#password").value="";
  if(result.mfa_required){
   window.mfaChallengeToken=result.challenge_token;$("#loginBox").hidden=true;$("#mfaVerifyPanel").hidden=false;$("#mfaLoginCode").value="";$("#mfaLoginCode").focus();$("#mfaLoginStatus").textContent="تم التحقق من كلمة المرور. أكمل رمز المصادقة للدخول.";
   return;
  }
  msg("تم تسجيل الدخول. إذا كان هذا حساباً إدارياً، فعّل المصادقة الثنائية أولاً.",true);
  await refreshAuth();
 }catch(e){
  msg(e.message==="network_error"?"تعذر الاتصال بالخادم. لم يتم تأكيد تسجيل الدخول؛ تحقق من الاتصال ثم أعد المحاولة.":e.message==="request_timeout"?"انتهت مهلة تسجيل الدخول. تحقق من حالة الجلسة قبل إعادة المحاولة.":"تعذر تسجيل الدخول. تحقق من البيانات أو صلاحية الحساب.");
 }finally{setButtonBusy(button,false);}
};
$("#logout").onclick=async()=>{await api("/api/auth/logout",{method:"POST"});await refreshAuth();};
function clearEmployeeForm(){["#empNo","#empName","#empNational","#empTitle","#empPhone"].forEach(s=>$(s).value="");$("#empUnit").value="";$("#empUnit").disabled=false;$("#employeeEditId").value="";$("#addEmployee").textContent="إضافة موظف";$("#cancelEmployeeEdit").hidden=true;}
$("#cancelEmployeeEdit").onclick=clearEmployeeForm;
$("#addEmployee").onclick=async()=>{try{
 const id=$("#employeeEditId").value;
 const candidate=inspectEmployeeImportRows([{line:1,employee_number:$("#empNo").value,full_name:$("#empName").value,national_id:$("#empNational").value,phone_number:$("#empPhone").value,job_title:$("#empTitle").value,org_unit_path:"manual"}])[0];
 if(!candidate.valid)throw Error(candidate.error);
 const current=window.employeeCache||[];
 if(!id&&current.some(item=>normalizeEmployeeNumberKey(item.employee_number)===normalizeEmployeeNumberKey(candidate.employee_number)))throw Error("الرقم الوظيفي موجود مسبقاً في سجل الموظفين.");
 let reason="";
 if(id){
  reason=await adminDialog({title:"سبب تعديل بيانات الموظف",message:"سجّل سبب التعديل الإداري. لا يمكن تغيير الرقم الوظيفي أو الهوية الوطنية من هذا النموذج؛ يتطلب ذلك طلب تحقق واعتماداً منفصلاً.",mode:"text"});
  if(!reason)return;
 }
 const payload={employee_number:candidate.employee_number,full_name:candidate.full_name,national_id:candidate.national_id,phone_number:candidate.phone_number,job_title:$("#empTitle").value,org_unit_id:$("#empUnit").value||null,reason};
 await api(id?"/api/hr/employees/"+id:"/api/hr/employees",{method:id?"PUT":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
 msg(id?"تم تحديث بيانات الموظف.":"تمت إضافة الموظف إلى السجل.",true);clearEmployeeForm();loadEmployees();
 }catch(e){const messages={identity_change_requires_verified_approval:"تغيير الرقم الوظيفي أو الهوية الوطنية يتطلب طلب تحقق وموافقة مسؤول النظام.",employee_unit_change_requires_move_endpoint:"تغيير الوحدة يجب أن يتم من إجراء النقل حتى يُحفظ التاريخ."};msg("تعذر حفظ بيانات الموظف: "+(messages[e.message]||e.message))}};

function orgKindLabel(kind){return ({sector:"قطاع",division:"شعبة",center:"مركز صحي",unit:"وحدة"})[kind]||kind;}
function refreshOrgParentOptions(){
 const kind=$("#orgKind")?.value,allowed={sector:[],division:["sector"],center:["division","sector"],unit:["center"]};
 const currentId=$("#orgEditId")?.value||"",units=window.orgUnitCache||[];
 const byId=Object.fromEntries(units.map(x=>[x.id,x]));
 const label=x=>{let parts=[x.name],p=byId[x.parent_id],n=0;while(p&&n++<4){parts.unshift(p.name);p=byId[p.parent_id];}return parts.join(" / ")+" ("+orgKindLabel(x.kind)+")";};
 const choices=units.filter(x=>allowed[kind]?.includes(x.kind)&&x.id!==currentId);
 $("#parentUnit").innerHTML="<option value=\"\">بدون</option>"+choices.map(x=>"<option value=\""+esc(x.id)+"\">"+esc(label(x))+"</option>").join("");
 if(kind==="sector")$("#parentUnit").value="";
}
function renderOrgRows(){
 const units=window.orgUnitCache||[],byId=Object.fromEntries(units.map(x=>[x.id,x]));
 const q=($("#orgSearch")?.value||"").trim().toLocaleLowerCase();
 const rows=units.filter(x=>[x.name,x.kind,byId[x.parent_id]?.name].some(v=>String(v||"").toLocaleLowerCase().includes(q)));
 $("#orgRows").innerHTML=rows.length?rows.map(x=>"<tr><td>"+esc(x.name)+"</td><td>"+esc(orgKindLabel(x.kind))+"</td><td>"+esc(byId[x.parent_id]?.name||"—")+"</td><td>فعال</td><td><button data-org-edit='"+esc(x.id)+"'>تعديل</button> <button class='secondary' data-org-disable='"+esc(x.id)+"'>إيقاف</button></td></tr>").join(""):"<tr><td colspan='5'>لا توجد وحدات مطابقة.</td></tr>";
 $("#orgRows").querySelectorAll("[data-org-edit]").forEach(b=>b.onclick=()=>{
  const x=units.find(y=>y.id===b.dataset.orgEdit);if(!x)return;
  $("#orgEditId").value=x.id;$("#orgName").value=x.name;$("#orgKind").value=x.kind;$("#orgKind").disabled=true;
  refreshOrgParentOptions();$("#parentUnit").value=x.parent_id||"";$("#addOrgUnit").textContent="حفظ تعديل الوحدة";$("#cancelOrgEdit").hidden=false;
 });
 $("#orgRows").querySelectorAll("[data-org-disable]").forEach(b=>b.onclick=async()=>{
  if(!await adminDialog({title:"إيقاف الوحدة",message:"يجب معالجة الوحدات التابعة والموظفين أولاً."}))return;
  b.disabled=true;
  try{await api("/api/admin/org-units/"+encodeURIComponent(b.dataset.orgDisable)+"/deactivate",{method:"POST"});msg("تم إيقاف الوحدة.",true);await loadUnits();await loadAudit();}
  catch(e){msg(e.message==="active_child_units_exist"?"توجد وحدات تابعة فعالة.":e.message==="active_employees_assigned"?"توجد سجلات موظفين فعالة مرتبطة بهذه الوحدة.":e.message);}
  finally{b.disabled=false;}
 });
}
async function loadUnits(){try{
 const d=await api("/api/org-units");window.orgUnitCache=d.org_units||[];
 const byId=Object.fromEntries(window.orgUnitCache.map(x=>[x.id,x]));
 const label=x=>{let parts=[x.name],p=byId[x.parent_id],n=0;while(p&&n++<4){parts.unshift(p.name);p=byId[p.parent_id];}return parts.join(" / ")+" ("+orgKindLabel(x.kind)+")";};
 const opts="<option value=\"\">غير محدد</option>"+window.orgUnitCache.map(x=>"<option value=\""+esc(x.id)+"\">"+esc(label(x))+"</option>").join("");
 ["#empUnit","#moveEmployeeUnit"].forEach(sel=>{const node=$(sel);if(node)node.innerHTML=opts;});
 refreshOrgParentOptions();renderOrgRows();
 }catch(e){msg("تعذر تحميل الهيكل التنظيمي: "+e.message)}}
$("#orgKind")?.addEventListener("change",refreshOrgParentOptions);
$("#orgSearch")?.addEventListener("input",renderOrgRows);

async function loadEmployees(){try{
 const d=await api("/api/hr/employees");window.employeeCache=d.employees||[];
 const canWrite=window.canWriteEmployees===true,canRead=window.canReadEmployees!==false,canMove=canWrite&&window.canReadOrg===true;
 $("#employeeRows").innerHTML=window.employeeCache.map(x=>{
  const actions=[];
  if(canWrite)actions.push("<button data-edit-emp='"+esc(x.id)+"'>تعديل</button> <button data-identity-change='"+esc(x.id)+"'>طلب تغيير الهوية</button> <button data-emp-toggle='"+esc(x.id)+"' data-active='"+(x.active?"0":"1")+"'>"+(x.active?"إيقاف":"إعادة تفعيل")+"</button>");if(canMove)actions.push("<button data-emp-move='"+esc(x.id)+"'>نقل</button>");
  if(canRead)actions.push("<button class='secondary' data-emp-history='"+esc(x.id)+"'>السجل</button>");
  return "<tr><td>"+esc(x.employee_number)+"</td><td>"+esc(x.full_name)+"</td><td>"+esc(x.job_title||"—")+"</td><td>"+esc(x.org_unit||"غير مرتبط")+"</td><td>"+(x.active?"فعال":"موقوف")+"</td><td>"+(actions.join(" ")||"—")+"</td></tr>";
 }).join("");
 $("#employeeRows").querySelectorAll("[data-edit-emp]").forEach(b=>b.onclick=()=>{
  const e=window.employeeCache.find(x=>x.id===b.dataset.editEmp);if(!e)return;
  $("#employeeEditId").value=e.id;$("#empNo").value=e.employee_number;$("#empName").value=e.full_name;
  $("#empTitle").value=e.job_title||"";$("#empUnit").value=e.org_unit_id||"";$("#empUnit").disabled=true;$("#empNational").value="";
  $("#empPhone").value=e.phone_number||"";$("#addEmployee").textContent="حفظ التعديلات";$("#cancelEmployeeEdit").hidden=false;
  msg("اترك الرقم الوطني فارغاً للاحتفاظ بالرقم الحالي. تغيير الوحدة يتم من إجراء النقل حتى يُحفظ التاريخ.");
 });
 $("#employeeRows").querySelectorAll("[data-identity-change]").forEach(b=>b.onclick=async()=>{
  const employee=window.employeeCache.find(x=>x.id===b.dataset.identityChange);if(!employee)return;
  const employeeNumber=await adminDialog({title:"الرقم الوظيفي الجديد",message:"أدخل - إذا لم يكن الرقم الوظيفي ضمن التغيير.",mode:"text"});if(employeeNumber===null)return;
  const nationalId=await adminDialog({title:"الرقم الوطني الجديد",message:"أدخل - إذا لم يكن الرقم الوطني ضمن التغيير. لا يُخزن الرقم الخام.",mode:"text"});if(nationalId===null)return;
  const requestedEmployeeNumber=employeeNumber.trim()==="-"?"":employeeNumber.trim();const requestedNationalId=nationalId.trim()==="-"?"":nationalId.trim();
  if(!requestedEmployeeNumber&&!requestedNationalId){msg("أدخل قيمة واحدة على الأقل.");return;}
  const method=await adminDialog({title:"طريقة التحقق",message:"حدد طريقة مراجعة الإثبات.",mode:"choice",options:[{value:"in_person_document_review",label:"مطابقة البطاقة حضورياً"},{value:"official_hr_record",label:"سجل موارد بشرية رسمي"}]});if(!method)return;
  const evidence=await adminDialog({title:"مرجع الإثبات الرسمي",message:"أدخل رقم كتاب أو سجل داخلي، دون إدخال بيانات وطنية أو سرية.",mode:"text"});if(!evidence)return;
  const reason=await adminDialog({title:"سبب تغيير الهوية",message:"اكتب سبباً إدارياً واضحاً (10 أحرف على الأقل).",mode:"text"});if(!reason)return;
  try{
   await api("/api/hr/employees/"+encodeURIComponent(employee.id)+"/identity-change-requests",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({employee_number:requestedEmployeeNumber||undefined,national_id:requestedNationalId||undefined,verification_method:method,evidence_reference:evidence.trim(),reason:reason.trim()})});
   msg("تم تسجيل الطلب بانتظار مراجعة مسؤول النظام. لم تتغير بيانات الموظف بعد.",true);
  }catch(error){const labels={identity_change_request_already_pending:"يوجد طلب معلق لهذا الموظف.",employee_number_already_in_use:"الرقم الوظيفي المقترح مستخدم.",national_id_already_in_use:"الرقم الوطني المقترح مرتبط بموظف آخر.",identity_values_unchanged:"القيم الجديدة مطابقة للحالية."};msg(labels[error.message]||error.message);}
 });
 $("#employeeRows").querySelectorAll("[data-emp-toggle]").forEach(b=>b.onclick=async()=>{
  const reason=await adminDialog({title:b.dataset.active==="0"?"سبب إيقاف الخدمة":"سبب إعادة التفعيل",message:"يجب تسجيل سبب إداري لا يقل عن 3 أحرف. سيتم حفظه في السجل التاريخي والتدقيق.",mode:"text"});
  if(!reason)return;
  try{await api("/api/hr/employees/"+b.dataset.empToggle+"/status",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({active:b.dataset.active==="1",reason})});msg("تم تحديث حالة الموظف وتسجيل السبب.",true);await loadEmployees();}
  catch(e){msg(e.message);}
 });
 $("#employeeRows").querySelectorAll("[data-emp-move]").forEach(b=>b.onclick=()=>{
  const e=window.employeeCache.find(x=>x.id===b.dataset.empMove);if(!e)return;
  $("#moveEmployeeId").value=e.id;$("#moveEmployeeUnit").value=e.org_unit_id||"";$("#moveEmployeeReason").value="";
  $("#employeeMovePanel").hidden=false;$("#employeeHistoryPanel").hidden=true;
 });
 $("#employeeRows").querySelectorAll("[data-emp-history]").forEach(b=>b.onclick=()=>loadEmployeeHistory(b.dataset.empHistory));
 }catch(e){msg("تعذر تحميل سجل الموظفين: "+e.message);}}
async function loadEmployeeHistory(id){
 try{
  const d=await api("/api/hr/employees/"+encodeURIComponent(id)+"/history");
  $("#employeeHistoryRows").innerHTML=(d.history||[]).map(x=>"<tr><td>"+esc(x.event_type||"تغيير")+"</td><td>"+esc(x.occurred_at||"—")+"</td><td>"+esc(x.details||"—")+"</td><td>"+esc(x.reason||"—")+"</td><td>"+esc(x.changed_by||"—")+"</td></tr>").join("")||"<tr><td colspan='5'>لا يوجد سجل تاريخي.</td></tr>";
  $("#employeeHistoryPanel").hidden=false;$("#employeeMovePanel").hidden=true;
 }catch(e){msg("تعذر تحميل سجل التنقلات: "+e.message);}
}
$("#saveEmployeeMove").onclick=async()=>{
 const id=$("#moveEmployeeId").value,unit=$("#moveEmployeeUnit").value,reason=$("#moveEmployeeReason").value.trim(),btn=$("#saveEmployeeMove");
 if(!id||!unit||reason.length<3){msg("حدد الوحدة الجديدة واكتب سبب النقل (3 أحرف على الأقل).");return;}
 btn.disabled=true;
 try{
  await api("/api/hr/employees/"+encodeURIComponent(id)+"/move",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({org_unit_id:unit,reason})});
  $("#employeeMovePanel").hidden=true;msg("تم نقل الموظف وتسجيل الحركة في السجل التاريخي.",true);await loadEmployees();await loadEmployeeHistory(id);
 }catch(e){msg("تعذر نقل الموظف: "+e.message);}
 finally{btn.disabled=false;}
};
$("#cancelEmployeeMove").onclick=()=>{$("#employeeMovePanel").hidden=true;};
$("#closeEmployeeHistory").onclick=()=>{$("#employeeHistoryPanel").hidden=true;};
async function cancelImportBatch(id){
 if(!await adminDialog({title:"إلغاء دفعة الاستيراد",message:"لن تُضاف سجلات هذه الدفعة إلى النظام."}))return;
 try{
  await api("/api/hr/imports/"+encodeURIComponent(id)+"/cancel",{method:"POST"});
  if(id===activeEmployeeImportId){
   activeEmployeeImportId=null;activeEmployeeImportCanApprove=false;activeEmployeeImportRows=[];activeEmployeeNextIndex=0;activeEmployeeImportStarted=false;activeEmployeeImportFileName="";activeEmployeeImportFinalized=false;activeEmployeeImportReady=false;stagedExcelRows=[];
   $("#excelFile").value="";$("#excelPreview").hidden=true;$("#cancelExcelImport").hidden=true;$("#confirmExcelImport").textContent="إرسال للمعاينة الآمنة";$("#confirmExcelImport").disabled=true;
  }
  if(id===activeOrgImportId){
   activeOrgImportId=null;activeOrgImportCanApprove=false;activeOrgImportRows=[];activeOrgNextIndex=0;activeOrgImportStarted=false;activeOrgImportFileName="";activeOrgImportFinalized=false;activeOrgImportReady=false;stagedOrgRows=[];
   $("#orgExcelFile").value="";$("#orgExcelPreview").hidden=true;$("#approveOrgImport").hidden=true;$("#cancelOrgImport").hidden=true;$("#previewOrgImport").textContent="معاينة الهيكل على الخادم";$("#previewOrgImport").disabled=true;
  }
  msg("تم إلغاء دفعة الاستيراد.",true);await Promise.all([loadEmployeeImports(),loadOrgImports()]);
 }catch(error){msg("تعذر إلغاء الدفعة: "+error.message);}
}
async function loadEmployeeImports(){
 const root=$("#employeeImportHistory");if(!root)return;
 try{
  const d=await api("/api/hr/imports");
  const labels={preparing:"قيد الرفع",staged:"بانتظار الاعتماد",approved:"معتمد",cancelled:"ملغى"};
  root.innerHTML=(d.imports||[]).slice(0,20).map(x=>"<tr><td>"+esc(x.source_filename)+"</td><td>"+esc(x.import_type==="employees"?"موظفون":"هيكل تنظيمي")+"</td><td>"+esc(labels[x.status]||x.status)+"</td><td>"+esc(x.total_rows)+"</td><td>"+esc(x.error_count)+"</td><td>"+esc(x.warning_count)+"</td><td>"+esc(x.created_at)+"</td><td>"+(["preparing","staged"].includes(x.status)?"<button data-cancel-import='"+esc(x.id)+"' class='secondary'>إلغاء</button>":"—")+"</td></tr>").join("")||"<tr><td colspan='8'>لا توجد دفعات استيراد.</td></tr>";
  root.querySelectorAll("[data-cancel-import]").forEach(button=>button.onclick=()=>cancelImportBatch(button.dataset.cancelImport));
 }catch(e){root.textContent="تعذر تحميل سجل الاستيراد: "+e.message;}
}
$("#refreshEmployeeImports")?.addEventListener("click",loadEmployeeImports);


function bindTableSearch(inputId,bodyId){
 const input=$("#"+inputId),body=$("#"+bodyId);if(!input||!body)return;
 input.addEventListener("input",()=>{const q=input.value.trim().toLocaleLowerCase();for(const row of body.rows)row.hidden=!row.textContent.toLocaleLowerCase().includes(q);});
}
["employeeSearch","auditSearch","hrSearch","designSearch","requestSearch"].forEach((id,i)=>bindTableSearch(id,["employeeRows","auditRows","hrRows","designRows","requestRows"][i]));
function esc(s){return String(s??"").replace(/[&<>"\']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","\'":"&#39;"}[c]));}
let stagedExcelRows=[];
function normalizeDigits(value){return String(value??"").normalize("NFKC").replace(/[٠-٩]/g,c=>"٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[۰-۹]/g,c=>"۰۱۲۳۴۵۶۷۸۹".indexOf(c)).trim();}
function normalizeEmployeeNumberKey(value){return normalizeDigits(value).replace(/\s+/g,"").toLocaleLowerCase("en-US");}
function normalizeImportPhone(value){const compact=normalizeDigits(value).replace(/[\s().-]/g,"");return compact.replace(/^00964/,"+964").replace(/^0(7\d{9})$/,"+964$1");}
function normalizeImportName(value){return String(value||"").normalize("NFKC").replace(/[\u064B-\u065F\u0670\u0640]/g,"").replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه").replace(/[^\p{L}\p{N}]/gu,"").toLowerCase();}
function inspectEmployeeImportRows(rows){
 const seenNumbers=new Map(),seenNational=new Map(),seenNames=new Map(),seenPhones=new Map();
 return rows.map(row=>{
  const employee_number=normalizeDigits(row.employee_number).replace(/\s+/g,"");
  const full_name=String(row.full_name||"").normalize("NFKC").trim();
  const national_id=normalizeDigits(row.national_id).replace(/\D/g,"");
  const phone_number=normalizeImportPhone(row.phone_number);
  const noKey=normalizeEmployeeNumberKey(employee_number),nameKey=normalizeImportName(full_name);
  const errors=[],warnings=[];
  if(employee_number.length<2||employee_number.length>40)errors.push("الرقم الوظيفي مفقود أو غير صالح");
  if(full_name.length<5||full_name.length>160)errors.push("الاسم الكامل مفقود أو غير صالح");
  if(national_id.length<8||national_id.length>20)errors.push("الرقم الوطني يجب أن يكون 8–20 رقماً");
  if(!/^\+9647[0-9]{9}$/.test(phone_number))errors.push("رقم الهاتف العراقي مطلوب وبصيغة صحيحة");
  if(noKey&&seenNumbers.has(noKey))errors.push("رقم وظيفي مكرر داخل الملف (السطر "+seenNumbers.get(noKey)+")");
  else if(noKey)seenNumbers.set(noKey,row.line);
  if(national_id&&seenNational.has(national_id))errors.push("رقم وطني مكرر داخل الملف (السطر "+seenNational.get(national_id)+")");
  else if(national_id)seenNational.set(national_id,row.line);
  if(nameKey&&seenNames.has(nameKey))warnings.push("اسم مشابه مكرر؛ تحقق من احتمال تكرار الموظف");
  else if(nameKey)seenNames.set(nameKey,row.line);
  if(phone_number&&seenPhones.has(phone_number))warnings.push("رقم الهاتف مستخدم في سجل آخر داخل الملف؛ تحقق من صحته");
  else if(phone_number)seenPhones.set(phone_number,row.line);
  if(!String(row.org_unit_path||"").trim())warnings.push("لم يُحدد مسار تنظيمي؛ يلزم تعيين الموظف إلى وحدة لاحقاً");
  return {...row,employee_number,full_name,national_id,phone_number,valid:errors.length===0,error:errors.join(" / "),warning:warnings.join(" / ")};
 });
}
function readExcelField(row,keys){const entries=Object.entries(row);for(const key of keys){const hit=entries.find(([k])=>String(k).trim().toLowerCase()===key.toLowerCase());if(hit&&String(hit[1]).trim()!=="")return String(hit[1]).trim();}return "";}
function renderExcelPreview(){
 const valid=stagedExcelRows.filter(x=>x.valid).length,invalid=stagedExcelRows.length-valid,warnings=stagedExcelRows.filter(x=>x.warning).length;
 $("#excelPreview").hidden=stagedExcelRows.length===0;
 $("#excelSummary").textContent="عدد السجلات: "+stagedExcelRows.length+" | صالحة: "+valid+" | تحتاج تصحيحاً: "+invalid+" | تحذيرات: "+warnings;
 $("#confirmExcelImport").disabled=stagedExcelRows.length===0;
 $("#excelPreviewRows").innerHTML=stagedExcelRows.slice(0,200).map(x=>"<tr><td>"+x.line+"</td><td>"+esc(x.employee_number)+"</td><td>"+esc(x.full_name)+"</td><td>"+esc(x.org_unit_path||"—")+"</td><td>"+esc(x.national_id?("••••"+x.national_id.slice(-4)):"—")+"</td><td>"+(x.valid?(x.warning?"<span class='notice'>"+esc(x.warning)+"</span>":"<span class='ok'>صالحة</span>"):"<span class='error'>"+esc(x.error)+"</span>")+"</td></tr>").join("");
 if(stagedExcelRows.length>200)$("#excelSummary").textContent+=" | المعروض أول 200 سجل";
}
$("#excelFile").onchange=async e=>{try{
 const file=e.target.files[0];if(activeEmployeeImportId)throw Error("ألغِ دفعة المعاينة الحالية قبل اختيار ملف آخر.");stagedExcelRows=[];if(!file){renderExcelPreview();return;}
 if(file.size>10*1024*1024)throw Error("حجم الملف أكبر من 10 ميغابايت.");
 const XLSX=await loadScript("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js","XLSX");
 const wb=XLSX.read(await file.arrayBuffer(),{type:"array"}),sheet=wb.Sheets[wb.SheetNames[0]];
 const rows=XLSX.utils.sheet_to_json(sheet,{defval:"",raw:false});
 if(!rows.length)throw Error("الملف فارغ أو لا يحتوي صفوف بيانات.");if(rows.length>1000)throw Error("الحد الأقصى للملف 1000 سجل في الدفعة الواحدة.");
 const mappedRows=rows.map((row,index)=>({
  line:index+2,
  employee_number:readExcelField(row,["employee_number","الرقم الوظيفي","رقم الموظف"]),
  full_name:readExcelField(row,["full_name","الاسم الكامل","اسم الموظف"]),
  national_id:readExcelField(row,["national_id","الرقم الوطني","رقم البطاقة الوطنية"]),
  job_title:readExcelField(row,["job_title","العنوان الوظيفي","الوظيفة"]),
  phone_number:readExcelField(row,["phone_number","رقم الهاتف","الهاتف"]),
  org_unit_path:readExcelField(row,["org_unit_path","المسار التنظيمي","الوحدة التنظيمية"])
 }));
 stagedExcelRows=inspectEmployeeImportRows(mappedRows);
 renderExcelPreview();
 msg("تمت قراءة الملف محلياً. راجع المعاينة؛ لم تُرسل البيانات إلى الخادم بعد.",true);
 }catch(err){stagedExcelRows=[];renderExcelPreview();msg(err.message)}};
$("#downloadExcelTemplate").onclick=async()=>{try{const XLSX=await loadScript("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js","XLSX");const ws=XLSX.utils.aoa_to_sheet([["الرقم الوظيفي","الاسم الكامل","الرقم الوطني","رقم الهاتف","العنوان الوظيفي","المسار التنظيمي"]]);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"الموظفون");XLSX.writeFile(wb,"Babylon-Employees-Template.xlsx");}catch(e){msg(e.message)}};
let activeEmployeeImportId=null,activeEmployeeImportCanApprove=false,activeEmployeeImportRows=[],activeEmployeeNextIndex=0,activeEmployeeImportStarted=false,activeEmployeeImportFileName="",activeEmployeeImportFinalized=false,activeEmployeeImportReady=false;
function employeeImportChunkRow(row){
 return {employee_number:row.employee_number,full_name:row.full_name,national_id:row.national_id,phone_number:row.phone_number,job_title:row.job_title,org_unit_path:row.org_unit_path,source_row_number:row.line};
}
async function continueEmployeeImportUpload(){
 const id=activeEmployeeImportId,rows=activeEmployeeImportRows;
 if(!id)return;
 if(!activeEmployeeImportStarted){
  const first=rows.slice(0,10);
  await api("/api/hr/imports/preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
   type:"employees",batch_id:id,create:true,source_filename:activeEmployeeImportFileName,total_rows:rows.length,
   rows:first.map(employeeImportChunkRow)
  })});
  if(activeEmployeeImportId!==id)return;
  activeEmployeeImportStarted=true;activeEmployeeNextIndex=first.length;
  await loadEmployeeImports();
 }
 while(activeEmployeeNextIndex<rows.length){
  const chunk=rows.slice(activeEmployeeNextIndex,activeEmployeeNextIndex+10);
  const result=await api("/api/hr/imports/preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
   type:"employees",batch_id:id,rows:chunk.map(employeeImportChunkRow)
  })});
  if(activeEmployeeImportId!==id)return;
  activeEmployeeNextIndex+=chunk.length;
  $("#excelSummary").textContent="رفع المعاينة إلى الخادم: "+activeEmployeeNextIndex+" / "+rows.length+" سجل";
 }
 if(!activeEmployeeImportFinalized){
  try{
   const final=await api("/api/hr/imports/"+encodeURIComponent(id)+"/finalize",{method:"POST"});
   activeEmployeeImportCanApprove=!!final.can_approve;
  }catch(error){
   const current=await api("/api/hr/imports/"+encodeURIComponent(id));
   if(current.batch?.status!=="staged")throw error;
   activeEmployeeImportCanApprove=Number(current.batch.error_count||0)===0;
  }
  activeEmployeeImportFinalized=true;
 }
 const detail=await api("/api/hr/imports/"+encodeURIComponent(id));
 if(activeEmployeeImportId!==id)return;
 const byLine=new Map((detail.rows||[]).map(row=>[Number(row.row_number),row]));
 stagedExcelRows=stagedExcelRows.map(row=>{
  const result=byLine.get(Number(row.line));if(!result)return row;
  const errors=Array.isArray(result.errors)?result.errors:[],warnings=Array.isArray(result.warnings)?result.warnings:[];
  return {...row,valid:errors.length===0,error:errors.join(" / "),warning:warnings.join(" / ")};
 });
 renderExcelPreview();
 activeEmployeeImportReady=true;
 $("#excelSummary").textContent="دفعة "+id+" | السجلات: "+detail.batch.total_rows+" | الأخطاء: "+detail.batch.error_count+" | التحذيرات: "+detail.batch.warning_count;
 $("#cancelExcelImport").hidden=false;$("#cancelExcelImport").disabled=false;
 const btn=$("#confirmExcelImport");
 btn.textContent=activeEmployeeImportCanApprove?"اعتماد الدفعة وإضافة الموظفين":"توجد أخطاء؛ ألغِ الدفعة وصحح الملف";
 btn.disabled=!activeEmployeeImportCanApprove;
 await loadEmployeeImports();
 msg(activeEmployeeImportCanApprove?"اكتملت المعاينة الخادمية. لم تُضف أي سجلات بعد؛ اضغط اعتماد الدفعة لإتمام العملية.":"وجد الخادم أخطاء. لم تُضف أي سجلات؛ ألغِ الدفعة وصحح الملف ثم أعد المعاينة.",activeEmployeeImportCanApprove);
}
$("#confirmExcelImport").onclick=async()=>{
 const btn=$("#confirmExcelImport");
 if(!activeEmployeeImportId){
  const rows=stagedExcelRows;
  if(!rows.length)return;
  if(rows.length>1000){msg("الحد الأقصى للملف 1000 سجل.");return;}
  btn.disabled=true;
  try{
   const file=$("#excelFile").files[0];
   activeEmployeeImportId=crypto.randomUUID();activeEmployeeImportRows=rows;activeEmployeeNextIndex=0;
   activeEmployeeImportStarted=false;activeEmployeeImportFileName=file?.name||"employees.xlsx";
   activeEmployeeImportCanApprove=false;activeEmployeeImportFinalized=false;activeEmployeeImportReady=false;
   $("#cancelExcelImport").hidden=false;$("#cancelExcelImport").disabled=false;
   await continueEmployeeImportUpload();
  }catch(error){
   if(activeEmployeeImportId&&!activeEmployeeImportStarted){
    try{await api("/api/hr/imports/"+encodeURIComponent(activeEmployeeImportId));}
    catch{
     activeEmployeeImportId=null;activeEmployeeImportCanApprove=false;activeEmployeeImportRows=[];activeEmployeeNextIndex=0;activeEmployeeImportFileName="";activeEmployeeImportFinalized=false;activeEmployeeImportReady=false;
     $("#cancelExcelImport").hidden=true;
    }
   }
   if(activeEmployeeImportId){btn.disabled=false;btn.textContent="استكمال رفع الدفعة";$("#cancelExcelImport").hidden=false;}
   else{btn.disabled=stagedExcelRows.length===0;btn.textContent="إرسال للمعاينة الآمنة";}
   msg("تعذر رفع المعاينة: "+error.message);
  }
  return;
 }
 if(!activeEmployeeImportReady){
  btn.disabled=true;
  try{await continueEmployeeImportUpload();}
  catch(error){
   if(activeEmployeeImportId){btn.disabled=false;btn.textContent="استكمال رفع الدفعة";}
   else{btn.disabled=stagedExcelRows.length===0;btn.textContent="إرسال للمعاينة الآمنة";}
   msg("توقف رفع المعاينة عند السجل "+(activeEmployeeNextIndex+1)+": "+error.message);
  }
  return;
 }
 if(!activeEmployeeImportCanApprove)return;
 btn.disabled=true;
 try{
  const approved=await api("/api/hr/imports/"+encodeURIComponent(activeEmployeeImportId)+"/approve",{method:"POST"});
  msg("تم اعتماد الدفعة وإضافة "+(approved.imported||activeEmployeeImportRows.length)+" موظفاً. رقم الدفعة: "+activeEmployeeImportId,true);
  activeEmployeeImportId=null;activeEmployeeImportCanApprove=false;activeEmployeeImportRows=[];activeEmployeeNextIndex=0;activeEmployeeImportStarted=false;activeEmployeeImportFileName="";activeEmployeeImportFinalized=false;activeEmployeeImportReady=false;stagedExcelRows=[];
  $("#excelFile").value="";$("#cancelExcelImport").hidden=true;$("#excelPreview").hidden=true;
  btn.textContent="إرسال للمعاينة الآمنة";btn.disabled=true;
  await loadEmployees();await loadEmployeeImports();
 }catch(error){msg("لم يتم اعتماد الدفعة: "+error.message);}
 finally{btn.disabled=activeEmployeeImportId?(!activeEmployeeImportReady||!activeEmployeeImportCanApprove):!stagedExcelRows.length;}
};
$("#cancelExcelImport").onclick=async()=>{
 if(!activeEmployeeImportId)return;
 const button=$("#cancelExcelImport");button.disabled=true;
 const id=activeEmployeeImportId;
 try{
  await api("/api/hr/imports/"+encodeURIComponent(id)+"/cancel",{method:"POST"});
  activeEmployeeImportId=null;activeEmployeeImportCanApprove=false;activeEmployeeImportRows=[];activeEmployeeNextIndex=0;activeEmployeeImportStarted=false;activeEmployeeImportFileName="";activeEmployeeImportFinalized=false;activeEmployeeImportReady=false;stagedExcelRows=[];
  $("#excelFile").value="";$("#cancelExcelImport").hidden=true;$("#excelPreview").hidden=true;
  $("#confirmExcelImport").textContent="إرسال للمعاينة الآمنة";$("#confirmExcelImport").disabled=true;
  await loadEmployeeImports();msg("تم إلغاء دفعة المعاينة دون إضافة موظفين.",true);
 }catch(error){msg("تعذر إلغاء الدفعة: "+error.message);}
 finally{button.disabled=false;}
};

$("#addOrgUnit").onclick=async()=>{
 const id=$("#orgEditId").value,body={name:$("#orgName").value,kind:$("#orgKind").value,parent_id:$("#parentUnit").value||null};
 try{
  await api(id?"/api/admin/org-units/"+encodeURIComponent(id):"/api/admin/org-units",{method:id?"PUT":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  msg(id?"تم تحديث الوحدة التنظيمية.":"تمت إضافة الوحدة التنظيمية.",true);
  $("#orgEditId").value="";$("#orgName").value="";$("#orgKind").disabled=false;$("#addOrgUnit").textContent="إضافة إلى الهيكل";$("#cancelOrgEdit").hidden=true;
  await loadUnits();await loadAudit();
 }catch(e){msg("تعذر حفظ الوحدة: "+e.message);}
};
$("#cancelOrgEdit").onclick=()=>{$("#orgEditId").value="";$("#orgName").value="";$("#orgKind").disabled=false;$("#addOrgUnit").textContent="إضافة إلى الهيكل";$("#cancelOrgEdit").hidden=true;refreshOrgParentOptions();};

let stagedOrgRows=[],activeOrgImportId=null,activeOrgImportCanApprove=false,activeOrgImportRows=[],activeOrgNextIndex=0,activeOrgImportStarted=false,activeOrgImportFileName="",activeOrgImportFinalized=false,activeOrgImportReady=false;
function normalizeOrgKind(value){
 const v=String(value||"").trim().toLocaleLowerCase();
 return ({ "قطاع":"sector","شعبة":"division","مركز صحي":"center","مركز":"center","وحدة":"unit","sector":"sector","division":"division","center":"center","unit":"unit" })[v]||v;
}
function renderOrgImportPreview(rows){
 $("#orgExcelPreview").hidden=!rows.length;
 $("#orgExcelPreviewRows").innerHTML=rows.map(x=>"<tr><td>"+esc(x.line)+"</td><td>"+esc(x.name)+"</td><td>"+esc(orgKindLabel(x.kind))+"</td><td>"+(x.errors?.length?"<span class='error'>"+esc(x.errors.join(" / "))+"</span>":x.warnings?.length?"<span class='notice'>"+esc(x.warnings.join(" / "))+"</span>":"<span class='ok'>صالحة</span>")+"</td></tr>").join("");
}
$("#orgExcelFile").onchange=async e=>{
 try{
  if(activeOrgImportId)throw Error("ألغِ دفعة الهيكل الحالية قبل اختيار ملف آخر.");
  const file=e.target.files[0];stagedOrgRows=[];
  if(!file){$("#previewOrgImport").disabled=true;renderOrgImportPreview([]);return;}
  if(file.size>10*1024*1024)throw Error("حجم الملف أكبر من 10 ميغابايت.");
  const XLSX=await loadScript("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js","XLSX");
  const wb=XLSX.read(await file.arrayBuffer(),{type:"array"}),sheet=wb.Sheets[wb.SheetNames[0]];
  const rows=XLSX.utils.sheet_to_json(sheet,{defval:"",raw:false});
  if(!rows.length)throw Error("الملف فارغ أو لا يحتوي صفوف بيانات.");
  if(rows.length>1000)throw Error("الحد الأقصى 1000 وحدة في الدفعة الواحدة.");
  const refs=new Set();
  stagedOrgRows=rows.map((row,index)=>{
   const name=readExcelField(row,["name","اسم الوحدة","اسم"]),kind=normalizeOrgKind(readExcelField(row,["kind","نوع الوحدة","النوع"]));
   const ref=readExcelField(row,["ref","الرمز","رمز الوحدة"])||("row-"+(index+2));
   const parent_ref=readExcelField(row,["parent_ref","رمز الوحدة الأعلى","رمز الأب"]);
   const parent_id=readExcelField(row,["parent_id","معرف الوحدة الأعلى","معرف الأب"]);
   const errors=[];
   if(name.length<2||name.length>120)errors.push("اسم الوحدة غير صالح");
   if(!["sector","division","center","unit"].includes(kind))errors.push("نوع الوحدة غير معروف");
   if(ref.length>64||refs.has(ref))errors.push("الرمز مفقود أو مكرر");
   if(kind==="sector"&&(parent_ref||parent_id))errors.push("القطاع لا يرتبط بوحدة أعلى");
   if(kind!=="sector"&&!parent_ref&&!parent_id)errors.push("يجب تحديد الوحدة الأعلى");
   if(ref)refs.add(ref);
   return {line:index+2,name,kind,ref,parent_ref,parent_id:parent_id||null,source_row_number:index+2,errors,warnings:[]};
  });
  renderOrgImportPreview(stagedOrgRows);
  $("#orgExcelSummary").textContent="عدد الوحدات: "+stagedOrgRows.length+" | أخطاء أولية: "+stagedOrgRows.filter(x=>x.errors.length).length;
  $("#previewOrgImport").disabled=false;
  msg("تمت قراءة ملف الهيكل محلياً. لم تُرسل البيانات إلى الخادم بعد.",true);
 }catch(error){stagedOrgRows=[];renderOrgImportPreview([]);$("#previewOrgImport").disabled=true;msg(error.message);}
};
$("#downloadOrgTemplate").onclick=async()=>{
 try{
  const XLSX=await loadScript("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js","XLSX");
  const rows=[
   ["الرمز","اسم الوحدة","النوع","رمز الوحدة الأعلى"],
   ["SEC-01","قطاع تجريبي","sector",""],
   ["DIV-01","شعبة تجريبية","division","SEC-01"],
   ["CTR-01","مركز صحي تجريبي","center","DIV-01"],
   ["UNT-01","وحدة تجريبية","unit","CTR-01"]
  ];
  const ws=XLSX.utils.aoa_to_sheet(rows),wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,ws,"الهيكل التنظيمي");
  XLSX.writeFile(wb,"Babylon-Organization-Template.xlsx");
 }catch(error){msg("تعذر تنزيل القالب: "+error.message);}
};
function orgImportChunkRow(row){
 return {name:row.name,kind:row.kind,ref:row.ref,parent_ref:row.parent_ref,parent_id:row.parent_id,source_row_number:row.source_row_number};
}
async function continueOrgImportUpload(){
 const id=activeOrgImportId,rows=activeOrgImportRows;
 if(!id)return;
 if(!activeOrgImportStarted){
  const first=rows.slice(0,10);
  await api("/api/hr/imports/preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
   type:"org_units",batch_id:id,create:true,source_filename:activeOrgImportFileName,total_rows:rows.length,
   rows:first.map(orgImportChunkRow)
  })});
  if(activeOrgImportId!==id)return;
  activeOrgImportStarted=true;activeOrgNextIndex=first.length;
  await loadOrgImports();
 }
 while(activeOrgNextIndex<rows.length){
  const chunk=rows.slice(activeOrgNextIndex,activeOrgNextIndex+10);
  await api("/api/hr/imports/preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
   type:"org_units",batch_id:id,rows:chunk.map(orgImportChunkRow)
  })});
  if(activeOrgImportId!==id)return;
  activeOrgNextIndex+=chunk.length;
  $("#orgExcelSummary").textContent="رفع الهيكل إلى الخادم: "+activeOrgNextIndex+" / "+rows.length+" وحدة";
 }
 if(!activeOrgImportFinalized){
  try{
   const final=await api("/api/hr/imports/"+encodeURIComponent(id)+"/finalize",{method:"POST"});
   activeOrgImportCanApprove=!!final.can_approve;
  }catch(error){
   const current=await api("/api/hr/imports/"+encodeURIComponent(id));
   if(current.batch?.status!=="staged")throw error;
   activeOrgImportCanApprove=Number(current.batch.error_count||0)===0;
  }
  activeOrgImportFinalized=true;
 }
 const detail=await api("/api/hr/imports/"+encodeURIComponent(id));
 if(activeOrgImportId!==id)return;
 const byLine=new Map((detail.rows||[]).map(row=>[Number(row.row_number),row]));
 stagedOrgRows=stagedOrgRows.map(row=>{
  const result=byLine.get(Number(row.line));if(!result)return row;
  return {...row,errors:result.errors||[],warnings:result.warnings||[]};
 });
 renderOrgImportPreview(stagedOrgRows);
 activeOrgImportReady=true;
 $("#orgExcelSummary").textContent="دفعة "+id+" | السجلات: "+detail.batch.total_rows+" | الأخطاء: "+detail.batch.error_count+" | التحذيرات: "+detail.batch.warning_count;
 $("#approveOrgImport").hidden=false;$("#cancelOrgImport").hidden=false;
 $("#approveOrgImport").disabled=!activeOrgImportCanApprove;
 $("#previewOrgImport").textContent="اكتملت المعاينة الخادمية";$("#previewOrgImport").disabled=true;
 await loadOrgImports();
 msg(activeOrgImportCanApprove?"اكتملت معاينة الهيكل. لم تُضف الوحدات بعد؛ اضغط اعتماد الهيكل لإتمام العملية.":"وجد الخادم أخطاء في الهيكل. ألغِ الدفعة وصحح الملف ثم أعد المعاينة.",activeOrgImportCanApprove);
}
$("#previewOrgImport").onclick=async()=>{
 const btn=$("#previewOrgImport");
 if(activeOrgImportId){
  if(activeOrgImportReady)return;
  btn.disabled=true;
  try{await continueOrgImportUpload();}
  catch(error){
   if(activeOrgImportId){btn.disabled=false;btn.textContent="استكمال رفع الهيكل";}
   else{btn.disabled=stagedOrgRows.length===0;btn.textContent="معاينة الهيكل على الخادم";}
   msg("توقف رفع الهيكل عند الوحدة "+(activeOrgNextIndex+1)+": "+error.message);
  }
  return;
 }
 const rows=stagedOrgRows;
 if(!rows.length||rows.length>1000){msg("يجب أن يحتوي الملف على 1 إلى 1000 وحدة.");return;}
 btn.disabled=true;
 try{
  const file=$("#orgExcelFile").files[0];
  activeOrgImportId=crypto.randomUUID();activeOrgImportRows=rows;activeOrgNextIndex=0;
  activeOrgImportStarted=false;activeOrgImportFileName=file?.name||"organization.xlsx";
  activeOrgImportCanApprove=false;activeOrgImportFinalized=false;activeOrgImportReady=false;
  $("#cancelOrgImport").hidden=false;$("#cancelOrgImport").disabled=false;
  await continueOrgImportUpload();
 }catch(error){
  if(activeOrgImportId&&!activeOrgImportStarted){
   try{await api("/api/hr/imports/"+encodeURIComponent(activeOrgImportId));}
   catch{
    activeOrgImportId=null;activeOrgImportCanApprove=false;activeOrgImportRows=[];activeOrgNextIndex=0;activeOrgImportFileName="";activeOrgImportFinalized=false;activeOrgImportReady=false;
    $("#cancelOrgImport").hidden=true;
   }
  }
  if(activeOrgImportId){btn.disabled=false;btn.textContent="استكمال رفع الهيكل";$("#cancelOrgImport").hidden=false;}
  else btn.disabled=false;
  msg("تعذرت معاينة الهيكل: "+error.message);
 }
};
$("#approveOrgImport").onclick=async()=>{
 if(!activeOrgImportId||!activeOrgImportCanApprove)return;
 const btn=$("#approveOrgImport");btn.disabled=true;
 try{
  const result=await api("/api/hr/imports/"+encodeURIComponent(activeOrgImportId)+"/approve",{method:"POST"});
  msg("تم اعتماد الهيكل وإضافة "+result.imported+" وحدة تنظيمية.",true);
  activeOrgImportId=null;activeOrgImportCanApprove=false;activeOrgImportRows=[];activeOrgNextIndex=0;activeOrgImportStarted=false;activeOrgImportFileName="";activeOrgImportFinalized=false;activeOrgImportReady=false;stagedOrgRows=[];
  $("#orgExcelFile").value="";$("#orgExcelPreview").hidden=true;$("#approveOrgImport").hidden=true;$("#cancelOrgImport").hidden=true;
  $("#previewOrgImport").textContent="معاينة الهيكل على الخادم";$("#previewOrgImport").disabled=true;
  await loadUnits();await loadOrgImports();await loadAudit();
 }catch(error){msg("لم يتم اعتماد الهيكل: "+error.message);btn.disabled=false;}
};
$("#cancelOrgImport").onclick=async()=>{
 if(!activeOrgImportId)return;
 const btn=$("#cancelOrgImport");btn.disabled=true;
 try{
  await api("/api/hr/imports/"+encodeURIComponent(activeOrgImportId)+"/cancel",{method:"POST"});
  activeOrgImportId=null;activeOrgImportCanApprove=false;activeOrgImportRows=[];activeOrgNextIndex=0;activeOrgImportStarted=false;activeOrgImportFileName="";activeOrgImportFinalized=false;activeOrgImportReady=false;stagedOrgRows=[];
  $("#orgExcelFile").value="";$("#orgExcelPreview").hidden=true;$("#approveOrgImport").hidden=true;$("#cancelOrgImport").hidden=true;
  $("#previewOrgImport").textContent="معاينة الهيكل على الخادم";$("#previewOrgImport").disabled=true;
  await loadOrgImports();msg("تم إلغاء دفعة الهيكل دون إضافة وحدات.",true);
 }catch(error){msg("تعذر إلغاء دفعة الهيكل: "+error.message);}
 finally{btn.disabled=false;}
};
async function loadOrgImports(){
 const root=$("#orgImportHistory");if(!root)return;
 try{
  const d=await api("/api/hr/imports"),labels={preparing:"قيد الرفع",staged:"بانتظار الاعتماد",approved:"معتمد",cancelled:"ملغى"};
  root.innerHTML=(d.imports||[]).slice(0,20).map(x=>"<tr><td>"+esc(x.source_filename)+"</td><td>"+esc(x.import_type==="employees"?"موظفون":"هيكل تنظيمي")+"</td><td>"+esc(labels[x.status]||x.status)+"</td><td>"+esc(x.total_rows)+"</td><td>"+esc(x.error_count)+"</td><td>"+esc(x.warning_count)+"</td><td>"+esc(x.created_at)+"</td><td>"+(["preparing","staged"].includes(x.status)?"<button data-cancel-import='"+esc(x.id)+"' class='secondary'>إلغاء</button>":"—")+"</td></tr>").join("")||"<tr><td colspan='8'>لا توجد دفعات استيراد.</td></tr>";
  root.querySelectorAll("[data-cancel-import]").forEach(button=>button.onclick=()=>cancelImportBatch(button.dataset.cancelImport));
 }catch(error){root.innerHTML="<tr><td colspan='8'>تعذر تحميل سجل الاستيراد: "+esc(error.message)+"</td></tr>";}
}
$("#refreshOrgImports")?.addEventListener("click",loadOrgImports);
$("#uploadLogo").onclick=async()=>{try{const f=$("#logoFile").files[0];if(!f)throw Error("اختر ملف الشعار");const d=new FormData();d.append("logo",f);await api("/api/admin/logo",{method:"POST",body:d});const logo=$("#officialLogo");if(logo){logo.src="/api/public/logo?v="+Date.now();logo.hidden=false;$("#logoFallback").hidden=true;refreshOfficialLogo();}msg("تم تحديث الشعار الرسمي.",true);}catch(e){msg(e.message)}};
$("#uploadDesign").onclick=async()=>{try{const front=$("#designFront").files[0],back=$("#designBack").files[0];if(!front||!back)throw Error("اختر وجهي التصميم");const d=new FormData();d.append("name",$("#designName").value);d.append("front",front);d.append("back",back);await api("/api/admin/designs",{method:"POST",body:d});msg("تم رفع التصميم بانتظار اعتماده.",true);loadDesigns();}catch(e){msg(e.message)}};
async function loadDesigns(){try{const d=await api("/api/admin/designs");$("#designRows").innerHTML=d.designs.map(x=>"<tr><td>"+esc(x.name)+"</td><td><button class='secondary' data-preview-front='"+esc(x.id)+"'>معاينة</button></td><td><button class='secondary' data-preview-back='"+esc(x.id)+"'>معاينة</button></td><td>"+(x.approved?"معتمد":"بانتظار الاعتماد")+"</td><td>"+(x.active?"فعال":"غير فعال")+"</td><td>"+(!x.approved?"<button data-design='"+esc(x.id)+"'>اعتماد</button>":"—")+"</td></tr>").join("");$("#designRows").querySelectorAll("[data-preview-front]").forEach(b=>b.onclick=()=>window.open("/api/admin/designs/"+encodeURIComponent(b.dataset.previewFront)+"/front","_blank","noopener"));$("#designRows").querySelectorAll("[data-preview-back]").forEach(b=>b.onclick=()=>window.open("/api/admin/designs/"+encodeURIComponent(b.dataset.previewBack)+"/back","_blank","noopener"));$("#designRows").querySelectorAll("[data-design]").forEach(b=>b.onclick=async()=>{await api("/api/admin/designs/"+encodeURIComponent(b.dataset.design)+"/approve",{method:"POST"});msg("تم اعتماد التصميم وتفعيله.",true);loadDesigns();});}catch(e){msg(e.message)}}
async function loadIdentityChangeRequests(){
 const root=$("#identityChangeRequestRows");if(!root)return;
 try{
  const d=await api("/api/admin/identity-change-requests");
  const methods={in_person_document_review:"مطابقة البطاقة حضورياً",official_hr_record:"سجل موارد بشرية رسمي"};
  root.innerHTML=(d.requests||[]).map(x=>"<tr><td>"+esc(x.full_name)+"</td><td>"+esc(x.current_employee_number)+"</td><td>"+esc(x.proposed_employee_number||"—")+"</td><td>"+(x.has_national_id_change?"نعم":"لا")+"</td><td>"+esc(methods[x.verification_method]||x.verification_method)+"</td><td>"+esc(x.evidence_reference)+"</td><td>"+esc(x.reason)+"</td><td>"+esc(x.requested_by_name)+"</td><td><button data-identity-approve='"+esc(x.id)+"'>اعتماد</button> <button class='secondary' data-identity-reject='"+esc(x.id)+"'>رفض</button></td></tr>").join("")||"<tr><td colspan='9'>لا توجد طلبات معلقة.</td></tr>";
  root.querySelectorAll("[data-identity-approve]").forEach(button=>button.onclick=async()=>{
   const note=await adminDialog({title:"اعتماد تغيير الهوية",message:"تحقق يدوياً من مرجع الإثبات الرسمي قبل الموافقة. اكتب سبب الاعتماد.",mode:"text"});if(!note)return;
   try{await api("/api/admin/identity-change-requests/"+encodeURIComponent(button.dataset.identityApprove)+"/decision",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({decision:"approved",review_reason:note.trim()})});msg("تم اعتماد التغيير وتسجيل التدقيق.",true);await loadIdentityChangeRequests();await loadEmployees();await loadAudit();}
   catch(error){msg(error.message==="employee_identity_changed_concurrently_or_request_already_reviewed"?"تغيرت بيانات الهوية منذ إنشاء الطلب أو تمت مراجعته؛ لم يُنفذ الاعتماد.":error.message);await loadIdentityChangeRequests();}
  });
  root.querySelectorAll("[data-identity-reject]").forEach(button=>button.onclick=async()=>{
   const note=await adminDialog({title:"رفض تغيير الهوية",message:"اكتب سبب الرفض (5 أحرف على الأقل).",mode:"text"});if(!note)return;
   try{await api("/api/admin/identity-change-requests/"+encodeURIComponent(button.dataset.identityReject)+"/decision",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({decision:"rejected",review_reason:note.trim()})});msg("تم رفض الطلب وتسجيل السبب.",true);await loadIdentityChangeRequests();await loadAudit();}
   catch(error){msg(error.message);}
  });
 }catch(error){msg("تعذر تحميل طلبات تغيير الهوية: "+error.message);}
}
$("#reloadIdentityChangeRequests")?.addEventListener("click",loadIdentityChangeRequests);
async function loadRequests(){try{
 const d=await api("/api/admin/requests");
 const grants=window.employeePermissions||new Set();
 const labels={pending:"بانتظار الاعتماد",approved:"معتمد",rejected:"مرفوض",printed:"تمت الطباعة"};
 const conditionLabels={active:"✓ سليم",damaged:"⚠ تالف",lost:"⛔ مفقود",replaced:"↻ مستبدل"};
 $("#requestRows").innerHTML=d.requests.map(x=>{
  const issued=["approved","printed"].includes(x.status);
  const revoked=!!x.revoked_at;
  const condition=x.badge_condition||"active";
  const conditionCell=revoked?"<strong>⛔ ملغى</strong>":issued?"<strong>"+(conditionLabels[condition]||"؟ غير محدد")+"</strong>":"—";
  const requestLabel=revoked?"ملغى":(labels[x.status]||esc(x.status))+(x.replacement_of_request_id?" – طلب استبدال":x.renewal_of_request_id?" – طلب تجديد":"");
  let actions="—";
  if(revoked) {
   actions="<span class='error'>صلاحية الباج ملغاة</span>";
  } else if(x.status==="pending") {
   const controls=[];
   if(grants.has("requests.read"))controls.push("<button data-photo='"+esc(x.id)+"'>معاينة الصورة</button>");
   if(grants.has("requests.review"))controls.push("<button data-approve='"+esc(x.id)+"'>اعتماد</button> <button data-reject='"+esc(x.id)+"'>رفض</button>");
   actions=controls.join(" ")||"—";
  } else if(issued) {
   const controls=[];
   if(grants.has("requests.print"))controls.push(condition==="active"?"<button data-card='"+esc(x.id)+"'>"+(x.status==="printed"?"معاينة / إعادة طباعة":"معاينة الباج قبل الطباعة")+"</button>":"<span class='error'>الطباعة موقوفة</span>");
   if(grants.has("badges.condition")&&condition!=="replaced"&&!x.replacement_pending)controls.push("<button class='secondary' data-condition='"+esc(x.id)+"'>تحديث الحالة</button>");
   if(grants.has("requests.review")&&["damaged","lost"].includes(condition))controls.push(x.replacement_pending?"<span class='muted'>طلب استبدال قيد المراجعة</span>":"<button data-replace='"+esc(x.id)+"'>طلب استبدال</button>");
   if(grants.has("badges.revoke"))controls.push("<button class='danger' data-revoke='"+esc(x.id)+"'>إلغاء الباج</button>");
   actions=controls.join(" ")||"—";
  }
  return "<tr><td>"+esc(x.employee_number)+"</td><td>"+esc(x.full_name)+"</td><td>"+esc(x.org_unit||"")+"</td><td>"+requestLabel+"</td><td>"+conditionCell+"</td><td>"+actions+"</td></tr>";
 }).join("");
 $("#requestRows").querySelectorAll("[data-photo]").forEach(b=>b.onclick=()=>window.open("/api/admin/requests/"+encodeURIComponent(b.dataset.photo)+"/photo","_blank","noopener"));
 $("#requestRows").querySelectorAll("[data-card]").forEach(b=>b.onclick=()=>window.open("/api/admin/requests/"+encodeURIComponent(b.dataset.card)+"/card","_blank","noopener"));
 $("#requestRows").querySelectorAll("[data-approve]").forEach(b=>b.onclick=async()=>{if(await adminDialog({title:"اعتماد طلب الباج",message:"هل راجعت بيانات الموظف والصورة وتوافق على إصدار الباج؟"}))await review(b.dataset.approve,"approved");});
 $("#requestRows").querySelectorAll("[data-reject]").forEach(b=>b.onclick=async()=>{const note=await adminDialog({title:"سبب رفض الطلب",message:"سبب الرفض إلزامي وسيُحفظ ضمن سجل المراجعة.",mode:"text"});if(note)await review(b.dataset.reject,"rejected",note.trim());});
 $("#requestRows").querySelectorAll("[data-replace]").forEach(b=>b.onclick=async()=>{
  const reason=await adminDialog({title:"سبب استبدال الباج",message:"اكتب سبباً واضحاً لاستبدال الباج التالف أو المفقود.",mode:"text"});
  if(!reason)return;
  if(!await adminDialog({title:"تأكيد طلب الاستبدال",message:"سيُنشأ طلب استبدال بانتظار الاعتماد، وسيبقى الباج القديم غير صالح."}))return;
  try{
   await api("/api/admin/requests/"+encodeURIComponent(b.dataset.replace)+"/replace",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({reason:reason.trim()})});
   msg("تم إنشاء طلب الاستبدال وإرساله إلى قائمة الاعتماد.",true);loadRequests();loadStats();
  }catch(e){const errors={employee_has_pending_request:"لدى الموظف طلب باج قيد المراجعة بالفعل.",replacement_request_already_exists:"يوجد طلب استبدال قيد المراجعة أو معتمد لهذا الباج."};msg(errors[e.message]||e.message);}
 });
 $("#requestRows").querySelectorAll("[data-revoke]").forEach(b=>b.onclick=async()=>{
  const reason=await adminDialog({title:"إلغاء صلاحية الباج",message:"اكتب سبب الإلغاء. ستُحفظ العملية في سجل التدقيق ولن يُحذف سجل الباج.",mode:"text"});
  if(!reason||reason.trim().length<5)return;
  if(!await adminDialog({title:"تأكيد إلغاء الباج",message:"سيصبح رمز QR غير صالح، وستُمنع إعادة الطباعة. هل تؤكد الإلغاء؟"}))return;
  try{await api("/api/admin/requests/"+encodeURIComponent(b.dataset.revoke)+"/revoke",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({reason:reason.trim()})});msg("تم إلغاء صلاحية الباج وتسجيل السبب.",true);loadRequests();}catch(e){msg(e.message);}
 });
 $("#requestRows").querySelectorAll("[data-condition]").forEach(b=>b.onclick=async()=>{
  const choice=await adminDialog({title:"تحديث حالة الباج",message:"اختر الحالة الجديدة.",mode:"choice",options:[{value:"active",label:"سليم"},{value:"damaged",label:"تالف"},{value:"lost",label:"مفقود"}]});
  if(!choice)return;
  const note=await adminDialog({title:"سبب تحديث الحالة",message:"يجب تسجيل سبب واضح للعملية.",mode:"text"});if(!note)return;
  try{await api("/api/admin/requests/"+encodeURIComponent(b.dataset.condition)+"/condition",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({condition:choice,note:note.trim()})});msg("تم تحديث موقف الباج وتسجيل العملية.",true);loadRequests();}catch(e){msg(e.message);}
 });
 }catch(e){msg(e.message)}}

async function review(id,status,note=""){try{await api("/api/admin/requests/"+encodeURIComponent(id)+"/review",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({status,note})});msg("تم تحديث حالة الطلب.",true);loadRequests();}catch(e){msg(e.message)}}

let lastDeviceReport="";
function formatMs(value){return Number.isFinite(value)&&value>=0?Math.round(value)+" مللي ثانية":"غير متاح";}
function collectDeviceDiagnostics(){
 const nav=performance.getEntriesByType("navigation")[0];
 const memory=performance.memory;
 const connection=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
 const report={
  capturedAt:new Date().toISOString(),
  deviceMemoryGB:Number.isFinite(navigator.deviceMemory)?navigator.deviceMemory:null,
  logicalCores:Number.isFinite(navigator.hardwareConcurrency)?navigator.hardwareConcurrency:null,
  connection:connection?{effectiveType:connection.effectiveType||null,downlinkMbps:Number.isFinite(connection.downlink)?connection.downlink:null,rttMs:Number.isFinite(connection.rtt)?connection.rtt:null,saveData:!!connection.saveData}:null,
  pageTiming:nav?{dnsMs:nav.domainLookupEnd-nav.domainLookupStart,connectMs:nav.connectEnd-nav.connectStart,responseMs:nav.responseEnd-nav.responseStart,domInteractiveMs:nav.domInteractive,domContentLoadedMs:nav.domContentLoadedEventEnd,loadEventMs:nav.loadEventEnd,transferBytes:nav.transferSize||null}:null,
  resourceCount:performance.getEntriesByType("resource").length,
  jsHeap:memory?{usedBytes:memory.usedJSHeapSize,totalBytes:memory.totalJSHeapSize,limitBytes:memory.jsHeapSizeLimit}:null,
  serviceWorker:"serviceWorker" in navigator?!!navigator.serviceWorker.controller:false,
  imageWorkerSupported:"Worker" in window&&"OffscreenCanvas" in window&&"createImageBitmap" in window
 };
 return report;
}
function renderDeviceDiagnostics(report){
 const lines=[
  ["ذاكرة الجهاز المعلنة",report.deviceMemoryGB?report.deviceMemoryGB+" GB":"المتصفح لا يكشفها"],
  ["أنوية المعالج المنطقية",report.logicalCores??"غير متاح"],
  ["نوع الاتصال",report.connection?.effectiveType||"غير متاح"],
  ["توفير البيانات",report.connection?report.connection.saveData?"مفعل":"غير مفعل":"غير متاح"],
  ["موارد الصفحة المحملة",report.resourceCount],
  ["زمن DNS",formatMs(report.pageTiming?.dnsMs)],
  ["زمن الاتصال",formatMs(report.pageTiming?.connectMs)],
  ["زمن استجابة الخادم",formatMs(report.pageTiming?.responseMs)],
  ["زمن DOM التفاعلي",formatMs(report.pageTiming?.domInteractive)],
  ["زمن تحميل الصفحة",formatMs(report.pageTiming?.loadEventMs)],
  ["حجم النقل الأولي",report.pageTiming?.transferBytes!=null?(report.pageTiming.transferBytes/1024).toFixed(1)+" KB":"غير متاح"],
  ["ذاكرة JavaScript",report.jsHeap?(report.jsHeap.usedBytes/1048576).toFixed(1)+" / "+(report.jsHeap.totalBytes/1048576).toFixed(1)+" MB":"المتصفح لا يكشفها"],
  ["معالجة الصور في Worker",report.imageWorkerSupported?"مدعومة":"غير مدعومة؛ سيستخدم النظام المسار البديل"],
  ["Service Worker",report.serviceWorker?"متحكم بالصفحة":"غير نشط حالياً"]
 ];
 $("#deviceDiagnosticsResult").innerHTML="<div class='table-wrap'><table><tbody>"+lines.map(([k,v])=>"<tr><th>"+esc(k)+"</th><td>"+esc(String(v))+"</td></tr>").join("")+"</tbody></table></div><p class='muted'>هذه قياسات متاحة من المتصفح وليست اختبار ضغط أو قياساً دقيقاً لاستهلاك RAM الكامل.</p>";
}
$("#runDeviceDiagnostics").onclick=()=>{
 try{const report=collectDeviceDiagnostics();lastDeviceReport=JSON.stringify(report,null,2);renderDeviceDiagnostics(report);$("#copyDeviceDiagnostics").disabled=false;}
 catch(error){msg("تعذر إكمال التشخيص: "+error.message);}
};
$("#copyDeviceDiagnostics").onclick=async()=>{
 if(!lastDeviceReport)return;
 try{await navigator.clipboard.writeText(lastDeviceReport);msg("تم نسخ التقرير محلياً. لم يُرسل إلى الخادم.",true);}
 catch{msg("تعذر النسخ؛ استخدم أدوات المتصفح لنسخ التقرير يدوياً.");}
};

let registrationCoverageCache=[];
async function loadRegistrationCoverage(){
 const body=$("#registrationCoverageRows"),summary=$("#registrationCoverageSummary");
 if(!body||!summary)return;
 body.innerHTML='<tr><td colspan="6">جارٍ تحميل سجل التسجيل…</td></tr>';
 try{
  const data=await api("/api/admin/registration-coverage");
  registrationCoverageCache=data.employees||[];
  const c=data.counts||{};
  const cards=[["إجمالي الموظفين",c.total||0],["لم يسجلوا",c.not_registered||0],["طلبات قيد الانتظار",c.pending||0],["معتمد",c.approved||0],["مرفوض",c.rejected||0],["مطبوعة",c.printed||0],["غير نشط",c.inactive||0]];
  summary.innerHTML=cards.map(([label,value])=>'<div class="card"><div class="muted">'+esc(label)+'</div><strong>'+Number(value).toLocaleString("ar-IQ")+'</strong></div>').join("");
  renderRegistrationCoverage();
 }catch(error){body.innerHTML='<tr><td colspan="6" class="error">'+esc(error.message||"تعذر تحميل حالة التسجيل")+'</td></tr>';}
}
function renderRegistrationCoverage(){
 const body=$("#registrationCoverageRows");if(!body)return;
 const query=($("#registrationCoverageSearch")?.value||"").trim().toLocaleLowerCase("ar");
 const statusLabel=row=>!row.active?"غير نشط":!row.request_status?"لم يسجل":({pending:"بانتظار الاعتماد",approved:"معتمد",rejected:"مرفوض",printed:"تمت الطباعة"}[row.request_status]||row.request_status);
 const icon=row=>!row.active?"⏸":!row.request_status?"⊕":row.request_status==="pending"?"◷":row.request_status==="approved"?"✓":row.request_status==="rejected"?"×":"▣";
 const filtered=registrationCoverageCache.filter(row=>[row.employee_number,row.full_name,row.org_unit,row.job_title].some(value=>String(value||"").toLocaleLowerCase("ar").includes(query)));
 body.innerHTML=filtered.map(row=>'<tr><td><span aria-label="'+esc(statusLabel(row))+'" title="'+esc(statusLabel(row))+'">'+icon(row)+' '+esc(statusLabel(row))+'</span></td><td>'+esc(row.employee_number)+'</td><td>'+esc(row.full_name)+'</td><td>'+esc(row.org_unit||"غير مرتبط بمؤسسة")+'</td><td>'+esc(row.submitted_at||"—")+'</td><td>'+ (row.active?"فعال":"موقوف")+'</td></tr>').join("")||'<tr><td colspan="6">لا توجد نتائج مطابقة.</td></tr>';
}
$("#refreshRegistrationCoverage")?.addEventListener("click",loadRegistrationCoverage);
$("#registrationCoverageSearch")?.addEventListener("input",renderRegistrationCoverage);

let registryQualityCache=[];
const registryIssueLabels={missing_phone:"رقم الهاتف مفقود",missing_job_title:"العنوان الوظيفي مفقود",missing_org_unit:"المؤسسة غير مرتبطة",duplicate_employee_number:"رقم وظيفي مكرر",duplicate_national_id:"هوية وطنية مكررة",duplicate_normalized_name:"اسم متشابه/مكرر",org_reference_mismatch:"اختلاف بين المؤسسة والسجل التاريخي"};
async function loadRegistryQuality(){
 const body=$("#registryQualityRows"),summary=$("#registryQualitySummary");if(!body||!summary)return;
 body.innerHTML='<tr><td colspan="5">جارٍ تدقيق السجل…</td></tr>';
 try{
  const data=await api("/api/admin/registry-quality");registryQualityCache=data.employees||[];
  summary.innerHTML=Object.entries(data.counts||{}).map(([key,value])=>'<div class="card"><div class="muted">'+esc(({employees:"السجلات المفحوصة",with_issues:"سجلات تحتاج مراجعة",missing_phone:"هاتف مفقود",missing_job_title:"عنوان وظيفي مفقود",missing_org_unit:"مؤسسة غير مرتبطة",duplicate_employee_number:"أرقام وظيفية مكررة",duplicate_national_id:"هويات مكررة",duplicate_normalized_name:"أسماء متشابهة"}[key]||key))+'</div><strong>'+Number(value).toLocaleString("ar-IQ")+'</strong></div>').join("");
  renderRegistryQuality();
 }catch(error){body.innerHTML='<tr><td colspan="5" class="error">'+esc(error.message||"تعذر تدقيق السجل")+'</td></tr>';}
}
function renderRegistryQuality(){
 const body=$("#registryQualityRows");if(!body)return;
 const q=($("#registryQualitySearch")?.value||"").trim().toLocaleLowerCase("ar");
 const rows=registryQualityCache.filter(x=>[x.employee_number,x.full_name,x.org_unit].some(v=>String(v||"").toLocaleLowerCase("ar").includes(q)));
 body.innerHTML=rows.map(x=>'<tr><td>'+esc(x.employee_number)+'</td><td>'+esc(x.full_name)+'</td><td>'+esc(x.org_unit||"غير مرتبط")+'</td><td>'+esc((x.issues||[]).map(k=>registryIssueLabels[k]||k).join("، ")||"لا توجد ملاحظات")+'</td><td>'+(x.active?"فعال":"موقوف")+'</td></tr>').join("")||'<tr><td colspan="5">لا توجد نتائج.</td></tr>';
}
$("#refreshRegistryQuality")?.addEventListener("click",loadRegistryQuality);
$("#registryQualitySearch")?.addEventListener("input",renderRegistryQuality);

let dynamicRoles=[],dynamicRoleCatalog=[];
async function loadDynamicRoles(){
 const feedback=$("#dynamicRoleFeedback");try{
  const [data,users]=await Promise.all([api("/api/admin/roles"),api("/api/admin/users")]);
  dynamicRoles=data.roles||[];dynamicRoleCatalog=data.catalog||[];
  const select=$("#dynamicRoleSelect"),old=select.value;
  select.innerHTML='<option value="">اختر الدور</option>'+dynamicRoles.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.name)+' ('+esc(r.code)+')</option>').join("");
  if(dynamicRoles.some(r=>r.id===old))select.value=old;
  const accounts=users.users||[];
  $("#roleAssignmentAccount").innerHTML='<option value="">اختر حساباً</option>'+accounts.filter(x=>x.role!=="system_admin").map(x=>'<option value="'+esc(x.id)+'">'+esc(x.display_name)+' – '+esc(x.username)+(x.assigned_role_code?" ["+esc(x.assigned_role_code)+"]":"")+'</option>').join("");
  renderDynamicRolePermissions(data.permissions||[]);
 }catch(error){if(feedback)feedback.textContent="تعذر تحميل الأدوار: "+error.message;}
}
let dynamicRoleGrants=[];
function renderDynamicRolePermissions(grants){
 const id=$("#dynamicRoleSelect")?.value;
 dynamicRoleGrants=(grants||[]).filter(x=>x.role_id===id).map(x=>x.permission_key);
 const root=$("#dynamicRolePermissions");if(!root)return;
 const selectedRole=dynamicRoles.find(role=>role.id===id),locked=!!selectedRole?.system_managed;
 root.innerHTML=dynamicRoleCatalog.map(p=>'<label class="card" style="display:flex;align-items:center;gap:8px"><input type="checkbox" data-role-permission="'+esc(p.key)+'" '+(dynamicRoleGrants.includes(p.key)?"checked":"")+(locked?" disabled":"")+' style="width:auto;min-height:auto">'+esc(p.label)+'</label>').join("");
 const save=$("#saveDynamicRolePermissions");if(save)save.disabled=locked;
}
$("#dynamicRoleSelect")?.addEventListener("change",()=>{api("/api/admin/roles").then(d=>renderDynamicRolePermissions(d.permissions||[])).catch(e=>{$("#dynamicRoleFeedback").textContent=e.message;});});
$("#createDynamicRole")?.addEventListener("click",async()=>{
 const feedback=$("#dynamicRoleFeedback");try{
  const data=await api("/api/admin/roles",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:$("#newRoleCode").value.trim(),name:$("#newRoleName").value.trim(),description:$("#newRoleDescription").value.trim()})});
  feedback.textContent="تم إنشاء الدور. أضف صلاحياته ثم احفظ.";await loadDynamicRoles();$("#dynamicRoleSelect").value=data.id;renderDynamicRolePermissions([]);
 }catch(e){feedback.textContent="تعذر إنشاء الدور: "+e.message;}
});
$("#saveDynamicRolePermissions")?.addEventListener("click",async()=>{
 const id=$("#dynamicRoleSelect").value;if(!id)return;
 const permissions=[...$("#dynamicRolePermissions").querySelectorAll("[data-role-permission]:checked")].map(x=>x.dataset.rolePermission);
 try{await api("/api/admin/roles/"+encodeURIComponent(id)+"/permissions",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({permissions})});$("#dynamicRoleFeedback").textContent="تم حفظ مصفوفة الصلاحيات.";$("#dynamicRoleFeedback").className="ok";await loadDynamicRoles();}
 catch(e){$("#dynamicRoleFeedback").textContent="تعذر حفظ الصلاحيات: "+e.message;$("#dynamicRoleFeedback").className="error";}
});
$("#assignDynamicRole")?.addEventListener("click",async()=>{
 const userId=$("#roleAssignmentAccount").value,roleId=$("#dynamicRoleSelect").value;if(!userId||!roleId)return;
 try{await api("/api/admin/users/"+encodeURIComponent(userId)+"/role",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({role_id:roleId})});$("#dynamicRoleFeedback").textContent="تم تعيين الدور للحساب.";$("#dynamicRoleFeedback").className="ok";}
 catch(e){$("#dynamicRoleFeedback").textContent="تعذر تعيين الدور: "+e.message;$("#dynamicRoleFeedback").className="error";}
});

async function loadStats(){try{
 const d=await api("/api/admin/stats");
 const status=Object.fromEntries(d.requestsByStatus.map(x=>[x.status,x.n]));
 const units=d.orgUnits.reduce((sum,x)=>sum+x.n,0);
 const conditions=Object.fromEntries((d.badgeConditions||[]).map(x=>[x.badge_condition,x.n]));
 const cards=[["إجمالي الموظفين",d.employees],["الموظفون الفعالون",d.activeEmployees],["طلبات الباج",d.badgeRequests],["بانتظار الاعتماد",status.pending||0],["الباجات المعتمدة",status.approved||0],["الباجات السليمة",conditions.active||0],["الباجات التالفة",conditions.damaged||0],["الباجات المفقودة",conditions.lost||0],["الباجات المستبدلة",conditions.replaced||0],["الباجات الملغاة",conditions.revoked||0],["المراكز والوحدات",units],["مديرو الموارد البشرية",d.activeHrManagers]];
 $("#statsCards").innerHTML=cards.map(([label,value])=>"<div class='card'><div class='muted'>"+esc(label)+"</div><div style='font-size:1.65rem;font-weight:800;color:#092e57'>"+Number(value).toLocaleString("ar-IQ")+"</div></div>").join("");
 }catch(e){$("#statsCards").textContent="تعذر تحميل الإحصائيات: "+e.message;}}
async function loadAudit(){try{const d=await api("/api/admin/audit");$("#auditRows").innerHTML=d.events.map(x=>"<tr><td>"+esc(x.created_at)+"</td><td>"+esc(x.actor||"النظام")+"</td><td>"+esc(x.action)+"</td><td>"+esc(x.entity_type)+"</td><td>"+esc(x.entity_id||"")+"</td></tr>").join("");}catch(e){msg(e.message)}}
let managedUsers=[],permissionCatalog=[];
let managedScopes=[],scopeUnits=[];
async function loadPermissionManagement(){
 const results=await Promise.all([api("/api/admin/users"),api("/api/admin/permissions/catalog")]);
 managedUsers=results[0].users||[];permissionCatalog=results[1].permissions||[];
 const select=$("#managedAccount"),old=select.value;
 select.innerHTML="<option value=''>اختر حساباً</option>"+managedUsers.filter(x=>x.role!=="system_admin").map(x=>"<option value='"+esc(x.id)+"'>"+esc(x.display_name)+" – "+esc(x.username)+(x.active?"":" (موقوف)")+"</option>").join("");
 if(managedUsers.some(x=>x.id===old))select.value=old;
 renderPermissionEditor();
}
function renderPermissionEditor(){
 const account=managedUsers.find(x=>x.id===$("#managedAccount").value);
 const target=$("#permissionChoices");
 if(!account){target.innerHTML="<p class='muted'>اختر حساباً لتعديل صلاحياته.</p>";$("#managedDisplayName").value="";$("#disableManagedAccount").disabled=true;$("#scopeEditor").hidden=true;managedScopes=[];return;}
 managedScopes=[];$("#scopeRows").textContent="جارٍ تحميل النطاقات…";
 $("#managedDisplayName").value=account.display_name;
 $("#disableManagedAccount").disabled=!account.active;
 const dynamicRole=!!account.assigned_role_code;
 const allowedKeys=dynamicRole?account.permissions:["employees.read","employees.write","org.read","requests.read"];
 target.innerHTML=permissionCatalog.filter(p=>allowedKeys.includes(p.key)).map(p=>"<label class='card' style='display:flex;align-items:center;gap:10px'><input type='checkbox' data-permission='"+esc(p.key)+"' "+(account.permissions.includes(p.key)?"checked":"")+(dynamicRole?" disabled":"")+" style='width:auto;min-height:auto'>"+esc(p.label)+(dynamicRole?" (ضمن الدور)":"")+"</label>").join("")+(dynamicRole?"<p class='muted'>صلاحيات هذا الحساب تأتي من الدور المسند، ولا تُعدّل كمنح فردية.</p>":"");
 $("#saveAccountPermissions").disabled=false;
 $("#scopeEditor").hidden=account.role==="system_admin"||(!account.assigned_role_code&&account.role!=="hr_manager");
 if(!$("#scopeEditor").hidden)loadScopeEditor(account.id);
}
async function loadScopeEditor(id){
 const root=$("#scopeRows"),unitSelect=$("#scopeOrgUnit");
 try{
  const results=await Promise.all([api("/api/admin/users/"+encodeURIComponent(id)+"/scopes"),api("/api/org-units")]);
  if($("#managedAccount").value!==id)return;
  managedScopes=results[0].scopes||[];scopeUnits=results[1].org_units||[];
  unitSelect.innerHTML="<option value=''>اختر وحدة تنظيمية</option>"+scopeUnits.slice().sort((x,y)=>scopeUnitLabel(x).localeCompare(scopeUnitLabel(y),"ar")).map(u=>"<option value='"+esc(u.id)+"'>"+esc(scopeUnitLabel(u))+"</option>").join("");
  renderScopeRows();
 }catch(error){root.textContent="تعذر تحميل نطاقات الوصول: "+error.message;}
}
function scopeUnitLabel(unit){
 const byId=new Map(scopeUnits.map(item=>[item.id,item]));
 const parts=[unit.name];let parent=byId.get(unit.parent_id),depth=0;
 while(parent&&depth++<8){parts.unshift(parent.name);parent=byId.get(parent.parent_id);}
 return parts.join(" / ")+" ("+unit.kind+")";
}
function renderScopeRows(){
 const root=$("#scopeRows");
 const labels={"employees.read":"عرض الموظفين","employees.write":"إدارة الموظفين","org.read":"عرض الهيكل","requests.read":"عرض طلبات الباج","requests.review":"مراجعة طلبات الباج","requests.print":"طباعة الباج","badges.condition":"تحديث حالة الباج","badges.revoke":"إلغاء صلاحية الباج"};
 root.innerHTML=managedScopes.map((s,index)=>{const unit=scopeUnits.find(x=>x.id===s.org_unit_id);const location=unit?scopeUnitLabel(unit):(s.org_unit||s.org_unit_id);return "<div class='actions'><span>"+esc(labels[s.permission_key]||s.permission_key)+" — "+esc(location)+"</span><button type='button' class='secondary' data-remove-scope='"+index+"'>إزالة</button></div>";}).join("")||"<p class='muted'>لا توجد نطاقات مضافة لهذا الحساب.</p>";
 root.querySelectorAll("[data-remove-scope]").forEach(button=>button.onclick=()=>{managedScopes.splice(Number(button.dataset.removeScope),1);renderScopeRows();});
}
$("#addScopeGrant").onclick=()=>{
 const id=$("#managedAccount").value,key=$("#scopePermission").value,unitId=$("#scopeOrgUnit").value;
 if(!id||!unitId){$("#permissionFeedback").textContent="اختر حساباً ووحدة تنظيمية أولاً.";return;}
 const permissionBox=$("#permissionChoices [data-permission='"+key+"']");
 if(!permissionBox?.checked){$("#permissionFeedback").textContent="فعّل الصلاحية المقابلة أولاً ثم أضف نطاقها.";return;}
 if(managedScopes.some(s=>s.permission_key===key&&s.org_unit_id===unitId))return;
 const unit=scopeUnits.find(x=>x.id===unitId);
 managedScopes.push({permission_key:key,org_unit_id:unitId,org_unit:unit?.name||unitId});
 renderScopeRows();
};
$("#managedAccount").addEventListener("change",renderPermissionEditor);
$("#saveAccountPermissions").addEventListener("click",async()=>{
 const id=$("#managedAccount").value;
 if(!id)return;
 const feedback=$("#permissionFeedback");
 const permissions=[...$("#permissionChoices").querySelectorAll("[data-permission]:checked")].map(x=>x.dataset.permission);
 try{
  const display_name=$("#managedDisplayName").value.trim();
  await api("/api/admin/users/"+encodeURIComponent(id),{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({display_name})});
  const account=managedUsers.find(x=>x.id===id);
  if(!account?.assigned_role_code)await api("/api/admin/users/"+encodeURIComponent(id)+"/permissions",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({permissions})});
  const allowedScopes=account?.assigned_role_code?account.permissions:permissions;
  const scopes=managedScopes.filter(s=>allowedScopes.includes(s.permission_key)).map(s=>({permission_key:s.permission_key,org_unit_id:s.org_unit_id}));
  await api("/api/admin/users/"+encodeURIComponent(id)+"/scopes",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({scopes})});
  feedback.textContent=account?.assigned_role_code?"تم حفظ الاسم ونطاقات الدور. صلاحيات الدور ثابتة.":"تم حفظ الصلاحيات والاسم الظاهر.";
  feedback.className="ok";
  await loadPermissionManagement();
 }catch(error){feedback.textContent="تعذر الحفظ: "+error.message;feedback.className="error";}
});
$("#disableManagedAccount").addEventListener("click",async()=>{
 const id=$("#managedAccount").value;
 const account=managedUsers.find(x=>x.id===id);
 if(!account||!account.active)return;
 if(!await adminDialog({title:"إيقاف الحساب",message:"سيتم إيقاف الحساب وإنهاء جلساته الحالية."}))return;
 try{
  await api("/api/admin/users/"+encodeURIComponent(id)+"/disable",{method:"POST"});
  $("#permissionFeedback").textContent="تم إيقاف الحساب.";
  $("#permissionFeedback").className="ok";
  await loadPermissionManagement();await loadHrUsers();
 }catch(error){$("#permissionFeedback").textContent=error.message;$("#permissionFeedback").className="error";}
});
async function loadHrUsers(){try{const d=await api("/api/admin/users");const users=(d.users||[]).filter(x=>x.role==="hr_manager");$("#hrRows").innerHTML=users.map(x=>"<tr><td>"+esc(x.display_name)+"</td><td>"+esc(x.username)+"</td><td>"+(x.assigned_role_code==="badge_operator"?"مسؤول إصدار الباج":x.assigned_role_code||"مدير الموارد البشرية")+"</td><td>"+(x.active?"فعال":"موقوف")+"</td><td>"+(x.active?"<button data-disable-hr='"+esc(x.id)+"'>إيقاف الحساب</button>":"<button data-enable-hr='"+esc(x.id)+"'>إعادة تفعيل الحساب</button>")+"</td></tr>").join("");$("#hrRows").querySelectorAll("[data-disable-hr]").forEach(b=>b.onclick=async()=>{if(!await adminDialog({title:"إيقاف الحساب",message:"سيتم إيقاف الحساب وإنهاء جلساته الحالية."}))return;try{await api("/api/admin/users/"+b.dataset.disableHr+"/disable",{method:"POST"});msg("تم إيقاف الحساب.",true);await loadHrUsers();}catch(e){msg(e.message)}});$("#hrRows").querySelectorAll("[data-enable-hr]").forEach(b=>b.onclick=async()=>{if(!await adminDialog({title:"إعادة تفعيل الحساب",message:"ستبقى صلاحيات الحساب الحالية كما هي."}))return;try{await api("/api/admin/users/"+b.dataset.enableHr+"/enable",{method:"POST"});msg("تمت إعادة تفعيل الحساب.",true);await loadHrUsers();}catch(e){msg(e.message)}});await loadPermissionManagement();}catch(e){msg(e.message)}}
$("#addHr").onclick=async()=>{const role=$("#hrRole")?.value||"hr_manager";try{await api("/api/admin/users",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:$("#hrUser").value,password:$("#hrPass").value,display_name:$("#hrDisplay").value,role})});msg(role==="badge_operator"?"تم إنشاء حساب مسؤول إصدار الباج. عيّن له النطاق التنظيمي قبل الاستخدام.":"تم إنشاء حساب مدير الموارد البشرية.",true);loadHrUsers();}catch(e){msg(e.message)}};
$("#reloadRequests").onclick=loadRequests;

function initializeResponsiveAdminTables(){
 const enhance=table=>{
  if(!table.closest(".table-wrap"))return;
  const headers=[...table.querySelectorAll("thead th")].map(cell=>cell.textContent.trim());
  table.querySelectorAll("tbody tr").forEach(row=>{
   [...row.cells].forEach((cell,index)=>{
    if(!cell.hasAttribute("data-label")&&headers[index])cell.setAttribute("data-label",headers[index]);
   });
  });
 };
 document.querySelectorAll(".table-wrap table").forEach(table=>{
  enhance(table);
  const body=table.tBodies[0];if(!body||body.dataset.responsiveObserver)return;
  body.dataset.responsiveObserver="1";
  new MutationObserver(()=>enhance(table)).observe(body,{childList:true,subtree:true});
 });
}
initializeResponsiveAdminTables();
// Register the public PWA shell for employees as well as administrators.
function registerPwaServiceWorker(){
 if(!("serviceWorker" in navigator))return;
 if(!(location.protocol === "https:" || location.hostname === "localhost"))return;
 if(navigator.connection&&navigator.connection.saveData)return;
 const register=()=>navigator.serviceWorker.register("/sw.js",{scope:"/"}).catch(()=>{});
 if(document.readyState==="complete"){
  if("requestIdleCallback" in window)requestIdleCallback(register,{timeout:5000});
  else setTimeout(register,2500);
 }else{
  window.addEventListener("load",()=>{
   if("requestIdleCallback" in window)requestIdleCallback(register,{timeout:5000});
   else setTimeout(register,2500);
  },{once:true});
 }
}
registerPwaServiceWorker();
// Restore foreground FCM handling after reload only for devices that already granted notification permission.
if ("Notification" in window && Notification.permission === "granted") {
 pushModulePromise=import("/push.js").catch(()=>null);
}
refreshAuth();


// Network state guidance: distinguish cached shell availability from server operations.
function initializeNetworkStatus(){
 const host=document.querySelector("#networkStatus");
 if(!host)return;
 const update=()=>{
  const online=navigator.onLine;
  host.hidden=online;
  host.textContent=online
   ?"انقطع الاتصال بالإنترنت. قد تبقى واجهة المنصة ظاهرة، لكن تسجيل الدخول والتحقق ورفع الطلبات وحفظ التغييرات تحتاج اتصالاً بالخادم. لا تغلق الصفحة إذا كان لديك عمل غير محفوظ."
   :"";
  host.setAttribute("role","status");
  host.setAttribute("aria-live","polite");
 };
 window.addEventListener("offline",update);
 window.addEventListener("online",()=>{
  update();
  if(typeof msg==="function")msg("عاد الاتصال بالإنترنت. تحقق من حالة أي عملية لم يظهر تأكيد نجاحها قبل إعادة إرسالها.",true);
 });
 update();
}
initializeNetworkStatus();

// Client-side filtering for administrative tables; only filters rows already
// returned by the authorized API and never broadens the user's server access.
function normalizeTableSearch(value){
 return String(value||"").normalize("NFKC").replace(/[\u064B-\u065F\u0670\u0640]/g,"").toLocaleLowerCase().trim();
}
function initializeAdminTableSearch(){
 const tables=[
  ["employeeSearch","employeeRows","موظف"],
  ["auditSearch","auditRows","سجل"],
  ["hrSearch","hrRows","حساب"],
  ["designSearch","designRows","تصميم"],
  ["requestSearch","requestRows","طلب"]
 ];
 for(const [inputId,bodyId,itemLabel] of tables){
  const input=$("#"+inputId),body=$("#"+bodyId);
  if(!input||!body||input.dataset.searchReady==="1")continue;
  input.dataset.searchReady="1";
  input.setAttribute("aria-controls",bodyId);
  const status=document.createElement("p");
  status.className="muted table-search-status";
  status.setAttribute("role","status");
  status.setAttribute("aria-live","polite");
  status.id=bodyId+"SearchStatus";
  input.insertAdjacentElement("afterend",status);
  const apply=()=>{
   const query=normalizeTableSearch(input.value);
   let visible=0,total=0;
   for(const row of [...body.rows]){
    if(row.dataset.searchEmpty==="1")continue;
    total++;
    const match=!query||normalizeTableSearch(row.textContent).includes(query);
    row.hidden=!match;
    if(match)visible++;
   }
   input.setAttribute("aria-label",input.labels?.[0]?.textContent||"بحث");
   input.dataset.visibleRows=String(visible);
   status.textContent=query
    ? (visible+" من "+total+" "+itemLabel+" مطابق للبحث")
    : (total+" "+itemLabel+(total===1?"":"ات")+" معروضة");
   let empty=body.querySelector("tr[data-search-empty='1']");
   if(query&&visible===0){
    if(!empty){empty=document.createElement("tr");empty.dataset.searchEmpty="1";const cell=document.createElement("td");cell.colSpan=Math.max(1,body.closest("table")?.querySelectorAll("thead th").length||1);cell.textContent="لا توجد نتائج مطابقة. جرّب كلمة بحث أخرى.";empty.append(cell);body.append(empty);}
    empty.hidden=false;
   }else if(empty){empty.remove();}
  };
  input.addEventListener("input",apply);
  new MutationObserver(apply).observe(body,{childList:true,subtree:true,characterData:true});
  apply();
 }
}
initializeAdminTableSearch();

// Prevent duplicate submissions and make network actions explicit to keyboard
// and screen-reader users. Original labels are restored even after failures.
function setButtonBusy(button,busy,label){
 if(!button)return;
 if(busy){
  if(!button.dataset.idleLabel)button.dataset.idleLabel=button.textContent;
  button.disabled=true;
  button.setAttribute("aria-busy","true");
  if(label)button.textContent=label;
 }else{
  button.disabled=false;
  button.removeAttribute("aria-busy");
  if(button.dataset.idleLabel){button.textContent=button.dataset.idleLabel;delete button.dataset.idleLabel;}
 }
}
function initializeLoginExperience(){
 const button=$("#login"),password=$("#password"),username=$("#username");
 if(!button||!password||button.dataset.uxReady==="1")return;
 button.dataset.uxReady="1";
 const toggle=document.createElement("button");
 toggle.type="button";toggle.className="secondary password-toggle";
 toggle.textContent="إظهار كلمة المرور";toggle.setAttribute("aria-controls","password");
 toggle.setAttribute("aria-pressed","false");
 password.insertAdjacentElement("afterend",toggle);
 toggle.addEventListener("click",()=>{
  const visible=password.type==="password";
  password.type=visible?"text":"password";
  toggle.textContent=visible?"إخفاء كلمة المرور":"إظهار كلمة المرور";
  toggle.setAttribute("aria-pressed",String(visible));
  password.focus();
 });
 const caps=document.createElement("p");
 caps.className="muted";caps.hidden=true;caps.setAttribute("role","status");
 password.insertAdjacentElement("afterend",caps);
 password.addEventListener("keyup",event=>{caps.hidden=!event.getModifierState?.("CapsLock");caps.textContent=caps.hidden?"":"تنبيه: زر Caps Lock مفعّل.";});
 const submit=()=>button.click();
 [username,password].forEach(field=>field.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();submit();}}));
}
initializeLoginExperience();

// Owner-authorized aggregate Firebase Analytics; the module provides a browser-level opt-out.
import("/analytics.js").catch(() => {});
