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
  if(error instanceof TypeError) throw new Error("network_error");
  throw error;
 } finally { clearTimeout(timeout); }
}
function show(id){document.querySelectorAll(".view").forEach(x=>x.hidden=true);$(id).hidden=false;}
function initializePanelPages(panelSelector){
 const panel=$(panelSelector);
 if(!panel||panel.dataset.pagesReady==="1")return;
 const nav=panel.querySelector(".dashboard-nav");
 if(!nav)return;
 const links=[...nav.querySelectorAll("a[href^='#']")];
 const navIcons={employeesSection:"♙",importSection:"⇧",directorySection:"▤",statsSection:"▥",usersSection:"♙",auditSection:"◷",hrAccountsSection:"♧",orgSection:"⌂",brandingSection:"✦",designsSection:"▧",requestsSection:"▣"};
 for(const link of nav.querySelectorAll("a[href^='#']")){const id=link.getAttribute("href").slice(1),glyph=navIcons[id];if(glyph&&!link.querySelector(".nav-icon")){const icon=document.createElement("span");icon.className="nav-icon";icon.setAttribute("aria-hidden","true");icon.textContent=glyph;link.prepend(icon);}}
 const entries=links.map(link=>({link,target:panel.querySelector(link.getAttribute("href"))})).filter(item=>item.target);
 if(!entries.length)return;
 const navTools=document.createElement("div");
 navTools.className="dashboard-nav-tools";
 const search=document.createElement("input");
 search.type="search";
 search.className="dashboard-nav-search";
 search.placeholder="ابحث في أقسام لوحة التحكم";
 search.setAttribute("aria-label","البحث عن قسم في لوحة التحكم");
 search.autocomplete="off";
 const breadcrumb=document.createElement("nav");
 breadcrumb.className="dashboard-breadcrumb";
 breadcrumb.setAttribute("aria-label","الموقع الحالي في لوحة التحكم");
 const breadcrumbText=document.createElement("span");
 breadcrumbText.textContent="لوحة التحكم";
 const breadcrumbCurrent=document.createElement("strong");
 breadcrumb.append(breadcrumbText,document.createTextNode(" / "),breadcrumbCurrent);
 const searchStatus=document.createElement("p");
 searchStatus.className="dashboard-nav-search-status";
 searchStatus.setAttribute("role","status");
 searchStatus.setAttribute("aria-live","polite");
 nav.parentNode.insertBefore(navTools,nav);
 navTools.append(search,breadcrumb,searchStatus);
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
  breadcrumbCurrent.textContent=selected.querySelector("h2,h3,h4")?.textContent?.trim()||selected.dataset.pageId;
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
 const filterLinks=()=>{
  const query=search.value.trim().toLocaleLowerCase();
  let visible=0;
  entries.forEach(({link})=>{
   const match=!query||link.textContent.toLocaleLowerCase().includes(query);
   link.hidden=!match;
   if(match)visible++;
  });
  searchStatus.textContent=query?(visible?("الأقسام المطابقة: "+visible):"لا توجد أقسام مطابقة."):"";
 };
 search.addEventListener("input",filterLinks);
 search.addEventListener("keydown",event=>{
  if(event.key!=="Enter")return;
  const first=entries.find(({link})=>!link.hidden);
  if(first){event.preventDefault();first.link.click();}
 });
 links.forEach(link=>link.addEventListener("click",event=>{
  event.preventDefault();
  search.value="";
  filterLinks();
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
 const isSystemAdmin=panelSelector==="#adminPanel";
 const grants=window.employeePermissions||new Set();
 const tasks={
  statsSection:()=>{if(isSystemAdmin||grants.has("stats.read"))loadStats();},
  requestsSection:()=>{if(isSystemAdmin||grants.has("requests.read"))loadRequests();},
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
  ["requestsSection",grants.has("requests.read")]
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
}
window.addEventListener("popstate",()=>{
 const visiblePanel=$("#adminPanel:not([hidden])")||$("#hrPanel:not([hidden])");
 if(visiblePanel&&visiblePanel._activatePage)visiblePanel._activatePage(location.hash.slice(1));
});

let verifiedToken=null, cameraStream=null, idCaptured=false, pushModulePromise=null;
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
 try{const d=await api("/api/auth/me");window.currentUser=d.user||null;if(d.user){const p=await api("/api/auth/permissions");const grants=new Set(p.permissions||[]);window.employeePermissions=grants;window.canWriteEmployees=d.user.role==="system_admin"||grants.has("employees.write");window.canReadEmployees=d.user.role==="system_admin"||grants.has("employees.read");window.canReadOrg=d.user.role==="system_admin"||grants.has("org.read");$("#who").textContent=d.user.display_name+" – "+(d.user.role==="system_admin"?"مسؤول النظام":"مدير الموارد البشرية");show("#staff");$("#loginBox").hidden=true;$("#verifyPanel").hidden=true;$("#bootstrapPanel").hidden=true;$("#staff").hidden=false;$("#hrPanel").hidden=!(d.user.role==="system_admin"||(d.user.role==="hr_manager"&&grants.has("employees.read")));$("#adminPanel").hidden=d.user.role!=="system_admin";if(d.user.role==="system_admin"){initializeAdminPages(true,false);}if(d.user.role==="hr_manager"){initializeAdminPages(false,true);applyDelegatedDashboardAccess(grants);/* Section data is loaded on demand when its page becomes visible. */const canWrite=grants.has("employees.write");["#addEmployee","#cancelEmployeeEdit","#excelFile","#confirmExcelImport","#cancelExcelImport","#downloadExcelTemplate"].forEach(sel=>{const node=$(sel);if(node)node.hidden=!canWrite;});const importSection=$("#importSection");if(importSection&&!canWrite)importSection.hidden=true;const employeeForm=$("#empNo")?.closest(".grid");if(employeeForm)employeeForm.hidden=!canWrite;}return;}}catch(error){
  if(error?.status===401){
   $("#loginBox").hidden=false;$("#verifyPanel").hidden=false;$("#requestPanel").hidden=true;$("#staff").hidden=true;
   return;
  }
  $("#loginBox").hidden=true;$("#verifyPanel").hidden=true;$("#requestPanel").hidden=true;$("#staff").hidden=true;
  const reason=error?.message==="network_error"?"تعذر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة.":
   error?.message==="request_timeout"?"استغرق الخادم وقتاً أطول من المتوقع. لم يتم تأكيد حالة تسجيل الدخول؛ أعد المحاولة.":
   "خدمة تسجيل الدخول غير متاحة مؤقتاً. لم يتم تسجيل خروجك تلقائياً؛ أعد المحاولة لاحقاً.";
  msg(reason+" لا تعِد إرسال أي طلب سابق قبل التحقق من حالته.",false);
  return;
 }
 $("#loginBox").hidden=false;$("#verifyPanel").hidden=false;$("#requestPanel").hidden=true;$("#staff").hidden=true;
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
  const labels={active:"الباج صالح وسليم.",lost:"الباج مفقود وموقوف.",damaged:"الباج تالف وموقوف.",replaced:"الباج مستبدل وغير صالح.",expired:"انتهت صلاحية الباج.",not_issued:"لم يتم إصدار الباج بعد.",not_found:"رقم الباج غير موجود.",inactive:"الباج غير فعال.",invalid_number:"صيغة رقم الباج غير صحيحة."};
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
  const scale=Math.min(canvas.width/width,canvas.height/height);
  const drawWidth=width*scale,drawHeight=height*scale;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,(canvas.width-drawWidth)/2,(canvas.height-drawHeight)/2,drawWidth,drawHeight);
  canvas.hidden=false;return true;
 }finally{if(bitmap&&typeof bitmap.close==="function")bitmap.close();}
}
function clearPortraitPreview(){
 const canvas=$("#portraitPreview"),ctx=canvas.getContext("2d");
 ctx.clearRect(0,0,canvas.width,canvas.height);canvas.hidden=true;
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
    if(liveOcrActive&&cameraStream)liveOcrTimer=setTimeout(scan,2200);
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

let verifiedPurpose="badge_request";
function workplaceOptionLabel(unit,all){
 const byId=new Map(all.map(item=>[item.id,item])),parts=[unit.name];let parent=byId.get(unit.parent_id),depth=0;
 while(parent&&depth++<8){parts.unshift(parent.name);parent=byId.get(parent.parent_id);}
 return parts.join(" / ");
}
$("#verificationPurpose").addEventListener("change",()=>{
 const update=$("#verificationPurpose").value==="portrait_update";
 $("#portraitUpdatePhonePanel").hidden=!update;
 $("#verificationPhone").required=update;
});
$("#verify").onclick=async()=>{try{
 const full_name=$("#fullName").value.trim(),national_id=$("#nationalId").value.trim();
 const purpose=$("#verificationPurpose").value,phone_number=$("#verificationPhone").value.trim();
 if(!idCaptured)throw Error("يجب التقاط صورة البطاقة الوطنية مباشرة بالكاميرا أولاً.");
 if(!full_name||!national_id)throw Error("أدخل الاسم والرقم الوطني بعد مراجعة قراءة البطاقة.");
 if(purpose==="portrait_update"&&!phone_number)throw Error("أدخل رقم الهاتف المسجل لدى الدائرة.");
 const d=await api("/api/employee/verify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({full_name,national_id,purpose,...(purpose==="portrait_update"?{phone_number}:{})})});
 verifiedToken=d.verification_token;verifiedPurpose=d.purpose||purpose;window.badgeVerificationToken=verifiedToken;
 $("#verifiedName").textContent=d.employee.full_name+" – "+d.employee.employee_number;
 if(verifiedPurpose==="badge_request"){
  const units=d.org_units||[],workplace=$("#requestWorkplace");
  workplace.innerHTML="<option value=''>اختر القطاع / الشعبة / المركز الصحي / الوحدة</option>"+units.map(unit=>"<option value='"+esc(unit.id)+"'>"+esc(workplaceOptionLabel(unit,units))+" ("+esc(orgKindLabel(unit.kind))+")</option>").join("");
  if(d.employee.org_unit_id&&units.some(unit=>unit.id===d.employee.org_unit_id))workplace.value=d.employee.org_unit_id;
  $("#workplacePanel").hidden=false;$("#requestPushPanel").hidden=false;$("#requestPanelTitle").textContent="تقديم طلب الباج";
  $("#requestPhone").required=true;$("#submitRequest").textContent="إرسال الطلب إلى الإدارة";
  msg("تمت مطابقة بياناتك. اختر مكان العمل الفعلي ثم أكمل صورة الباج.",true);
 }else{
  $("#workplacePanel").hidden=true;$("#requestPushPanel").hidden=true;$("#requestPanelTitle").textContent="تحديث صورة الباج القائم";
  $("#requestPhone").required=false;$("#submitRequest").textContent="حفظ الصورة الجديدة على الباج";
  msg("تم التحقق من الاسم والرقم الوطني ورقم الهاتف المسجل. التقط الصورة الجديدة.",true);
 }
 $("#requestPanel").hidden=false;$("#verifyPanel").hidden=true;
 }catch(e){
  const errors={phone_does_not_match_employee_record:"رقم الهاتف لا يطابق الرقم المسجل لدى الدائرة.",active_badge_required_for_portrait_update:"لا يوجد باج فعال يمكن تحديث صورته."};
  msg(errors[e.message]||e.message);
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
$("#disablePush").onclick=async()=>{
 const button=$("#disablePush"),enableButton=$("#enablePush"),status=$("#pushStatus");
 try{
  button.disabled=true;status.textContent="جارٍ إيقاف إشعارات هذا الهاتف…";
  if(!pushModulePromise)pushModulePromise=import("/push.js");
  await pushModulePromise;
  await window.BadgePush.disable();
  button.hidden=true;button.disabled=false;enableButton.hidden=false;enableButton.disabled=false;
  enableButton.textContent="تفعيل إشعارات الهاتف مجاناً";
  status.textContent="تم إيقاف إشعارات هذا الجهاز.";
  status.className="ok";
 }catch(error){status.textContent=error.message||"تعذر إيقاف الإشعارات.";status.className="error";button.disabled=false;}
};
$("#installApp").onclick=async()=>{
 try{await window.BadgePush.install();}catch(error){msg(error.message);}
};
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
 const memory=Number(navigator.deviceMemory)||4;
 const cores=Number(navigator.hardwareConcurrency)||4;
 const constrained=memory<=2||cores<=2||(navigator.connection&&navigator.connection.saveData);
 const maxSide=constrained?1100:1500, quality=constrained?0.78:0.84;
 let blob=await processImageInWorker(file,maxSide,quality);
 if(!blob){
  const bitmap=await createImageBitmap(file);
  try{
   const scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height));
   const canvas=document.createElement("canvas");
   canvas.width=Math.max(1,Math.round(bitmap.width*scale));
   canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   const ctx=canvas.getContext("2d",{alpha:false});
   if(!ctx)throw Error("المتصفح لا يدعم معالجة الصور.");
   ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("تعذر تجهيز الصورة")),"image/jpeg",quality));
  }finally{bitmap.close();}
 }
 if(blob.size>5*1024*1024)throw Error("حجم الصورة بعد المعالجة أكبر من الحد المسموح.");
 return new File([blob],"employee-portrait.jpg",{type:"image/jpeg"});
}
$("#submitRequest").onclick=async()=>{const btn=$("#submitRequest");try{
 if(!verifiedToken||!window.portraitFile)throw Error("يجب التحقق واختيار الصورة الشخصية أولاً.");
 btn.disabled=true;btn.textContent="جارٍ تجهيز الصورة وحفظها…";
 const cleanPhoto=await sanitizePortrait(window.portraitFile),form=new FormData();
 form.append("verification_token",verifiedToken);form.append("portrait",cleanPhoto);
 if(verifiedPurpose==="portrait_update"){
  await api("/api/employee/portrait-update",{method:"POST",body:form});
  msg("تم تحديث صورة الباج القائم. لن يتغير رقم الباج أو حالة اعتماده.",true);
 }else{
  const phone=$("#requestPhone").value.trim(),workplace=$("#requestWorkplace").value;
  if(!/^((07[0-9]{9})|(\+9647[0-9]{9})|(009647[0-9]{9}))$/.test(phone.replace(/[\s().-]/g,"")))throw Error("أدخل رقم هاتف عراقي صحيحاً.");
  if(!workplace)throw Error("اختر مكان العمل قبل إرسال الطلب.");
  form.append("phone_number",phone);form.append("workplace_org_unit_id",workplace);
  await api("/api/employee/request",{method:"POST",body:form});
  msg("تم إرسال طلبك بنجاح، وهو بانتظار اعتماد الإدارة.",true);
 }
 verifiedToken=null;verifiedPurpose="badge_request";window.badgeVerificationToken=null;window.portraitFile=null;clearPortraitPreview();$("#portraitFile").value="";
 $("#requestPanel").hidden=true;$("#verifyPanel").hidden=false;idCaptured=false;
 }catch(e){
  const errors={request_already_pending:"لديك طلب باج قيد المراجعة بالفعل.",active_badge_already_exists:"لديك باج فعال حالياً. استخدم خيار تحديث الصورة أو إجراء الاستبدال عند الحاجة.",phone_does_not_match_employee_record:"رقم الهاتف لا يطابق الرقم المسجل لدى الدائرة."};
  msg(errors[e.message]||e.message);
 }finally{btn.disabled=false;btn.textContent=verifiedPurpose==="portrait_update"?"حفظ الصورة الجديدة على الباج":"إرسال الطلب إلى الإدارة";}
};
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
$("#login").onclick=async()=>{
 const button=$("#login"),name=$("#username").value.trim(),secret=$("#password").value;
 if(!name||!secret){msg("أدخل اسم المستخدم وكلمة المرور أولاً.");(!name?$("#username"):$("#password")).focus();return;}
 setButtonBusy(button,true,"جارٍ التحقق…");
 try{
  await api("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:name,password:secret})});
  $("#password").value="";
  msg("تم تسجيل الدخول.",true);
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
 const payload={employee_number:candidate.employee_number,full_name:candidate.full_name,national_id:candidate.national_id,phone_number:candidate.phone_number,job_title:$("#empTitle").value,org_unit_id:$("#empUnit").value||null};
 await api(id?"/api/hr/employees/"+id:"/api/hr/employees",{method:id?"PUT":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
 msg(id?"تم تحديث بيانات الموظف.":"تمت إضافة الموظف إلى السجل.",true);clearEmployeeForm();loadEmployees();
 }catch(e){msg("تعذر حفظ بيانات الموظف: "+e.message)}};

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
function renderOrgTree(targetId,units){
 const root=$(targetId);if(!root)return;
 const byParent=new Map();
 for(const unit of units){const key=unit.parent_id||"__root";if(!byParent.has(key))byParent.set(key,[]);byParent.get(key).push(unit);}
 const render=(parent,depth,seen)=> (byParent.get(parent)||[]).sort((x,y)=>x.name.localeCompare(y.name,"ar")).map(unit=>{
  if(seen.has(unit.id))return "";
  const next=new Set(seen);next.add(unit.id);
  const children=render(unit.id,depth+1,next);
  return "<li><span class='org-tree-node'><b>"+esc(orgKindLabel(unit.kind))+"</b> — "+esc(unit.name)+"</span>"+(children?"<ul>"+children+"</ul>":"")+"</li>";
 }).join("");
 const markup=render("__root",0,new Set());
 root.innerHTML=markup?"<ul>"+markup+"</ul>":"<p class='muted'>لا توجد وحدات ضمن النطاق المتاح.</p>";
}
function renderOrgDraftPreview(){
 const current=window.orgUnitCache||[],draft=current.map(x=>({...x}));
 const id=$("#orgEditId")?.value||"",name=$("#orgName")?.value.trim()||"",kind=$("#orgKind")?.value||"sector",parent=$("#parentUnit")?.value||null;
 if(name.length>=2){
  if(id){const item=draft.find(x=>x.id===id);if(item){item.name=name;item.parent_id=kind==="sector"?null:parent;}}
  else draft.push({id:"__draft__",name,kind,parent_id:kind==="sector"?null:parent});
 }
 renderOrgTree("#orgTreeCurrent",current);
 renderOrgTree("#orgTreeDraft",draft);
}
function renderOrgRows(){
 const units=window.orgUnitCache||[],byId=Object.fromEntries(units.map(x=>[x.id,x]));
 const q=($("#orgSearch")?.value||"").trim().toLocaleLowerCase();
 const rows=units.filter(x=>[x.name,x.kind,byId[x.parent_id]?.name].some(v=>String(v||"").toLocaleLowerCase().includes(q)));
 renderOrgDraftPreview();
 $("#orgRows").innerHTML=rows.length?rows.map(x=>"<tr><td>"+esc(x.name)+"</td><td>"+esc(orgKindLabel(x.kind))+"</td><td>"+esc(byId[x.parent_id]?.name||"—")+"</td><td>فعال</td><td><button data-org-edit='"+esc(x.id)+"'>تعديل</button> <button class='secondary' data-org-disable='"+esc(x.id)+"'>إيقاف</button></td></tr>").join(""):"<tr><td colspan='5'>لا توجد وحدات مطابقة.</td></tr>";
 $("#orgRows").querySelectorAll("[data-org-edit]").forEach(b=>b.onclick=()=>{
  const x=units.find(y=>y.id===b.dataset.orgEdit);if(!x)return;
  $("#orgEditId").value=x.id;$("#orgName").value=x.name;$("#orgKind").value=x.kind;$("#orgKind").disabled=true;
  refreshOrgParentOptions();$("#parentUnit").value=x.parent_id||"";$("#addOrgUnit").textContent="حفظ تعديل الوحدة";$("#cancelOrgEdit").hidden=false;renderOrgDraftPreview();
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
$("#orgKind")?.addEventListener("change",()=>{refreshOrgParentOptions();renderOrgDraftPreview();});
$("#orgName")?.addEventListener("input",renderOrgDraftPreview);
$("#parentUnit")?.addEventListener("change",renderOrgDraftPreview);
$("#orgSearch")?.addEventListener("input",renderOrgRows);
$("#cancelOrgEdit")?.addEventListener("click",()=>{$("#orgEditId").value="";$("#orgName").value="";$("#orgKind").disabled=false;$("#addOrgUnit").textContent="إضافة إلى الهيكل";$("#cancelOrgEdit").hidden=true;refreshOrgParentOptions();renderOrgDraftPreview();});

let employeeCursorStack=[null],employeePageIndex=0,employeeNextCursor=null,employeeTotal=0,employeeCounts={active:0,inactive:0},employeePageLoading=false;
function filteredEmployeeRows(){return window.employeeCache||[];}
function renderEmployeeDirectory(){
 const rows=filteredEmployeeRows();
 $("#employeeTotal").textContent=String(employeeTotal);
 $("#employeeActive").textContent=String(employeeCounts.active);
 $("#employeeInactive").textContent=String(employeeCounts.inactive);
 $("#employeeVisible").textContent=String(rows.length);
 $("#employeeRows").innerHTML=rows.length?rows.map(x=>{
  const actions=[];
  if(window.canWriteEmployees===true)actions.push("<button data-edit-emp='"+esc(x.id)+"'>تعديل</button> <button data-emp-toggle='"+esc(x.id)+"' data-active='"+(x.active?"0":"1")+"'>"+(x.active?"إيقاف / أرشفة":"إعادة تفعيل")+"</button>"+(!x.active&&window.currentUser?.role==="system_admin"?" <button class='secondary' data-emp-delete='"+esc(x.id)+"' aria-label='حذف نهائي للموظف'>🗑 حذف نهائي</button>":""));
  if(window.canWriteEmployees===true&&window.canReadOrg===true)actions.push("<button data-emp-move='"+esc(x.id)+"'>نقل</button>");
  if(window.canReadEmployees!==false)actions.push("<button class='secondary' data-emp-history='"+esc(x.id)+"'>السجل</button>");
  const values=[x.employee_number,x.full_name,x.job_title||"—",x.org_unit||"غير مرتبط",x.active?"فعال":"موقوف",actions.join(" ")||"—"];
  const labels=["الرقم الوظيفي","الاسم","العنوان الوظيفي","الوحدة","الحالة","الإجراء"];
  return "<tr>"+values.map((v,i)=>"<td data-label='"+labels[i]+"'>"+(i===5?v:esc(v))+"</td>").join("")+"</tr>";
 }).join(""):"<tr><td colspan='6'>لا توجد سجلات مطابقة للفلاتر الحالية.</td></tr>";
 const first=employeeTotal===0?0:employeePageIndex*Number($("#employeePageSize").value||50)+1;
 const last=first+rows.length-1;
 $("#employeeFilterStatus").textContent="عرض "+first+"–"+Math.max(first,last)+" من "+employeeTotal+" موظفاً. الصفحة "+(employeePageIndex+1)+".";
 $("#employeePrevPage").disabled=employeePageIndex===0||employeePageLoading;
 $("#employeeNextPage").disabled=!employeeNextCursor||employeePageLoading;
 $("#employeePageSize").disabled=employeePageLoading;
 $("#employeeRows").querySelectorAll("[data-edit-emp]").forEach(b=>b.onclick=()=>{
  const e=rows.find(x=>x.id===b.dataset.editEmp);if(!e)return;
  $("#employeeEditId").value=e.id;$("#empNo").value=e.employee_number;$("#empName").value=e.full_name;
  $("#empTitle").value=e.job_title||"";$("#empUnit").value=e.org_unit_id||"";$("#empUnit").disabled=true;$("#empNational").value="";
  $("#empPhone").value=e.phone_number||"";$("#addEmployee").textContent="حفظ التعديلات";$("#cancelEmployeeEdit").hidden=false;
  msg("اترك الرقم الوطني فارغاً للاحتفاظ بالرقم الحالي. تغيير الوحدة يتم من إجراء النقل حتى يُحفظ التاريخ.");
 });
 $("#employeeRows").querySelectorAll("[data-emp-toggle]").forEach(b=>b.onclick=async()=>{
  const activating=b.dataset.active==="1";
  const reason=activating?null:await adminDialog({title:"أرشفة / إيقاف الموظف",message:"اكتب سبب الإيقاف: نقل خارج الدائرة، تقاعد، وفاة، استقالة، أو سبب إداري آخر. سيبقى السجل محفوظاً للتدقيق.",mode:"text"});
  if(!activating&&!reason)return;
  if(activating&&!await adminDialog({title:"إعادة تفعيل الموظف",message:"هل تريد إعادة تفعيل هذا الموظف؟"}))return;
  try{await api("/api/hr/employees/"+encodeURIComponent(b.dataset.empToggle)+"/status",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({active:activating,...(!activating?{reason:reason.trim()}:{})})});msg(activating?"تمت إعادة تفعيل الموظف.":"تم إيقاف الموظف وحفظ سبب الإجراء.",true);await loadEmployees();await loadAudit();}
  catch(e){msg(e.message==="employee_deactivation_reason_required"?"سبب الإيقاف إلزامي.":e.message);}
 });
 $("#employeeRows").querySelectorAll("[data-emp-delete]").forEach(b=>b.onclick=async()=>{
  if(!await adminDialog({title:"حذف نهائي لموظف",message:"لن يسمح الحذف إذا كان للموظف أي طلب أو باج سابق أو سجل نقل تنظيمي. لا يمكن التراجع عن حذف السجل الأساسي. هل تريد المتابعة؟"}))return;
  b.disabled=true;
  try{await api("/api/hr/employees/"+encodeURIComponent(b.dataset.empDelete),{method:"DELETE"});msg("تم حذف سجل الموظف غير المرتبط بتاريخ باج أو نقل.",true);await loadEmployees();await loadAudit();}
  catch(e){
   const errors={employee_has_badge_history_archive_instead:"للموظف تاريخ باج؛ يجب إبقاء سجله مؤرشفاً وعدم حذفه.",employee_has_unit_history_archive_instead:"للموظف تاريخ نقل تنظيمي؛ يجب إبقاء سجله مؤرشفاً.",employee_must_be_inactive_before_delete:"أوقف الموظف أولاً مع تسجيل السبب.",system_admin_required_for_permanent_employee_delete:"الحذف النهائي متاح لمسؤول النظام فقط."};
   msg(errors[e.message]||e.message);
  }finally{b.disabled=false;}
 });
 $("#employeeRows").querySelectorAll("[data-emp-move]").forEach(b=>b.onclick=()=>{
  const e=rows.find(x=>x.id===b.dataset.empMove);if(!e)return;
  $("#moveEmployeeId").value=e.id;$("#moveEmployeeUnit").value=e.org_unit_id||"";$("#moveEmployeeReason").value="";
  $("#employeeMovePanel").hidden=false;$("#employeeHistoryPanel").hidden=true;
 });
 $("#employeeRows").querySelectorAll("[data-emp-history]").forEach(b=>b.onclick=()=>loadEmployeeHistory(b.dataset.empHistory));
}
async function loadEmployees(reset=true){
 if(employeePageLoading)return;
 if(reset){employeeCursorStack=[null];employeePageIndex=0;}
 employeePageLoading=true;$("#employeeFilterStatus").textContent="جارٍ تحميل سجلات الموظفين…";
 $("#employeePrevPage").disabled=true;$("#employeeNextPage").disabled=true;
 try{
  const params=new URLSearchParams({limit:$("#employeePageSize").value||"50",q:$("#employeeSearch").value.trim(),status:$("#employeeStatusFilter").value||"all",unit_id:$("#employeeUnitFilter").value==="all"?"":$("#employeeUnitFilter").value});
  const cursor=employeeCursorStack[employeePageIndex];if(cursor)params.set("cursor",cursor);
  const d=await api("/api/hr/employees?"+params.toString());
  window.employeeCache=d.employees||[];employeeTotal=Number(d.total||0);employeeCounts={active:Number(d.active||0),inactive:Number(d.inactive||0)};employeeNextCursor=d.next_cursor||null;
  const unitFilter=$("#employeeUnitFilter"),previous=unitFilter.value;
  if(window.canReadOrg===true){
   const org=await api("/api/org-units");
   const units=org.org_units||[];
   unitFilter.innerHTML="<option value='all'>كل الوحدات</option>"+units.map(x=>"<option value='"+esc(x.id)+"'>"+esc(x.name)+"</option>").join("");
  }else{
   const units=[...new Map(window.employeeCache.filter(x=>x.org_unit_id).map(x=>[x.org_unit_id,x.org_unit])).entries()];
   unitFilter.innerHTML="<option value='all'>كل الوحدات المتاحة</option>"+units.map(([id,name])=>"<option value='"+esc(id)+"'>"+esc(name||"وحدة غير مسماة")+"</option>").join("");
  }
  if([...unitFilter.options].some(x=>x.value===previous))unitFilter.value=previous;
  renderEmployeeDirectory();
 }catch(e){msg("تعذر تحميل سجل الموظفين: "+e.message);$("#employeeFilterStatus").textContent="تعذر تحميل البيانات. أعد المحاولة.";}
 finally{employeePageLoading=false;$("#employeePrevPage").disabled=employeePageIndex===0;$("#employeeNextPage").disabled=!employeeNextCursor;}
}
$("#employeePrevPage")?.addEventListener("click",async()=>{if(employeePageIndex>0){employeePageIndex--;await loadEmployees(false);}});
$("#employeeNextPage")?.addEventListener("click",async()=>{if(employeeNextCursor){employeeCursorStack[employeePageIndex+1]=employeeNextCursor;employeePageIndex++;await loadEmployees(false);}});
$("#employeePageSize")?.addEventListener("change",()=>loadEmployees(true));
let employeeSearchTimer=null;
$("#employeeSearch")?.addEventListener("input",()=>{clearTimeout(employeeSearchTimer);employeeSearchTimer=setTimeout(()=>loadEmployees(true),300);});
$("#employeeStatusFilter")?.addEventListener("change",()=>loadEmployees(true));
$("#employeeUnitFilter")?.addEventListener("change",()=>loadEmployees(true));
$("#clearEmployeeFilters")?.addEventListener("click",()=>{
 $("#employeeSearch").value="";$("#employeeStatusFilter").value="all";$("#employeeUnitFilter").value="all";loadEmployees(true);
});
$("#exportEmployeeCsv")?.addEventListener("click",()=>{
 const rows=filteredEmployeeRows();if(!rows.length){msg("لا توجد سجلات لتصديرها.");return;}
 const columns=[["employee_number","الرقم الوظيفي"],["full_name","الاسم الكامل"],["job_title","العنوان الوظيفي"],["org_unit","الوحدة"],["active","الحالة"]];
 const quote=value=>{let text=String(value??"");if(["=","+","-","@"].includes(text[0])||text[0]==="\t"||text[0]==="\r")text="'"+text;return '"'+text.replace(/"/g,'""')+'"';};
 const csv="\uFEFF"+[columns.map(x=>quote(x[1])).join(","),...rows.map(row=>columns.map(([key])=>quote(key==="active"?(row.active?"فعال":"موقوف"):row[key])).join(","))].join("\r\n");
 const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"})),link=document.createElement("a");
 link.href=url;link.download="Babylon-Employee-Directory-Page-"+(employeePageIndex+1)+".csv";document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 msg("تم تصدير الصفحة الحالية فقط ("+rows.length+" سجل)، دون الرقم الوطني أو الهاتف.",true);
});
$("#printEmployeeDirectory")?.addEventListener("click",()=>{
 const rows=filteredEmployeeRows();if(!rows.length){msg("لا توجد سجلات للطباعة.");return;}
 const table="<table dir='rtl'><thead><tr><th>الرقم الوظيفي</th><th>الاسم</th><th>العنوان الوظيفي</th><th>الوحدة</th><th>الحالة</th></tr></thead><tbody>"+rows.map(x=>"<tr>"+[x.employee_number,x.full_name,x.job_title||"—",x.org_unit||"غير مرتبط",x.active?"فعال":"موقوف"].map(v=>"<td>"+esc(v)+"</td>").join("")+"</tr>").join("")+"</tbody></table>";
 const win=window.open("","_blank","width=1000,height=760");if(!win){msg("حظر المتصفح نافذة الطباعة. اسمح بالنوافذ المنبثقة لهذا الموقع ثم أعد المحاولة.");return;}
 win.opener=null;win.document.write("<!doctype html><html lang='ar' dir='rtl'><meta charset='utf-8'><title>سجل الموظفين</title><style>body{font:14px Tahoma,Arial;padding:24px;color:#172b42}table{border-collapse:collapse;width:100%}th,td{border:1px solid #b8c5d2;padding:8px;text-align:right}th{background:#edf2f7}</style><h1>دائرة صحة بابل – سجل الموظفين</h1><p>الصفحة "+(employeePageIndex+1)+" · "+rows.length+" سجل</p>"+table+"<script>window.onload=()=>window.print()<"+"/script></html>");win.document.close();
});
async function loadEmployeeHistory(id){
 try{
  const d=await api("/api/hr/employees/"+encodeURIComponent(id)+"/history");
  $("#employeeHistoryRows").innerHTML=(d.history||[]).map(x=>"<tr><td>"+esc(x.org_unit||"غير مرتبط")+"</td><td>"+esc(x.valid_from||"—")+"</td><td>"+esc(x.valid_to||"حالي")+"</td><td>"+esc(x.reason||"—")+"</td><td>"+esc(x.changed_by||"ترحيل سابق")+"</td></tr>").join("")||"<tr><td colspan='5'>لا يوجد سجل تاريخي.</td></tr>";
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
 const detailRows=detail.rows||[];
 const skippedExisting=detailRows.filter(row=>(row.warnings||[]).includes("employee_already_registered_skipped")).length;
 const blockingRows=detailRows.filter(row=>(row.errors||[]).length>0).length;
 const newRows=Math.max(0,detailRows.length-skippedExisting-blockingRows);
 $("#excelSummary").textContent="دفعة "+id+" | إجمالي الصفوف: "+detail.batch.total_rows+" | موظفون جدد صالحون: "+newRows+" | موجودون مسبقاً وسيتم تجاوزهم: "+skippedExisting+" | صفوف تحتاج تصحيحاً: "+blockingRows+" | التحذيرات: "+detail.batch.warning_count;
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
  msg("تم اعتماد الدفعة: أضيف "+(approved.imported||0)+" موظفاً جديداً، وتم تجاوز "+(approved.skipped||0)+" موظفاً موجوداً مسبقاً. رقم الدفعة: "+activeEmployeeImportId,true);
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
async function loadDesigns(){try{
 const d=await api("/api/admin/designs");
 $("#designRows").innerHTML=d.designs.map(x=>{
  const action=x.active?"<button class='secondary' data-archive-design='"+esc(x.id)+"'>أرشفة التصميم</button>":(x.approved?"<button data-activate-design='"+esc(x.id)+"'>إعادة تفعيل</button>":"<button class='secondary' data-archive-design='"+esc(x.id)+"'>أرشفة نهائية من الاستخدام</button>");
  const deletion=!x.active&&Number(x.used_count||0)===0?" <button class='secondary' data-delete-design='"+esc(x.id)+"'>حذف نهائي</button>":(!x.active&&Number(x.used_count||0)>0?" <span class='muted'>مرتبط بباجات تاريخية</span>":"");
  return "<tr><td>"+esc(x.name)+"</td><td><button class='secondary' data-preview-front='"+esc(x.id)+"'>معاينة</button></td><td><button class='secondary' data-preview-back='"+esc(x.id)+"'>معاينة</button></td><td>"+(x.approved?"معتمد":"بانتظار الاعتماد")+"</td><td>"+(x.active?"فعال":"مؤرشف / غير فعال")+"</td><td>"+(!x.approved&&x.active?"<button data-design='"+esc(x.id)+"'>اعتماد</button> ":"")+action+deletion+"</td></tr>";
 }).join("");
 $("#designRows").querySelectorAll("[data-preview-front]").forEach(b=>b.onclick=()=>window.open("/api/admin/designs/"+encodeURIComponent(b.dataset.previewFront)+"/front","_blank","noopener"));
 $("#designRows").querySelectorAll("[data-preview-back]").forEach(b=>b.onclick=()=>window.open("/api/admin/designs/"+encodeURIComponent(b.dataset.previewBack)+"/back","_blank","noopener"));
 $("#designRows").querySelectorAll("[data-design]").forEach(b=>b.onclick=async()=>{await api("/api/admin/designs/"+encodeURIComponent(b.dataset.design)+"/approve",{method:"POST"});msg("تم اعتماد التصميم وتفعيله.",true);loadDesigns();});
 $("#designRows").querySelectorAll("[data-archive-design]").forEach(b=>b.onclick=async()=>{
  if(!await adminDialog({title:"أرشفة التصميم",message:"سيُمنع استخدام التصميم في إصدار باجات جديدة، مع الاحتفاظ بملفاته حتى تبقى الباجات التاريخية قابلة للمعاينة وإعادة الطباعة."}))return;
  try{await api("/api/admin/designs/"+encodeURIComponent(b.dataset.archiveDesign)+"/archive",{method:"POST"});msg("تمت أرشفة التصميم مع الاحتفاظ بملفاته التاريخية.",true);await loadDesigns();await loadAudit();}catch(e){msg(e.message);}
 });
 $("#designRows").querySelectorAll("[data-delete-design]").forEach(b=>b.onclick=async()=>{
  if(!await adminDialog({title:"حذف تصميم نهائياً",message:"لن يسمح الحذف إذا كان التصميم مرتبطاً بأي باج تاريخي. ستُحذف ملفات الوجهين نهائياً. هل تريد المتابعة؟"}))return;
  b.disabled=true;
  try{await api("/api/admin/designs/"+encodeURIComponent(b.dataset.deleteDesign)+"/delete",{method:"POST"});msg("تم حذف التصميم غير المستخدم وملفاته.",true);await loadDesigns();await loadAudit();}
  catch(e){msg(e.message==="design_has_historical_badge_references_archive_only"?"التصميم مرتبط بباجات تاريخية؛ يمكن أرشفته فقط.":e.message);}
  finally{b.disabled=false;}
 });
 $("#designRows").querySelectorAll("[data-activate-design]").forEach(b=>b.onclick=async()=>{
  if(!await adminDialog({title:"تفعيل التصميم",message:"سيصبح هذا التصميم هو التصميم النشط للطلبات الجديدة، وسيتم إيقاف التصميم النشط الحالي."}))return;
  try{await api("/api/admin/designs/"+encodeURIComponent(b.dataset.activateDesign)+"/activate",{method:"POST"});msg("تم تفعيل التصميم.",true);await loadDesigns();await loadAudit();}catch(e){msg(e.message);}
 });
 }catch(e){msg(e.message)}}

async function loadRequests(){try{
 const d=await api("/api/admin/requests");
 const labels={pending:"بانتظار الاعتماد",approved:"معتمد",rejected:"مرفوض",printed:"تمت الطباعة"};
 const conditionLabels={active:"✓ سليم",damaged:"⚠ تالف",lost:"⛔ مفقود",replaced:"↻ مستبدل"};
 $("#requestRows").innerHTML=d.requests.map(x=>{
  const issued=["approved","printed"].includes(x.status);
  const condition=x.badge_condition||"active";
  const conditionCell=issued?"<strong>"+(conditionLabels[condition]||"؟ غير محدد")+"</strong>":"—";
  const requestLabel=(labels[x.status]||esc(x.status))+(x.replacement_of_request_id?" – طلب استبدال":"");
  let actions="—";
  if(x.status==="pending") {
   actions="<button data-photo='"+esc(x.id)+"'>معاينة الصورة</button> <button data-approve='"+esc(x.id)+"'>اعتماد</button> <button data-reject='"+esc(x.id)+"'>رفض</button>";
  } else if(issued) {
   actions=(condition==="active"?"<button data-card='"+esc(x.id)+"'>"+(x.status==="printed"?"معاينة / إعادة طباعة":"معاينة الباج قبل الطباعة")+"</button> ":"<span class='error'>الطباعة موقوفة</span> ");
   if(condition!=="replaced"&&!x.replacement_pending) actions+="<button class='secondary' data-condition='"+esc(x.id)+"'>تحديث الحالة</button> <button class='secondary' data-revoke-badge='"+esc(x.id)+"' aria-label='إبطال الباج'>🗑 إبطال الباج</button> ";
   if(["damaged","lost"].includes(condition)) actions+=x.replacement_pending?"<span class='muted'>طلب استبدال قيد المراجعة</span>":"<button data-replace='"+esc(x.id)+"'>طلب استبدال</button>";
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
 $("#requestRows").querySelectorAll("[data-revoke-badge]").forEach(b=>b.onclick=async()=>{
  const note=await adminDialog({title:"إبطال الباج",message:"سيتم إبطال الباج ومنع اعتباره صالحاً عند مسح QR. سيبقى السجل محفوظاً للتدقيق ولا يُحذف التاريخ. اكتب سبب الإبطال.",mode:"text"});
  if(!note)return;
  try{await api("/api/admin/requests/"+encodeURIComponent(b.dataset.revokeBadge)+"/condition",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({condition:"replaced",note:note.trim()})});msg("تم إبطال الباج مع الاحتفاظ بسجل التدقيق.",true);await loadRequests();await loadAudit();}
  catch(e){msg(e.message);}
 });
 $("#requestRows").querySelectorAll("[data-condition]").forEach(b=>b.onclick=async()=>{
  const choice=await adminDialog({title:"تحديث حالة الباج",message:"اختر الحالة الجديدة.",mode:"choice",options:[{value:"active",label:"سليم"},{value:"damaged",label:"تالف"},{value:"lost",label:"مفقود"},{value:"replaced",label:"إبطال الباج"}]});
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

async function loadStats(){try{
 const d=await api("/api/admin/stats");
 const status=Object.fromEntries(d.requestsByStatus.map(x=>[x.status,x.n]));
 const units=d.orgUnits.reduce((sum,x)=>sum+x.n,0);
 const conditions=Object.fromEntries((d.badgeConditions||[]).map(x=>[x.badge_condition,x.n]));
 const cards=[["إجمالي الموظفين",d.employees],["الموظفون الفعالون",d.activeEmployees],["طلبات الباج",d.badgeRequests],["بانتظار الاعتماد",status.pending||0],["الباجات المعتمدة",status.approved||0],["الباجات السليمة",conditions.active||0],["الباجات التالفة",conditions.damaged||0],["الباجات المفقودة",conditions.lost||0],["الباجات المستبدلة",conditions.replaced||0],["المراكز والوحدات",units],["مديرو الموارد البشرية",d.activeHrManagers]];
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
 if(!account){target.innerHTML="<p class='muted'>اختر حساباً لتعديل صلاحياته.</p>";$("#managedDisplayName").value="";$("#disableManagedAccount").disabled=true;$("#deleteManagedAccount").disabled=true;$("#scopeEditor").hidden=true;managedScopes=[];return;}
 managedScopes=[];$("#scopeRows").textContent="جارٍ تحميل النطاقات…";
 $("#managedDisplayName").value=account.display_name;
 $("#disableManagedAccount").disabled=!account.active;$("#deleteManagedAccount").disabled=account.active||account.role!=="hr_manager";
 target.innerHTML=permissionCatalog.filter(p=>["employees.read","employees.write","org.read"].includes(p.key)).map(p=>"<label class='card' style='display:flex;align-items:center;gap:10px'><input type='checkbox' data-permission='"+esc(p.key)+"' "+(account.permissions.includes(p.key)?"checked":"")+" style='width:auto;min-height:auto'>"+esc(p.label)+"</label>").join("");
 $("#scopeEditor").hidden=account.role!=="hr_manager";
 if(account.role==="hr_manager")loadScopeEditor(account.id);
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
 const labels={"employees.read":"عرض الموظفين","employees.write":"إدارة الموظفين","org.read":"عرض الهيكل"};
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
  await api("/api/admin/users/"+encodeURIComponent(id)+"/permissions",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({permissions})});
  const scopes=managedScopes.filter(s=>permissions.includes(s.permission_key)).map(s=>({permission_key:s.permission_key,org_unit_id:s.org_unit_id}));
  await api("/api/admin/users/"+encodeURIComponent(id)+"/scopes",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({scopes})});
  feedback.textContent="تم حفظ الصلاحيات والاسم الظاهر.";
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
$("#deleteManagedAccount").addEventListener("click",async()=>{
 const id=$("#managedAccount").value;
 const account=managedUsers.find(x=>x.id===id);
 if(!account||account.active||account.role!=="hr_manager")return;
 if(!await adminDialog({title:"حذف نهائي لحساب الموارد البشرية",message:"سيُحذف الحساب المعطّل نهائياً فقط إذا لم تكن له سجلات تدقيق كمنفذ أو صلاحيات منحها. الحسابات ذات التاريخ الإداري تبقى محفوظة ويجب أرشفتها. هل تريد المتابعة؟"}))return;
 const button=$("#deleteManagedAccount");button.disabled=true;
 try{
  await api("/api/admin/users/"+encodeURIComponent(id)+"/delete",{method:"POST"});
  $("#permissionFeedback").textContent="تم حذف الحساب غير المرتبط بتاريخ تدقيق أو منح صلاحيات.";
  $("#permissionFeedback").className="ok";
  $("#managedAccount").value="";
  await loadPermissionManagement();await loadHrUsers();await loadAudit();
 }catch(error){
  const labels={user_must_be_disabled_before_delete:"أوقف الحساب أولاً قبل الحذف.",user_has_audit_or_grant_history_archive_only:"للحساب تاريخ تدقيق أو منح صلاحيات؛ لا يمكن حذفه حفاظاً على السجل الإداري.",cannot_delete_current_admin:"لا يمكن حذف حسابك الحالي."};
  $("#permissionFeedback").textContent=labels[error.message]||error.message;
  $("#permissionFeedback").className="error";
 }finally{button.disabled=false;}
});

async function loadHrUsers(){try{const d=await api("/api/admin/users");const users=(d.users||[]).filter(x=>x.role==="hr_manager");$("#hrRows").innerHTML=users.map(x=>"<tr><td>"+esc(x.display_name)+"</td><td>"+esc(x.username)+"</td><td>"+(x.active?"فعال":"موقوف")+"</td><td>"+(x.active?"<button data-disable-hr='"+esc(x.id)+"' aria-label='حذف أو إيقاف المستخدم'>🗑 إيقاف الحساب</button>":"<button data-enable-hr='"+esc(x.id)+"'>إعادة تفعيل الحساب</button>")+"</td></tr>").join("");$("#hrRows").querySelectorAll("[data-disable-hr]").forEach(b=>b.onclick=async()=>{if(!await adminDialog({title:"إيقاف الحساب",message:"سيتم إيقاف الحساب وإنهاء جلساته الحالية."}))return;try{await api("/api/admin/users/"+b.dataset.disableHr+"/disable",{method:"POST"});msg("تم إيقاف الحساب.",true);await loadHrUsers();}catch(e){msg(e.message)}});$("#hrRows").querySelectorAll("[data-enable-hr]").forEach(b=>b.onclick=async()=>{if(!await adminDialog({title:"إعادة تفعيل الحساب",message:"ستبقى صلاحيات الحساب الحالية كما هي."}))return;try{await api("/api/admin/users/"+b.dataset.enableHr+"/enable",{method:"POST"});msg("تمت إعادة تفعيل الحساب.",true);await loadHrUsers();}catch(e){msg(e.message)}});await loadPermissionManagement();}catch(e){msg(e.message)}}
$("#addHr").onclick=async()=>{try{await api("/api/admin/users",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:$("#hrUser").value,password:$("#hrPass").value,display_name:$("#hrDisplay").value,role:"hr_manager"})});msg("تم إنشاء حساب مدير الموارد البشرية.",true);loadHrUsers();}catch(e){msg(e.message)}};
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
