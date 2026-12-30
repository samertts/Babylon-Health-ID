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

const msg=(s,ok=false)=>{const e=$("#message");e.textContent=s;e.className=ok?"ok":"error";};
async function api(path,options={}) {
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort("request_timeout"),20000);
 try {
  const r=await fetch(path,{credentials:"same-origin",...options,signal:options.signal||controller.signal});
  const contentType=r.headers.get("content-type")||"";
  const data=contentType.includes("application/json")
   ? await r.json().catch(()=>({error:"invalid_json_response"}))
   : {error:"non_json_response"};
  if(!r.ok) throw new Error(data.error||("http_"+r.status));
  if(!contentType.includes("application/json")) throw new Error("non_json_response");
  return data;
 } catch(error) {
  if(error?.name==="AbortError"||controller.signal.aborted) throw new Error("request_timeout");
  if(error instanceof TypeError) throw new Error("network_error");
  throw error;
 } finally { clearTimeout(timeout); }
}
function show(id){document.querySelectorAll(".view").forEach(x=>x.hidden=true);$(id).hidden=false;}
let verifiedToken=null, cameraStream=null, idCaptured=false, pushModulePromise=null, portraitPreviewUrl=null;
async function refreshAuth(){
 try{
  const setup=await api("/api/setup/status");
  $("#bootstrapPanel").hidden=!(setup.bootstrap_available||!setup.database_schema_ready);
  $("#bootstrapAdmin").disabled=!(setup.database_schema_ready&&setup.bootstrap_configured);
  if(setup.bootstrap_available||!setup.database_schema_ready){
   const missing=[];
   if(!setup.database_schema_ready)missing.push("قاعدة D1 غير مهيأة أو لم تُطبّق عليها ترحيلات الجداول؛ لا يمكن إنشاء المسؤول قبل تهيئة المخطط.");
   if(!setup.bootstrap_configured)missing.push("BOOTSTRAP_SECRET غير متاح في بيئة Worker الحالية؛ احفظ السر ثم نفّذ Deploy.");
   if(!setup.identity_verification_configured)missing.push("NATIONAL_ID_PEPPER غير مضبوط؛ يلزم قبل التحقق من الموظفين.");
   if(!setup.private_storage_configured)missing.push("ربط التخزين BABYLON_HEALTH_FILES غير متاح.");
   $("#bootstrapReadiness").textContent=missing.length?missing.join(" "):"موارد التهيئة الأساسية متاحة. يمكنك إنشاء مسؤول النظام.";
   $("#bootstrapReadiness").className=missing.length?"error":"ok";
  }
 }catch{$("#bootstrapPanel").hidden=false;$("#bootstrapAdmin").disabled=true;$("#bootstrapReadiness").textContent="تعذر فحص إعدادات التهيئة أو الاتصال بقاعدة D1. تحقق من ربط DB وتطبيق الترحيلات قبل إنشاء المسؤول." ;$("#bootstrapReadiness").className="error";}
 try{const d=await api("/api/auth/me");if(d.user){$("#who").textContent=d.user.display_name+" – "+(d.user.role==="system_admin"?"مسؤول النظام":"مدير الموارد البشرية");show("#staff");$("#loginBox").hidden=true;$("#verifyPanel").hidden=true;$("#bootstrapPanel").hidden=true;$("#staff").hidden=false;$("#hrPanel").hidden=d.user.role!=="hr_manager";$("#adminPanel").hidden=d.user.role!=="system_admin";if(d.user.role==="system_admin"){loadStats();loadRequests();loadUnits();loadDesigns();loadHrUsers();loadAudit();}if(d.user.role==="hr_manager"){loadEmployees();loadUnits();}return;}}catch{}
 $("#loginBox").hidden=false;$("#verifyPanel").hidden=false;$("#requestPanel").hidden=true;$("#staff").hidden=true;
}
async function stopCamera(){if(cameraStream){cameraStream.getTracks().forEach(t=>t.stop());cameraStream=null;}["#idVideo","#portraitVideo"].forEach(s=>{const v=$(s);if(v)v.srcObject=null;});}
document.addEventListener("visibilitychange",()=>{if(document.hidden)stopCamera();});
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
 cameraStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"},audio:false});
 const v=$(videoId);v.srcObject=cameraStream;await v.play();
}
function snap(videoId,canvasId){
 const v=$(videoId),c=$(canvasId);if(!v.videoWidth)throw Error("الكاميرا غير جاهزة");
 c.width=v.videoWidth;c.height=v.videoHeight;c.getContext("2d").drawImage(v,0,0);
 return c;
}
async function ocrCanvas(canvas){
 const Tesseract=await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js","Tesseract");
 const result=await Tesseract.recognize(canvas,"ara+eng",{logger:m=>{if(m.status==="recognizing text")$("#ocrProgress").textContent=Math.round(m.progress*100)+"%";}});
 const text=result.data.text||"";$("#ocrText").value=text;
 const digits=text.replace(/[٠-٩]/g,c=>"٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[۰-۹]/g,c=>"۰۱۲۳۴۵۶۷۸۹".indexOf(c));
 const candidates=digits.match(/\d{8,20}/g)||[];
 if(candidates.length===1)$("#nationalId").value=candidates[0];
 return text;
}
$("#captureId").onclick=async()=>{try{await startCamera("#idVideo");$("#idCamera").hidden=false;}catch(e){msg("تعذر تشغيل الكاميرا: "+e.message)}};
$("#takeId").onclick=async()=>{try{const c=snap("#idVideo","#idCanvas");idCaptured=true;await stopCamera();$("#idCamera").hidden=true;await ocrCanvas(c);msg("اكتملت قراءة الصورة محلياً. راجع الرقم والاسم قبل التحقق.",true);}catch(e){msg(e.message)}};
$("#verify").onclick=async()=>{try{
 const full_name=$("#fullName").value.trim(),national_id=$("#nationalId").value.trim();
 if(!idCaptured)throw Error("يجب التقاط صورة البطاقة الوطنية مباشرة بالكاميرا أولاً.");
 if(!full_name||!national_id)throw Error("أدخل الاسم والرقم الوطني بعد مراجعة قراءة البطاقة.");
 const d=await api("/api/employee/verify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({full_name,national_id})});
 verifiedToken=d.verification_token;window.badgeVerificationToken=verifiedToken;$("#verifiedName").textContent=d.employee.full_name+" – "+d.employee.employee_number;
 $("#requestPanel").hidden=false;$("#verifyPanel").hidden=true;msg("تمت مطابقة بياناتك مع سجل الموظفين. أكمل الصورة الشخصية.",true);
 }catch(e){msg(e.message==="لم يتم العثور على اسمك أو رقمك الوطني"?"لم يتم العثور على اسمك أو رقمك الوطني":e.message)}};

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
$("#takePortrait").onclick=async()=>{try{const c=snap("#portraitVideo","#portraitCanvas");await stopCamera();$("#portraitCamera").hidden=true;c.toBlob(b=>{if(!b){msg("تعذر تجهيز الصورة");return;}window.portraitFile=new File([b],"portrait.jpg",{type:"image/jpeg"});if(portraitPreviewUrl)URL.revokeObjectURL(portraitPreviewUrl);portraitPreviewUrl=URL.createObjectURL(b);$("#portraitPreview").src=portraitPreviewUrl;$("#portraitPreview").hidden=false;},"image/jpeg",.88);}catch(e){msg(e.message)}};
$("#portraitFile").onchange=e=>{const f=e.target.files[0];if(f){window.portraitFile=f;if(portraitPreviewUrl)URL.revokeObjectURL(portraitPreviewUrl);portraitPreviewUrl=URL.createObjectURL(f);$("#portraitPreview").src=portraitPreviewUrl;$("#portraitPreview").hidden=false;}};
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
$("#submitRequest").onclick=async()=>{const btn=$("#submitRequest");try{if(!verifiedToken||!window.portraitFile)throw Error("يجب التحقق واختيار الصورة الشخصية أولاً.");btn.disabled=true;btn.textContent="جارٍ تجهيز الصورة وإرسال الطلب…";const cleanPhoto=await sanitizePortrait(window.portraitFile);const phone=$("#requestPhone").value.trim();if(!/^((07[0-9]{9})|(\+9647[0-9]{9})|(009647[0-9]{9}))$/.test(phone.replace(/[\s().-]/g,"")))throw Error("أدخل رقم هاتف عراقي صحيحاً.");const form=new FormData();form.append("verification_token",verifiedToken);form.append("portrait",cleanPhoto);form.append("phone_number",phone);await api("/api/employee/request",{method:"POST",body:form});verifiedToken=null;window.portraitFile=null;if(portraitPreviewUrl){URL.revokeObjectURL(portraitPreviewUrl);portraitPreviewUrl=null;}$("#portraitPreview").removeAttribute("src");$("#portraitPreview").hidden=true;$("#portraitFile").value="";$("#requestPanel").hidden=true;$("#verifyPanel").hidden=false;idCaptured=false;msg("تم إرسال طلبك بنجاح، وهو بانتظار اعتماد الإدارة.",true);}catch(e){const errors={request_already_pending:"لديك طلب باج قيد المراجعة بالفعل. لا يمكن إرسال طلب آخر حتى يُحسم الطلب الحالي."};msg(errors[e.message]||e.message)}finally{btn.disabled=false;btn.textContent="إرسال الطلب إلى الإدارة";}};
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
   unauthorized:"رفض الخادم سر التهيئة. تأكد أنه سر BOOTSTRAP_SECRET المحفوظ في بيئة Production، وليس Preview.",
   bootstrap_already_used:"التهيئة مستخدمة بالفعل أو يوجد حساب في قاعدة البيانات المرتبطة بهذا النشر.",
   invalid_admin_fields:"بيانات الحساب غير مطابقة للشروط.",
   server_not_configured:"إعداد BOOTSTRAP_SECRET غير موجود أو أقصر من 32 حرفاً في Worker الحالي.",
   database_schema_not_ready:"قاعدة D1 غير مهيأة بالكامل. طبّق جميع ملفات migrations بالترتيب ثم أعد تحميل الصفحة.",
   origin_not_allowed:"رفض الخادم مصدر الطلب. أعد فتح المنصة من عنوانها الرسمي.",
   network_error:"تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.",
   request_timeout:"لم يستجب الخادم خلال 20 ثانية. افحص حالة التهيئة قبل إعادة المحاولة.",
   non_json_response:"الخادم لم يُرجع JSON؛ قد تكون هناك مشكلة نشر أو خطأ داخلي في Worker.",
   invalid_json_response:"أعاد الخادم استجابة JSON غير مكتملة."
  };
  const detail=messages[error.message]||(/^http_\d+$/.test(error.message)?("استجاب الخادم برمز "+error.message.slice(5)+". راجع سجلات Worker لمعرفة السبب."):("فشل إنشاء الحساب: "+error.message));
  output.textContent=detail;output.className="error";msg(detail);
 }finally{button.disabled=false;button.textContent="إنشاء مسؤول النظام الأول";}
};
$("#login").onclick=async()=>{try{await api("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:$("#username").value,password:$("#password").value})});msg("تم تسجيل الدخول.",true);await refreshAuth();
if("serviceWorker" in navigator && !(navigator.connection&&navigator.connection.saveData))window.addEventListener("load",()=>{const register=()=>navigator.serviceWorker.register("/sw.js",{scope:"/"}).catch(()=>{});if("requestIdleCallback" in window)requestIdleCallback(register,{timeout:5000});else setTimeout(register,2500);},{once:true});}catch(e){msg("تعذر تسجيل الدخول. تحقق من البيانات أو صلاحية الحساب.")}};
$("#logout").onclick=async()=>{await api("/api/auth/logout",{method:"POST"});await refreshAuth();};
function clearEmployeeForm(){["#empNo","#empName","#empNational","#empTitle","#empPhone"].forEach(s=>$(s).value="");$("#empUnit").value="";$("#employeeEditId").value="";$("#addEmployee").textContent="إضافة موظف";$("#cancelEmployeeEdit").hidden=true;}
$("#cancelEmployeeEdit").onclick=clearEmployeeForm;
$("#addEmployee").onclick=async()=>{try{const id=$("#employeeEditId").value;const payload={employee_number:$("#empNo").value,full_name:$("#empName").value,national_id:$("#empNational").value,phone_number:$("#empPhone").value,job_title:$("#empTitle").value,org_unit_id:$("#empUnit").value||null};await api(id?"/api/hr/employees/"+id:"/api/hr/employees",{method:id?"PUT":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});msg(id?"تم تحديث بيانات الموظف.":"تمت إضافة الموظف إلى السجل.",true);clearEmployeeForm();loadEmployees();}catch(e){msg("تعذر حفظ بيانات الموظف: "+e.message)}};

async function loadUnits(){try{const d=await api("/api/org-units");const byId=Object.fromEntries(d.org_units.map(x=>[x.id,x]));const label=x=>{let parts=[x.name],p=byId[x.parent_id],n=0;while(p&&n++<4){parts.unshift(p.name);p=byId[p.parent_id];}return parts.join(" / ")+" ("+x.kind+")";};const opts="<option value=\"\">غير محدد</option>"+d.org_units.map(x=>"<option value=\""+esc(x.id)+"\">"+esc(label(x))+"</option>").join("");$("#empUnit").innerHTML=opts;$("#parentUnit").innerHTML=opts;const requestOpts="<option value=\"\">كل المواقع</option>"+d.org_units.map(x=>"<option value=\""+esc(x.id)+"\">"+esc(label(x))+"</option>").join("");const requestFilter=$("#requestOrgUnitFilter");if(requestFilter){const selected=requestFilter.value;requestFilter.innerHTML=requestOpts;requestFilter.value=selected;}const employeeFilter=$("#employeeOrgUnitFilter");if(employeeFilter){const selected=employeeFilter.value;employeeFilter.innerHTML=requestOpts;employeeFilter.value=selected;}}catch(e){msg(e.message)}}
async function exportEmployeesCsv(){
  const button=$("#exportEmployeesCsv");if(!button)return;
  button.disabled=true;const old=button.textContent;button.textContent="جارٍ تجهيز الملف…";
  try{
    const state=tablePagination.get("employeeRows")?.state;
    const params=new URLSearchParams({q:state?.q||""});
    const unit=$("#employeeOrgUnitFilter")?.value||"";if(unit)params.set("org_unit_id",unit);
    const response=await fetch("/api/hr/employees/export.csv?"+params.toString(),{credentials:"same-origin",headers:{"Accept":"text/csv"}});
    if(!response.ok){let message="تعذر تصدير السجل";try{const error=await response.json();message=error.error==="export_limit_exceeded"?"عدد السجلات يتجاوز الحد الآمن للتصدير (5000). استخدم البحث أو التصفية.":message;}catch{}throw new Error(message);}
    const blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement("a");
    link.href=url;link.download="employees-export.csv";document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    msg("تم تجهيز ملف CSV وفق البحث والتصفية الحاليين.",true);
  }catch(e){msg(e.message||"تعذر تصدير السجل");}
  finally{button.disabled=false;button.textContent=old;}
}
$("#exportEmployeesCsv")?.addEventListener("click",exportEmployeesCsv);

async function loadEmployees(){try{
 setTableLoader("employeeRows",loadEmployees);const requestVersion=beginTableRequest("employeeRows");const d=await api(tableUrl("/api/hr/employees","employeeRows"));if(!isCurrentTableRequest("employeeRows",requestVersion))return;window.employeeCache=d.employees;
 $("#employeeRows").innerHTML=d.employees.map(x=>"<tr><td>"+esc(x.employee_number)+"</td><td>"+esc(x.full_name)+"</td><td>"+esc(x.job_title||"")+"</td><td>"+(x.active?"فعال":"موقوف")+"</td><td><button class='secondary' data-view-emp='"+esc(x.id)+"'>التفاصيل</button> <button data-edit-emp='"+esc(x.id)+"'>تعديل</button> <button data-emp-toggle='"+esc(x.id)+"' data-active='"+(x.active?"0":"1")+"'>"+(x.active?"إيقاف":"إعادة تفعيل")+"</button></td></tr>").join("");
 updateTablePagination("employeeRows",d.pagination);$("#employeeRows").querySelectorAll("[data-view-emp]").forEach(b=>b.onclick=()=>{const e=window.employeeCache.find(x=>x.id===b.dataset.viewEmp);if(!e)return;let dialog=$("#employeeDetailsDialog");if(!dialog){dialog=document.createElement("dialog");dialog.id="employeeDetailsDialog";dialog.setAttribute("aria-labelledby","employeeDetailsTitle");dialog.style.cssText="width:min(560px,calc(100% - 28px));max-height:85vh;overflow:auto;border:1px solid #cbd5e1;border-radius:14px;padding:20px;box-shadow:0 18px 55px #0b254044";document.body.appendChild(dialog);}const fields=[["الرقم الوظيفي",e.employee_number],["الاسم الكامل",e.full_name],["العنوان الوظيفي",e.job_title||"غير محدد"],["رقم الهاتف",e.phone_number||"غير مسجل"],["الوحدة التنظيمية",e.org_unit||"غير محددة"],["حالة الموظف",e.active?"فعال":"موقوف"]];dialog.innerHTML="<h2 id='employeeDetailsTitle'>تفاصيل الموظف</h2><dl style='display:grid;grid-template-columns: minmax(110px,.7fr) 1.3fr;gap:9px;margin:16px 0'>"+fields.map(([label,value])=>"<dt style='font-weight:700;color:#475569'>"+esc(label)+"</dt><dd style='margin:0;overflow-wrap:anywhere'>"+esc(value)+"</dd>").join("")+"</dl><p class='muted'>لا يتم عرض الرقم الوطني أو بصمته أو مفاتيح الصور ضمن هذه النافذة.</p><button type='button' id='closeEmployeeDetails'>إغلاق</button>";dialog.showModal();$("#closeEmployeeDetails").onclick=()=>dialog.close();});$("#employeeRows").querySelectorAll("[data-edit-emp]").forEach(b=>b.onclick=()=>{const e=window.employeeCache.find(x=>x.id===b.dataset.editEmp);$("#employeeEditId").value=e.id;$("#empNo").value=e.employee_number;$("#empName").value=e.full_name;$("#empTitle").value=e.job_title||"";$("#empUnit").value=e.org_unit_id||"";$("#empNational").value="";$("#empPhone").value=e.phone_number||"";$("#addEmployee").textContent="حفظ التعديلات";$("#cancelEmployeeEdit").hidden=false;msg("اترك الرقم الوطني فارغاً للاحتفاظ بالرقم الحالي، أو أدخل رقماً جديداً. رقم الهاتف إلزامي.");});
 $("#employeeRows").querySelectorAll("[data-emp-toggle]").forEach(b=>b.onclick=async()=>{try{await api("/api/hr/employees/"+b.dataset.empToggle+"/status",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({active:b.dataset.active==="1"})});msg("تم تحديث حالة الموظف.",true);loadEmployees();}catch(e){msg(e.message)}});
 }catch(e){msg(e.message)}}

const tablePagination=new Map();
function setupTablePagination(inputId,bodyId){
 const input=$("#"+inputId),body=$("#"+bodyId);if(!input||!body)return;
 const host=body.closest(".table-wrap");if(!host)return;
 const controls=document.createElement("div");controls.className="table-pagination";controls.id=bodyId+"Pagination";controls.setAttribute("aria-label","التنقل بين صفحات الجدول");host.insertAdjacentElement("afterend",controls);
 const state={page:1,pageSize:25,q:"",reload:null,timer:null,total:0,totalPages:1};tablePagination.set(bodyId,{input,body,controls,state});
 input.addEventListener("input",()=>{state.q=input.value.trim();state.page=1;clearTimeout(state.timer);state.timer=setTimeout(()=>state.reload?.(),300);});
}
function tableUrl(path,bodyId){
 const s=tablePagination.get(bodyId)?.state;if(!s)return path;
 const params=new URLSearchParams({page:String(s.page),page_size:String(s.pageSize),q:s.q});
 if(bodyId==="employeeRows"){
  const orgUnitId=document.querySelector("#employeeOrgUnitFilter")?.value||"";
  if(orgUnitId)params.set("org_unit_id",orgUnitId);
 }
 if(bodyId==="requestRows"){
  const status=document.querySelector("#requestStatusFilter")?.value||"";
  const condition=document.querySelector("#requestConditionFilter")?.value||"";
  const orgUnitId=document.querySelector("#requestOrgUnitFilter")?.value||"";
  if(status)params.set("status",status);
  if(condition)params.set("condition",condition);
  if(orgUnitId)params.set("org_unit_id",orgUnitId);
 }
 return path+"?"+params.toString();
}
function setTableLoader(bodyId,reload){const s=tablePagination.get(bodyId)?.state;if(s)s.reload=reload;}
function beginTableRequest(bodyId){const s=tablePagination.get(bodyId)?.state;if(!s)return 0;s.requestVersion=(s.requestVersion||0)+1;return s.requestVersion;}
function isCurrentTableRequest(bodyId,version){return tablePagination.get(bodyId)?.state?.requestVersion===version;}
function updateTablePagination(bodyId,meta){
 const item=tablePagination.get(bodyId);if(!item)return;
 const {controls,state}=item;meta=meta||{};
 state.page=Number(meta.page)||state.page;state.pageSize=Number(meta.page_size)||state.pageSize;
 state.total=Number(meta.total)||0;state.totalPages=Math.max(1,Number(meta.total_pages)||1);
 controls.innerHTML="<div class='pagination-summary' role='status' aria-live='polite'>عرض "+(state.total?(state.page-1)*state.pageSize+1:0)+"–"+Math.min(state.page*state.pageSize,state.total)+" من "+state.total+" سجل</div>"+
  "<div class='pagination-actions'><label>عدد السجلات <select class='pagination-size' aria-label='عدد السجلات في الصفحة'><option value='10'>10</option><option value='25'>25</option><option value='50'>50</option><option value='100'>100</option></select></label>"+
  "<button type='button' class='secondary pagination-first' "+(state.page<=1?"disabled":"")+">الأولى</button><button type='button' class='secondary pagination-prev' "+(state.page<=1?"disabled":"")+">السابق</button>"+
  "<span class='pagination-current'>صفحة "+state.page+" من "+state.totalPages+"</span><button type='button' class='secondary pagination-next' "+(state.page>=state.totalPages?"disabled":"")+">التالي</button><button type='button' class='secondary pagination-last' "+(state.page>=state.totalPages?"disabled":"")+">الأخيرة</button></div>";
 const size=controls.querySelector(".pagination-size");size.value=String(state.pageSize);
 size.onchange=()=>{state.pageSize=Number(size.value);state.page=1;state.reload?.();};
 controls.querySelector(".pagination-first").onclick=()=>{state.page=1;state.reload?.();};
 controls.querySelector(".pagination-prev").onclick=()=>{state.page=Math.max(1,state.page-1);state.reload?.();};
 controls.querySelector(".pagination-next").onclick=()=>{state.page=Math.min(state.totalPages,state.page+1);state.reload?.();};
 controls.querySelector(".pagination-last").onclick=()=>{state.page=state.totalPages;state.reload?.();};
}
[["employeeSearch","employeeRows"],["auditSearch","auditRows"],["hrSearch","hrRows"],["designSearch","designRows"],["requestSearch","requestRows"]].forEach(([inputId,bodyId])=>setupTablePagination(inputId,bodyId));
function esc(s){return String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}
let stagedExcelRows=[];
function normalizeDigits(value){return String(value??"").replace(/[٠-٩]/g,c=>"٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[۰-۹]/g,c=>"۰۱۲۳۴۵۶۷۸۹".indexOf(c)).trim();}
function readExcelField(row,keys){const entries=Object.entries(row);for(const key of keys){const hit=entries.find(([k])=>String(k).trim().toLowerCase()===key.toLowerCase());if(hit&&String(hit[1]).trim()!=="")return String(hit[1]).trim();}return "";}
function renderExcelPreview(){
 const valid=stagedExcelRows.filter(x=>x.valid).length,invalid=stagedExcelRows.length-valid;
 $("#excelPreview").hidden=stagedExcelRows.length===0;
 $("#excelSummary").textContent="عدد السجلات: "+stagedExcelRows.length+" | صالحة: "+valid+" | تحتاج تصحيحاً: "+invalid;
 $("#confirmExcelImport").disabled=valid===0;
 $("#excelPreviewRows").innerHTML=stagedExcelRows.slice(0,200).map(x=>"<tr><td>"+x.line+"</td><td>"+esc(x.employee_number)+"</td><td>"+esc(x.full_name)+"</td><td>"+esc(x.national_id?("••••"+x.national_id.slice(-4)):"—")+"</td><td>"+(x.valid?"<span class='ok'>صالحة</span>":"<span class='error'>"+esc(x.error)+"</span>")+"</td></tr>").join("");
 if(stagedExcelRows.length>200)$("#excelSummary").textContent+=" | المعروض أول 200 سجل";
}
$("#excelFile").onchange=async e=>{try{
 const file=e.target.files[0];stagedExcelRows=[];if(!file){renderExcelPreview();return;}
 if(file.size>10*1024*1024)throw Error("حجم الملف أكبر من 10 ميغابايت.");
 const XLSX=await loadScript("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js","XLSX");
 const wb=XLSX.read(await file.arrayBuffer(),{type:"array"}),sheet=wb.Sheets[wb.SheetNames[0]];
 const rows=XLSX.utils.sheet_to_json(sheet,{defval:"",raw:false});
 if(!rows.length)throw Error("الملف فارغ أو لا يحتوي صفوف بيانات.");
 const seenNo=new Set(),seenId=new Set();
 stagedExcelRows=rows.map((row,index)=>{
  const employee_number=readExcelField(row,["employee_number","الرقم الوظيفي","رقم الموظف"]);
  const full_name=readExcelField(row,["full_name","الاسم الكامل","اسم الموظف"]);
  const national_id=normalizeDigits(readExcelField(row,["national_id","الرقم الوطني","رقم البطاقة الوطنية"])).replace(/[^0-9]/g,"");
  const job_title=readExcelField(row,["job_title","العنوان الوظيفي","الوظيفة"]),phone_number=readExcelField(row,["phone_number","رقم الهاتف","الهاتف"]);
  let error="";
  if(employee_number.length<2)error="الرقم الوظيفي مفقود أو قصير";
  else if(full_name.length<5)error="الاسم الكامل مفقود أو قصير";
  else if(national_id.length<8||national_id.length>20)error="الرقم الوطني يجب أن يكون 8–20 رقماً";
  else if(!/^((07[0-9]{9})|(\+9647[0-9]{9})|(009647[0-9]{9}))$/.test(phone_number.replace(/[\s().-]/g,"")))error="رقم الهاتف العراقي مطلوب وبصيغة صحيحة";
  else if(seenNo.has(employee_number))error="رقم وظيفي مكرر داخل الملف";
  else if(seenId.has(national_id))error="رقم وطني مكرر داخل الملف";
  if(!error){seenNo.add(employee_number);seenId.add(national_id);}
  return {line:index+2,employee_number,full_name,national_id,job_title,phone_number,valid:!error,error};
 });
 renderExcelPreview();
 msg("تمت قراءة الملف محلياً. راجع المعاينة؛ لم تُرسل البيانات إلى الخادم بعد.",true);
 }catch(err){stagedExcelRows=[];renderExcelPreview();msg(err.message)}};
$("#downloadExcelTemplate").onclick=async()=>{try{const XLSX=await loadScript("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js","XLSX");const ws=XLSX.utils.aoa_to_sheet([["الرقم الوظيفي","الاسم الكامل","الرقم الوطني","رقم الهاتف","العنوان الوظيفي"]]);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"الموظفون");XLSX.writeFile(wb,"Babylon-Employees-Template.xlsx");}catch(e){msg(e.message)}};
$("#confirmExcelImport").onclick=async()=>{
 const rows=stagedExcelRows.filter(x=>x.valid);if(!rows.length)return;
 const btn=$("#confirmExcelImport");btn.disabled=true;let done=0,failed=0;
 try{
  for(const row of rows){
   try{await api("/api/hr/employees",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({employee_number:row.employee_number,full_name:row.full_name,national_id:row.national_id,phone_number:row.phone_number,job_title:row.job_title})});done++;row.imported=true;row.valid=false;row.error="تم الاستيراد";}
   catch{failed++;row.valid=false;row.error="رفض الخادم السجل (تكرار أو وحدة غير صالحة)";}
   btn.textContent="جارٍ الاستيراد "+(done+failed)+"/"+rows.length;
  }
  stagedExcelRows=stagedExcelRows.filter(x=>!x.imported);
  renderExcelPreview();
  msg("اكتمل الاستيراد: أضيف "+done+" موظف، وتعذر "+failed+".",failed===0);
  loadEmployees();
 }catch(err){msg("توقف الاستيراد: "+err.message)}finally{btn.textContent="تأكيد استيراد السجلات الصالحة";btn.disabled=!stagedExcelRows.some(x=>x.valid);}
};
$("#addOrgUnit").onclick=async()=>{try{await api("/api/admin/org-units",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:$("#orgName").value,kind:$("#orgKind").value,parent_id:$("#parentUnit").value||null})});msg("تمت إضافة الوحدة التنظيمية.",true);$("#orgName").value="";loadUnits();}catch(e){msg(e.message)}};
$("#uploadLogo").onclick=async()=>{try{const f=$("#logoFile").files[0];if(!f)throw Error("اختر ملف الشعار");const d=new FormData();d.append("logo",f);await api("/api/admin/logo",{method:"POST",body:d});msg("تم تحديث الشعار الرسمي.",true);}catch(e){msg(e.message)}};
$("#uploadDesign").onclick=async()=>{try{const front=$("#designFront").files[0],back=$("#designBack").files[0];if(!front||!back)throw Error("اختر وجهي التصميم");const d=new FormData();d.append("name",$("#designName").value);d.append("front",front);d.append("back",back);await api("/api/admin/designs",{method:"POST",body:d});msg("تم رفع التصميم بانتظار اعتماده.",true);loadDesigns();}catch(e){msg(e.message)}};
async function loadDesigns(){try{setTableLoader("designRows",loadDesigns);const requestVersion=beginTableRequest("designRows");const d=await api(tableUrl("/api/admin/designs","designRows"));if(!isCurrentTableRequest("designRows",requestVersion))return;$("#designRows").innerHTML=d.designs.map(x=>"<tr><td>"+esc(x.name)+"</td><td>"+(x.approved?"معتمد":"بانتظار الاعتماد")+"</td><td>"+(x.active?"فعال":"غير فعال")+"</td><td>"+(!x.approved?"<button data-design='"+x.id+"'>اعتماد</button>":"—")+"</td></tr>").join("");updateTablePagination("designRows",d.pagination);$("#designRows").querySelectorAll("[data-design]").forEach(b=>b.onclick=async()=>{await api("/api/admin/designs/"+b.dataset.design+"/approve",{method:"POST"});msg("تم اعتماد التصميم وتفعيله.",true);loadDesigns();});}catch(e){msg(e.message)}}
async function loadRequests(){try{
 setTableLoader("requestRows",loadRequests);const requestVersion=beginTableRequest("requestRows");const d=await api(tableUrl("/api/admin/requests","requestRows"));if(!isCurrentTableRequest("requestRows",requestVersion))return;
 const labels={pending:"بانتظار الاعتماد",approved:"معتمد",rejected:"مرفوض",printed:"تمت الطباعة"};
 const conditionLabels={active:"✓ سليم",damaged:"⚠ تالف",lost:"⛔ مفقود",replaced:"↻ مستبدل"};
 $("#requestRows").innerHTML=d.requests.map(x=>{
  const issued=["approved","printed"].includes(x.status);
  const condition=x.badge_condition||"active";
  const conditionCell=issued?"<strong>"+(conditionLabels[condition]||"؟ غير محدد")+"</strong>":"—";
  const requestLabel=(labels[x.status]||esc(x.status))+(x.replacement_of_request_id?" – طلب استبدال":"");
  let actions="—";
  if(x.status==="pending") {
   actions="<button data-photo='"+x.id+"'>معاينة الصورة</button> <button data-approve='"+x.id+"'>اعتماد</button> <button data-reject='"+x.id+"'>رفض</button>";
  } else if(issued) {
   actions=(condition==="active"?"<button data-card='"+x.id+"'>"+(x.status==="printed"?"إعادة طباعة":"طباعة الباج")+"</button> ":"<span class='error'>الطباعة موقوفة</span> ");
   if(condition!=="replaced"&&!x.replacement_pending) actions+="<button class='secondary' data-condition='"+x.id+"'>تحديث الحالة</button> ";
   if(["damaged","lost"].includes(condition)) actions+=x.replacement_pending?"<span class='muted'>طلب استبدال قيد المراجعة</span>":"<button data-replace='"+x.id+"'>طلب استبدال</button>";
  }
  return "<tr><td>"+esc(x.employee_number)+"</td><td>"+esc(x.full_name)+"</td><td>"+esc(x.org_unit||"")+"</td><td>"+requestLabel+"</td><td>"+conditionCell+"</td><td>"+actions+"</td></tr>";
 }).join("");
 updateTablePagination("requestRows",d.pagination);$("#requestRows").querySelectorAll("[data-photo]").forEach(b=>b.onclick=()=>window.open("/api/admin/requests/"+b.dataset.photo+"/photo","_blank","noopener"));
 $("#requestRows").querySelectorAll("[data-card]").forEach(b=>b.onclick=()=>window.open("/api/admin/requests/"+b.dataset.card+"/card","_blank","noopener"));
 $("#requestRows").querySelectorAll("[data-approve]").forEach(b=>b.onclick=()=>{if(confirm("هل راجعت بيانات الموظف والصورة وتوافق على إصدار الباج؟"))review(b.dataset.approve,"approved");});
 $("#requestRows").querySelectorAll("[data-reject]").forEach(b=>b.onclick=()=>{const note=prompt("اكتب سبب رفض الطلب (إلزامي):");if(note&&note.trim())review(b.dataset.reject,"rejected",note.trim());});
 $("#requestRows").querySelectorAll("[data-replace]").forEach(b=>b.onclick=async()=>{
  const reason=prompt("اكتب سبب استبدال الباج التالف أو المفقود (إلزامي):");
  if(!reason||reason.trim().length<3)return;
  if(!confirm("سيُنشأ طلب استبدال بانتظار الاعتماد، وسيبقى الباج القديم غير صالح. هل تريد المتابعة؟"))return;
  try{
   await api("/api/admin/requests/"+b.dataset.replace+"/replace",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({reason:reason.trim()})});
   msg("تم إنشاء طلب الاستبدال وإرساله إلى قائمة الاعتماد.",true);loadRequests();loadStats();
  }catch(e){const errors={employee_has_pending_request:"لدى الموظف طلب باج قيد المراجعة بالفعل.",replacement_request_already_exists:"يوجد طلب استبدال قيد المراجعة أو معتمد لهذا الباج."};msg(errors[e.message]||e.message);}
 });
 $("#requestRows").querySelectorAll("[data-condition]").forEach(b=>b.onclick=async()=>{
  const choice=prompt("حدد حالة الباج بكتابة إحدى الكلمات التالية:\nactive = سليم\ndamaged = تالف\nlost = مفقود","active");
  if(!["active","damaged","lost"].includes(choice))return;
  const note=prompt("اكتب سبب تحديث الحالة (إلزامي):");if(!note||note.trim().length<3)return;
  try{await api("/api/admin/requests/"+b.dataset.condition+"/condition",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({condition:choice,note:note.trim()})});msg("تم تحديث موقف الباج وتسجيل العملية.",true);loadRequests();loadStats();}catch(e){msg(e.message);}
 });
 }catch(e){msg(e.message)}}

async function review(id,status,note=""){try{await api("/api/admin/requests/"+id+"/review",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({status,note})});msg("تم تحديث حالة الطلب.",true);loadRequests();loadStats();}catch(e){msg(e.message)}}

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
 const status=Object.fromEntries((d.requestsByStatus||[]).map(x=>[x.status,Number(x.n)||0]));
 const conditions=Object.fromEntries((d.badgeConditions||[]).map(x=>[x.badge_condition,Number(x.n)||0]));
 const units=(d.orgUnits||[]).reduce((sum,x)=>sum+(Number(x.n)||0),0);
 const cards=[["إجمالي الموظفين",d.employees],["الموظفون الفعالون",d.activeEmployees],["طلبات الباج الكلية",d.badgeRequests],["بانتظار الاعتماد",status.pending||0],["الباجات المعتمدة",status.approved||0],["الباجات المطبوعة",status.printed||0],["الطلبات المرفوضة",status.rejected||0],["الباجات السليمة",conditions.active||0],["الباجات التالفة",conditions.damaged||0],["الباجات المفقودة",conditions.lost||0],["الباجات المستبدلة",conditions.replaced||0],["المراكز والوحدات",units],["مديرو الموارد البشرية الفعالون",d.activeHrManagers]];
 $("#statsCards").innerHTML=cards.map(([label,value])=>"<div class='card'><div class='muted'>"+esc(label)+"</div><div style='font-size:1.65rem;font-weight:800;color:#092e57'>"+(Number(value)||0).toLocaleString("ar-IQ")+"</div></div>").join("");
 const total=Number(d.badgeRequests)||0;
 const statusRows=[["بانتظار الاعتماد",status.pending||0],["معتمد",status.approved||0],["تمت الطباعة",status.printed||0],["مرفوض",status.rejected||0]];
 const conditionRows=[["سليم",conditions.active||0],["تالف",conditions.damaged||0],["مفقود",conditions.lost||0],["مستبدل",conditions.replaced||0]];
 const renderBars=(rows,denominator)=>rows.map(([label,value])=>{const pct=denominator?Math.min(100,Math.round(value/denominator*100)):0;return "<div class='stats-bar-row'><div class='stats-bar-label'><span>"+esc(label)+"</span><strong>"+value.toLocaleString("ar-IQ")+" ("+pct+"%)</strong></div><div class='stats-bar-track' role='img' aria-label='"+esc(label)+": "+value+" من "+denominator+"'><span style='width:"+pct+"%'></span></div></div>";}).join("");
 const breakdown=$("#statsBreakdown");
 if(breakdown)breakdown.innerHTML="<div class='stats-breakdown-grid'><section class='card'><h4>توزيع حالات الطلبات</h4>"+renderBars(statusRows,total)+"</section><section class='card'><h4>حالة الباجات الصادرة</h4>"+renderBars(conditionRows,conditionRows.reduce((n,x)=>n+x[1],0))+"</section></div><p class='muted'>النسب محسوبة من إجمالي الطلبات أو الباجات الصادرة حسب القسم. قد تختلف الأعداد عند وجود طلبات قيد المراجعة أو مرفوضة.</p>";
 }catch(e){$("#statsCards").textContent="تعذر تحميل الإحصائيات: "+e.message;const breakdown=$("#statsBreakdown");if(breakdown)breakdown.textContent="تعذر تحميل توزيع الحالات.";}}
async function loadAudit(){try{setTableLoader("auditRows",loadAudit);const requestVersion=beginTableRequest("auditRows");const d=await api(tableUrl("/api/admin/audit","auditRows"));if(!isCurrentTableRequest("auditRows",requestVersion))return;$("#auditRows").innerHTML=d.events.map(x=>"<tr><td>"+esc(x.created_at)+"</td><td>"+esc(x.actor||"النظام")+"</td><td>"+esc(x.action)+"</td><td>"+esc(x.entity_type)+"</td><td>"+esc(x.entity_id||"")+"</td></tr>").join("");updateTablePagination("auditRows",d.pagination);}catch(e){msg(e.message)}}
async function loadHrUsers(){try{setTableLoader("hrRows",loadHrUsers);const requestVersion=beginTableRequest("hrRows");const d=await api(tableUrl("/api/admin/users","hrRows"));if(!isCurrentTableRequest("hrRows",requestVersion))return;$("#hrRows").innerHTML=d.users.map(x=>"<tr><td>"+esc(x.display_name)+"</td><td>"+esc(x.username)+"</td><td>"+(x.active?"فعال":"موقوف")+"</td><td>"+(x.active?"<button data-disable-hr='"+esc(x.id)+"'>إيقاف الحساب</button>":"—")+"</td></tr>").join("");updateTablePagination("hrRows",d.pagination);$("#hrRows").querySelectorAll("[data-disable-hr]").forEach(b=>b.onclick=async()=>{if(!confirm("سيتم إيقاف الحساب وإنهاء جلساته الحالية. هل تريد المتابعة؟"))return;try{await api("/api/admin/users/"+b.dataset.disableHr+"/disable",{method:"POST"});msg("تم إيقاف حساب الموارد البشرية.",true);loadHrUsers();}catch(e){msg(e.message)}});}catch(e){msg(e.message)}}
$("#addHr").onclick=async()=>{try{await api("/api/admin/users",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:$("#hrUser").value,password:$("#hrPass").value,display_name:$("#hrDisplay").value,role:"hr_manager"})});msg("تم إنشاء حساب مدير الموارد البشرية.",true);loadHrUsers();}catch(e){msg(e.message)}};
$("#reloadRequests").onclick=loadRequests;
["#requestStatusFilter","#requestConditionFilter","#requestOrgUnitFilter"].forEach(selector=>$(selector)?.addEventListener("change",()=>{const item=tablePagination.get("requestRows");if(item)item.state.page=1;loadRequests();}));
$("#employeeOrgUnitFilter")?.addEventListener("change",()=>{const item=tablePagination.get("employeeRows");if(item)item.state.page=1;loadEmployees();});
refreshAuth();
