const $=s=>document.querySelector(s);
const msg=(s,ok=false)=>{const e=$("#message");e.textContent=s;e.className=ok?"ok":"error";};
const errorLabels={parent_required_for_this_unit_type:"اختر الوحدة الأعلى لهذا النوع من الوحدات.",sector_cannot_have_parent:"القطاع لا يحتاج إلى وحدة أعلى.",invalid_parent_unit_type:"نوع الوحدة الأعلى غير متوافق مع الوحدة الجديدة.",parent_unit_not_found:"الوحدة الأعلى غير موجودة أو غير فعالة.",invalid_org_unit:"تحقق من اسم الوحدة ونوعها.",org_unit_conflict:"توجد وحدة مماثلة أو تعارض في البيانات.",active_badge_request_exists:"لدى الموظف طلب باج قائم بالفعل؛ لا يمكن إنشاء طلب مكرر.",forbidden:"ليست لديك صلاحية تنفيذ هذه العملية.",private_storage_not_configured:"التخزين الخاص غير مربوط في Worker.",logo_must_be_valid_image_under_2mb:"يجب أن يكون الشعار PNG أو JPG أو WEBP وأقل من 2 ميغابايت.",username_already_exists:"اسم المستخدم مستخدم مسبقاً.",invalid_hr_account:"تحقق من اسم المستخدم والاسم الظاهر وكلمة المرور (14 حرفاً على الأقل).",request_not_pending:"حالة الطلب تغيرت مسبقاً؛ حدّث قائمة الطلبات.",request_must_be_approved_before_printing:"يجب اعتماد الطلب قبل تسجيل الطباعة."};
async function api(path,options={}) {
 const r=await fetch(path,{credentials:"same-origin",...options});
 const data=await r.json().catch(()=>({error:"invalid_response"}));
 if(!r.ok) throw new Error(errorLabels[data.error]||data.error||"تعذر إكمال الطلب.");
 return data;
}
function show(id){document.querySelectorAll(".view").forEach(x=>x.hidden=true);$(id).hidden=false;}
let verifiedToken=null, cameraStream=null, idCaptured=false;
async function refreshAuth(){
 try{
  const setup=await api("/api/setup/status");
  $("#bootstrapPanel").hidden=!(setup.bootstrap_available||!setup.database_schema_ready);
  if(setup.bootstrap_available||!setup.database_schema_ready){
   const missing=[];
   if(!setup.database_schema_ready)missing.push("مخطط D1 أو الفهارس التشغيلية غير مكتملة؛ طبّق جميع ملفات الترحيل قبل إنشاء المسؤول.");
   if(!setup.bootstrap_configured)missing.push("BOOTSTRAP_SECRET غير متاح في بيئة Worker الحالية؛ احفظ السر ثم نفّذ Deploy.");
   if(!setup.identity_verification_configured)missing.push("NATIONAL_ID_PEPPER غير مضبوط؛ يلزم قبل التحقق من الموظفين.");
   if(!setup.private_storage_configured)missing.push("ربط التخزين BABYLON_HEALTH_FILES غير متاح.");
   $("#bootstrapReadiness").textContent=missing.length?missing.join(" "):"موارد التهيئة الأساسية متاحة. يمكنك إنشاء مسؤول النظام.";
   $("#bootstrapReadiness").className=missing.length?"error":"ok";
  }
 }catch{$("#bootstrapPanel").hidden=false;$("#bootstrapReadiness").textContent="تعذر فحص إعدادات التهيئة أو الاتصال بقاعدة D1. تحقق من ربط DB وتطبيق الترحيلات قبل إنشاء المسؤول.";$("#bootstrapReadiness").className="error";}
 try{const d=await api("/api/auth/me");if(d.user){$("#who").textContent=d.user.display_name+" – "+(d.user.role==="system_admin"?"مسؤول النظام":"مدير الموارد البشرية");show("#staff");$("#loginBox").hidden=true;$("#verifyPanel").hidden=true;$("#bootstrapPanel").hidden=true;$("#staff").hidden=false;$("#hrPanel").hidden=d.user.role!=="hr_manager";$("#adminPanel").hidden=d.user.role!=="system_admin";if(d.user.role==="system_admin"){loadRequests();loadUnits();loadDesigns();loadHrUsers();loadAudit();}if(d.user.role==="hr_manager"){loadEmployees();loadUnits();}return;}}catch{}
 $("#loginBox").hidden=false;$("#verifyPanel").hidden=false;$("#requestPanel").hidden=true;$("#staff").hidden=true;
}
async function stopCamera(){if(cameraStream){cameraStream.getTracks().forEach(t=>t.stop());cameraStream=null;}}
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
 if(!window.Tesseract)throw Error("تعذر تحميل محرك OCR. يمكنك إدخال الرقم يدوياً بعد قراءة البطاقة.");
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
 verifiedToken=d.verification_token;$("#verifiedName").textContent=d.employee.full_name+" – "+d.employee.employee_number;
 $("#requestPanel").hidden=false;$("#verifyPanel").hidden=true;msg("تمت مطابقة بياناتك مع سجل الموظفين. أكمل الصورة الشخصية.",true);
 }catch(e){msg(e.message==="لم يتم العثور على اسمك أو رقمك الوطني"?"لم يتم العثور على اسمك أو رقمك الوطني":e.message)}};
$("#cameraPortrait").onclick=async()=>{try{await startCamera("#portraitVideo");$("#portraitCamera").hidden=false;}catch(e){msg("تعذر تشغيل الكاميرا: "+e.message)}};
$("#takePortrait").onclick=async()=>{try{const c=snap("#portraitVideo","#portraitCanvas");await stopCamera();$("#portraitCamera").hidden=true;c.toBlob(b=>{window.portraitFile=new File([b],"portrait.jpg",{type:"image/jpeg"});$("#portraitPreview").src=URL.createObjectURL(b);$("#portraitPreview").hidden=false;},"image/jpeg",.88);}catch(e){msg(e.message)}};
$("#portraitFile").onchange=e=>{const f=e.target.files[0];if(f){window.portraitFile=f;$("#portraitPreview").src=URL.createObjectURL(f);$("#portraitPreview").hidden=false;}};
async function sanitizePortrait(file) {
 const bitmap=await createImageBitmap(file);
 const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
 const canvas=document.createElement("canvas");
 canvas.width=Math.max(1,Math.round(bitmap.width*scale));
 canvas.height=Math.max(1,Math.round(bitmap.height*scale));
 const ctx=canvas.getContext("2d",{alpha:false});
 ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("تعذر تجهيز الصورة")),"image/jpeg",0.88));
 if(blob.size>5*1024*1024)throw Error("حجم الصورة بعد المعالجة أكبر من الحد المسموح.");
 return new File([blob],"employee-portrait.jpg",{type:"image/jpeg"});
}
$("#submitRequest").onclick=async()=>{const btn=$("#submitRequest");try{if(!verifiedToken||!window.portraitFile)throw Error("يجب التحقق واختيار الصورة الشخصية أولاً.");btn.disabled=true;btn.textContent="جارٍ تجهيز الصورة وإرسال الطلب…";const cleanPhoto=await sanitizePortrait(window.portraitFile);const form=new FormData();form.append("verification_token",verifiedToken);form.append("portrait",cleanPhoto);await api("/api/employee/request",{method:"POST",body:form});verifiedToken=null;window.portraitFile=null;$("#portraitPreview").hidden=true;$("#portraitFile").value="";$("#requestPanel").hidden=true;$("#verifyPanel").hidden=false;idCaptured=false;msg("تم إرسال طلبك بنجاح، وهو بانتظار اعتماد الإدارة.",true);}catch(e){msg(e.message)}finally{btn.disabled=false;btn.textContent="إرسال الطلب إلى الإدارة";}};
$("#bootstrapAdmin").onclick=async()=>{
 const btn=$("#bootstrapAdmin"), username=$("#firstAdminUser").value.trim(), display_name=$("#firstAdminName").value.trim(), password=$("#firstAdminPass").value, secret=$("#bootstrapSecret").value;
 if(!username||!display_name||!password||!secret){msg("أكمل جميع حقول تهيئة مسؤول النظام.");return;}
 if(!/^[a-zA-Z0-9._-]{4,40}$/.test(username)){msg("اسم المستخدم يجب أن يتكون من 4 إلى 40 حرفاً إنجليزياً أو رقماً أو . _ -");return;}
 if(display_name.length<3){msg("الاسم الظاهر يجب أن يحتوي 3 أحرف على الأقل.");return;}
 if(password.length<14||password.length>256){msg("كلمة المرور يجب أن تكون بين 14 و256 حرفاً.");return;}
 if(secret.length<32){msg("سر التهيئة يجب أن يكون 32 حرفاً على الأقل.");return;}
 btn.disabled=true;btn.textContent="جارٍ إنشاء مسؤول النظام…";
 try{
  await api("/api/setup/bootstrap",{method:"POST",headers:{"Content-Type":"application/json","X-Bootstrap-Secret":secret},body:JSON.stringify({username,display_name,password})});
  msg("تم إنشاء مسؤول النظام الأول بنجاح. سجّل الدخول الآن.",true);
  $("#bootstrapSecret").value="";$("#firstAdminPass").value="";await refreshAuth();
 }catch(e){
  const detail={
   unauthorized:"رفض الخادم سر التهيئة (401). تحقق من تطابق السر في Production دون إرسال السر لأي جهة.",
   server_not_configured:"الخادم لا يرى BOOTSTRAP_SECRET أو أن طوله أقل من 32 حرفاً (503).",
   identity_verification_not_configured:"لم يتم إعداد NATIONAL_ID_PEPPER في بيئة Worker الحالية. لا يمكن إنشاء المسؤول قبل إعداده لأن تسجيل الدخول يعتمد عليه.",
   private_storage_not_configured:"ربط التخزين الخاص BABYLON_HEALTH_FILES غير متاح في بيئة Worker الحالية.",
   invalid_admin_fields:"رفض الخادم بيانات المسؤول؛ راجع اسم المستخدم والاسم الظاهر وكلمة المرور (400).",
   bootstrap_already_used:"سبق إنشاء مستخدم في قاعدة البيانات؛ لا يمكن استخدام التهيئة الأولى مجدداً (409).",
   too_many_attempts:"تم إيقاف المحاولات مؤقتاً بسبب كثرتها. انتظر 10 دقائق قبل إعادة المحاولة.",
   bootstrap_database_check_failed:"تعذر فحص قاعدة البيانات أثناء التهيئة. راجع سجلات Worker.",
   bootstrap_password_hash_failed:"تعذر إنشاء تجزئة كلمة المرور داخل Worker. راجع سجلات Worker.",
   bootstrap_account_write_failed:"فشل حفظ حساب المسؤول في قاعدة البيانات. لم يتم تأكيد إنشاء الحساب؛ راجع سجلات Worker.",
   bootstrap_recovery_check_failed:"تعذر التحقق من نتيجة محاولة الإنشاء. لا تعاود المحاولة حتى مراجعة قاعدة البيانات.",
   bootstrap_conflict:"حدث تعارض أثناء إنشاء الحساب. تحقق من حالة التهيئة قبل إعادة المحاولة."
  };
  msg(detail[e.message]||("فشلت التهيئة: "+e.message+" — أعد المحاولة بعد مراجعة تفاصيل الخطأ."));
 }finally{btn.disabled=false;btn.textContent="إنشاء مسؤول النظام الأول";}
};
$("#login").onclick=async()=>{try{await api("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:$("#username").value,password:$("#password").value})});msg("تم تسجيل الدخول.",true);await refreshAuth();}catch(e){msg("تعذر تسجيل الدخول. تحقق من البيانات أو صلاحية الحساب.")}};
$("#logout").onclick=async()=>{await api("/api/auth/logout",{method:"POST"});await refreshAuth();};
function clearEmployeeForm(){["#empNo","#empName","#empNational","#empTitle"].forEach(s=>$(s).value="");$("#empUnit").value="";$("#employeeEditId").value="";$("#addEmployee").textContent="إضافة موظف";$("#cancelEmployeeEdit").hidden=true;}
$("#cancelEmployeeEdit").onclick=clearEmployeeForm;
$("#addEmployee").onclick=async()=>{try{const id=$("#employeeEditId").value;const payload={employee_number:$("#empNo").value,full_name:$("#empName").value,national_id:$("#empNational").value,job_title:$("#empTitle").value,org_unit_id:$("#empUnit").value||null};await api(id?"/api/hr/employees/"+id:"/api/hr/employees",{method:id?"PUT":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});msg(id?"تم تحديث بيانات الموظف.":"تمت إضافة الموظف إلى السجل.",true);clearEmployeeForm();loadEmployees();}catch(e){msg("تعذر حفظ بيانات الموظف: "+e.message)}};

async function loadUnits(){
 try{
  const d=await api("/api/org-units"),units=d.org_units||[];
  window.orgUnitCache=units;
  const byId=Object.fromEntries(units.map(x=>[x.id,x]));
  const kindNames={sector:"قطاع",division:"شعبة",center:"مركز صحي",unit:"وحدة"};
  const fullPath=x=>{let parts=[x.name],p=byId[x.parent_id],n=0;while(p&&n++<5){parts.unshift(p.name);p=byId[p.parent_id];}return parts.join(" / ");};
  $("#empUnit").innerHTML="<option value=\"\">غير محدد</option>"+units.map(x=>"<option value=\""+esc(x.id)+"\">"+esc(fullPath(x))+"</option>").join("");
  const parentKinds={sector:[],division:["sector"],center:["sector","division"],unit:["division","center"]};
  const kind=$("#orgKind").value,allowed=parentKinds[kind]||[];
  $("#parentUnit").disabled=kind==="sector";
  $("#parentUnit").required=kind!=="sector";
  $("#parentUnit").innerHTML=(kind==="sector"?"<option value=\"\">القطاع لا يحتاج إلى وحدة أعلى</option>":"<option value=\"\">اختر الوحدة الأعلى</option>")+units.filter(x=>allowed.includes(x.kind)).map(x=>"<option value=\""+esc(x.id)+"\">"+esc(fullPath(x))+" ("+kindNames[x.kind]+")</option>").join("");
  if($("#orgUnitRows"))$("#orgUnitRows").innerHTML=units.map(x=>"<tr><td>"+esc(x.name)+"</td><td>"+kindNames[x.kind]+"</td><td>"+esc(x.parent_id?(byId[x.parent_id]?.name||"—"):"—")+"</td></tr>").join("")||"<tr><td colspan=\"3\">لا توجد وحدات مسجلة بعد.</td></tr>";
 }catch(e){msg(e.message)}
}
$("#orgKind").onchange=()=>loadUnits();
async function loadEmployees(){try{
 const d=await api("/api/hr/employees");window.employeeCache=d.employees;
 $("#employeeRows").innerHTML=d.employees.map(x=>"<tr><td>"+esc(x.employee_number)+"</td><td>"+esc(x.full_name)+"</td><td>"+esc(x.job_title||"")+"</td><td>"+(x.active?"فعال":"موقوف")+"</td><td><button data-edit-emp='"+esc(x.id)+"'>تعديل</button> <button data-emp-toggle='"+esc(x.id)+"' data-active='"+(x.active?"0":"1")+"'>"+(x.active?"إيقاف":"إعادة تفعيل")+"</button></td></tr>").join("");
 $("#employeeRows").querySelectorAll("[data-edit-emp]").forEach(b=>b.onclick=()=>{const e=window.employeeCache.find(x=>x.id===b.dataset.editEmp);$("#employeeEditId").value=e.id;$("#empNo").value=e.employee_number;$("#empName").value=e.full_name;$("#empTitle").value=e.job_title||"";$("#empUnit").value=e.org_unit_id||"";$("#empNational").value="";$("#addEmployee").textContent="حفظ التعديلات";$("#cancelEmployeeEdit").hidden=false;msg("اترك الرقم الوطني فارغاً للاحتفاظ بالرقم الحالي، أو أدخل رقماً جديداً لتحديثه.");});
 $("#employeeRows").querySelectorAll("[data-emp-toggle]").forEach(b=>b.onclick=async()=>{try{await api("/api/hr/employees/"+b.dataset.empToggle+"/status",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({active:b.dataset.active==="1"})});msg("تم تحديث حالة الموظف.",true);loadEmployees();}catch(e){msg(e.message)}});
 }catch(e){msg(e.message)}}

function esc(s){return String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}
function normalizeHeader(value){return String(value??"").trim().toLowerCase().replace(/[\s_\-\/]+/g,"");}
function cell(row,names){const wanted=new Set(names.map(normalizeHeader));for(const [k,v] of Object.entries(row)){if(wanted.has(normalizeHeader(k)))return String(v??"").trim();}return "";}
function parseWorkbook(file){if(!window.XLSX)throw Error("قارئ Excel لم يُحمّل. تحقق من الاتصال ثم أعد تحميل الصفحة.");const wb=XLSX.read(file,{type:"array",cellDates:false});if(!wb.SheetNames.length)throw Error("الملف لا يحتوي أوراق عمل.");const sheet=wb.Sheets[wb.SheetNames[0]];if(!sheet)throw Error("تعذر قراءة الورقة الأولى.");return XLSX.utils.sheet_to_json(sheet,{defval:"",raw:false});}
function unitKind(value){const v=normalizeHeader(value);const map={sector:"sector",قطاع:"sector",division:"division",شعبة:"division",center:"center",مركزصحي:"center",unit:"unit",وحدة:"unit"};return map[v]||"";}
function unitPath(unit,byId){const parts=[unit.name];let p=byId[unit.parent_id],n=0;while(p&&n++<6){parts.unshift(p.name);p=byId[p.parent_id];}return parts.join(" / ");}
let employeeImportRows=[],orgImportRows=[];
function renderEmployeeImport(){
 const preview=$("#employeeImportPreview"),body=$("#employeeImportRows");preview.hidden=false;
 body.innerHTML=employeeImportRows.map(x=>"<tr><td>"+x.line+"</td><td>"+esc(x.employee_number)+"</td><td>"+esc(x.full_name)+"</td><td>"+esc(x.org_label||"—")+"</td><td class='"+(x.error?"error":"ok")+"'>"+esc(x.error||"جاهز للاستيراد")+"</td></tr>").join("");
 const valid=employeeImportRows.filter(x=>!x.error).length,failed=employeeImportRows.length-valid;
 $("#employeeImportSummary").textContent="عدد الصفوف: "+employeeImportRows.length+"؛ صالح: "+valid+"؛ يحتاج تصحيحاً: "+failed+". لن تُرسل الصفوف غير الصالحة.";
 $("#confirmEmployeeImport").disabled=!valid;
}
$("#excelFile").onchange=async e=>{
 try{
  const file=e.target.files[0];if(!file)return;
  if(file.size>10*1024*1024)throw Error("حجم الملف يتجاوز 10 ميغابايت.");
  const rows=parseWorkbook(await file.arrayBuffer());if(!rows.length)throw Error("لا توجد بيانات في الورقة الأولى.");
  if(rows.length>2000)throw Error("الملف يتجاوز الحد الآمن للمعاينة (2000 صف). قسّمه إلى ملفات أصغر.");
  const existing=window.employeeCache||[],numbers=new Set(existing.map(x=>String(x.employee_number).trim()));
  const units=window.orgUnitCache||[],byId=Object.fromEntries(units.map(x=>[x.id,x]));
  const paths=units.map(x=>({id:x.id,path:unitPath(x,byId),name:x.name}));
  const seen=new Set();
  employeeImportRows=rows.map((r,i)=>{
   const employee_number=cell(r,["employee_number","الرقم الوظيفي","رقم الموظف"]);
   const full_name=cell(r,["full_name","الاسم الكامل","اسم الموظف"]);
   const national_id=cell(r,["national_id","الرقم الوطني","رقم البطاقة الوطنية"]).replace(/[٠-٩]/g,d=>"٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g,d=>"۰۱۲۳۴۵۶۷۸۹".indexOf(d)).replace(/\D/g,"");
   const job_title=cell(r,["job_title","العنوان الوظيفي","الوظيفة"]);
   const org_label=cell(r,["org_unit","الوحدة التنظيمية","الوحدة","المركز الصحي","الشعبة"]);
   let org_unit_id=null,error="";
   if(employee_number.length<2)error="الرقم الوظيفي مفقود أو قصير.";
   else if(numbers.has(employee_number)||seen.has(employee_number))error="رقم وظيفي مكرر في السجل أو الملف.";
   else if(full_name.length<5)error="الاسم الكامل غير مكتمل.";
   else if(national_id.length<8||national_id.length>20)error="الرقم الوطني غير صحيح أو مفقود.";
   else if(org_label){const matches=paths.filter(x=>x.path===org_label||x.name===org_label);if(matches.length!==1)error=matches.length?"اسم الوحدة غير فريد؛ أدخل المسار التنظيمي كاملاً.":"الوحدة غير موجودة في الهيكل الحالي.";else org_unit_id=matches[0].id;}
   seen.add(employee_number);
   return {line:i+2,employee_number,full_name,national_id,job_title,org_label,org_unit_id,error};
  });
  renderEmployeeImport();msg("تمت معاينة الملف محلياً. راجع جميع الصفوف قبل الاعتماد.",true);
 }catch(err){msg(err.message);$("#employeeImportPreview").hidden=true;}
};
$("#cancelEmployeeImport").onclick=()=>{employeeImportRows=[];$("#employeeImportPreview").hidden=true;$("#excelFile").value="";};
$("#confirmEmployeeImport").onclick=async()=>{
 const button=$("#confirmEmployeeImport");button.disabled=true;
 const valid=employeeImportRows.filter(x=>!x.error);let done=0,failed=[];
 for(const row of valid){
  try{await api("/api/hr/employees",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({employee_number:row.employee_number,full_name:row.full_name,national_id:row.national_id,job_title:row.job_title,org_unit_id:row.org_unit_id})});done++;}
  catch(err){failed.push("صف "+row.line+" ("+row.employee_number+"): "+err.message);}
 }
 await loadEmployees();
 $("#employeeImportSummary").textContent="انتهى التنفيذ: أضيف "+done+" من "+valid.length+" صف صالح. فشل "+failed.length+". "+failed.slice(0,12).join(" | ");
 $("#employeeImportRows").innerHTML=failed.map(x=>"<tr><td colspan='5' class='error'>"+esc(x)+"</td></tr>").join("");
 if(failed.length){button.disabled=true;msg("اكتمل الاستيراد جزئياً. لا تعِد إرسال الملف نفسه؛ ارفع ملفاً جديداً يحتوي الصفوف الفاشلة فقط بعد تصحيحها لتجنب التكرار.");}
 else{msg("تم استيراد جميع الصفوف الصالحة بنجاح.",true);button.disabled=true;}
};
function validateOrgImport(rows){
 const existing=window.orgUnitCache||[], staged=[],known=existing.map(x=>({id:x.id,name:x.name,kind:x.kind,parent_id:x.parent_id,staged:false}));
 const parentKinds={sector:[],division:["sector"],center:["sector","division"],unit:["division","center"]};
 const parsed=rows.map((r,i)=>({line:i+2,kind:unitKind(cell(r,["kind","type","نوع الوحدة","النوع"])),name:cell(r,["name","unit_name","اسم الوحدة","الاسم"]),parent_name:cell(r,["parent_name","parent","الوحدة الأعلى","اسم الوحدة الأعلى"]),error:""}));
 const seen=new Set();
 for(const x of parsed){
  if(!x.kind)x.error="نوع الوحدة غير معروف.";
  else if(x.name.length<2)x.error="اسم الوحدة غير مكتمل.";
  else if(x.kind==="sector"&&x.parent_name)x.error="القطاع لا يقبل وحدة أعلى.";
  else if(x.kind!=="sector"&&!x.parent_name)x.error="اسم الوحدة الأعلى مطلوب.";
  const key=x.kind+"|"+x.name+"|"+x.parent_name;
  if(!x.error&&(seen.has(key)||known.some(y=>y.kind===x.kind&&y.name===x.name&&(!x.parent_name||known.find(z=>z.id===y.parent_id)?.name===x.parent_name))))x.error="وحدة مكررة أو موجودة مسبقاً.";
  seen.add(key);
 }
 // Resolve parent references in repeated passes so rows may be in any order.
 for(let pass=0;pass<parsed.length;pass++){
  let changed=false;
  for(const x of parsed){
   if(x.error||x.resolved)continue;
   if(x.kind==="sector"){x.resolved=true;staged.push(x);known.push({id:"staged-"+x.line,name:x.name,kind:x.kind,parent_id:null,staged:true,line:x.line});changed=true;continue;}
   const parents=known.filter(y=>y.name===x.parent_name&&(parentKinds[x.kind]||[]).includes(y.kind));
   if(parents.length===1){x.parent=parents[0];x.resolved=true;staged.push(x);known.push({id:"staged-"+x.line,name:x.name,kind:x.kind,parent_id:parents[0].id,staged:true,line:x.line});changed=true;}
   else if(parents.length>1)x.error="اسم الوحدة الأعلى غير فريد؛ استخدم اسماً فريداً.";
  }
  if(!changed)break;
 }
 for(const x of parsed)if(!x.error&&!x.resolved)x.error="الوحدة الأعلى غير موجودة أو نوعها غير متوافق؛ راجع ترتيب/أسماء الملف.";
 return parsed;
}
function renderOrgImport(){
 $("#orgImportPreview").hidden=false;
 $("#orgImportRows").innerHTML=orgImportRows.map(x=>"<tr><td>"+x.line+"</td><td>"+esc(x.kind||"—")+"</td><td>"+esc(x.name)+"</td><td>"+esc(x.parent_name||"—")+"</td><td class='"+(x.error?"error":"ok")+"'>"+esc(x.error||"جاهز")+"</td></tr>").join("");
 const valid=orgImportRows.filter(x=>!x.error).length;
 $("#orgImportSummary").textContent="صفوف: "+orgImportRows.length+"؛ صالحة: "+valid+"؛ أخطاء: "+(orgImportRows.length-valid)+". ستُنشأ الوحدات حسب اعتماد كل وحدة على وحدتها الأعلى.";
 $("#confirmOrgImport").disabled=!valid;
}
$("#orgExcelFile").onchange=async e=>{
 try{const file=e.target.files[0];if(!file)return;if(file.size>5*1024*1024)throw Error("حجم ملف الهيكل يتجاوز 5 ميغابايت.");
  const rows=parseWorkbook(await file.arrayBuffer());if(!rows.length)throw Error("ملف الهيكل فارغ.");if(rows.length>1000)throw Error("الحد الأعلى 1000 وحدة في الملف الواحد.");
  orgImportRows=validateOrgImport(rows);renderOrgImport();msg("تمت معاينة الهيكل التنظيمي. لم تُحفظ أي وحدة بعد.",true);
 }catch(err){msg(err.message);$("#orgImportPreview").hidden=true;}
};
$("#cancelOrgImport").onclick=()=>{orgImportRows=[];$("#orgImportPreview").hidden=true;$("#orgExcelFile").value="";};
$("#confirmOrgImport").onclick=async()=>{
 const button=$("#confirmOrgImport");button.disabled=true;let done=0,failed=[];
 const kindOrder={sector:0,division:1,center:2,unit:3};
 const pending=orgImportRows.filter(x=>!x.error).slice().sort((a,b)=>kindOrder[a.kind]-kindOrder[b.kind]||a.line-b.line),created=new Map();
 for(const x of pending){
  try{
   let parent_id=null;
   if(x.kind!=="sector"){
    const allowedParent={division:["sector"],center:["sector","division"],unit:["division","center"]}[x.kind]||[];
    const parentExisting=(window.orgUnitCache||[]).filter(y=>y.name===x.parent_name&&allowedParent.includes(y.kind));
    const parentStaged=pending.find(y=>y.name===x.parent_name&&y.resolved&&created.has(y.line));
    if(parentStaged)parent_id=created.get(parentStaged.line);
    else if(parentExisting.length===1)parent_id=parentExisting[0].id;
    else throw Error("تعذر تحديد الوحدة الأعلى عند التنفيذ.");
   }
   const d=await api("/api/admin/org-units",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:x.name,kind:x.kind,parent_id})});
   created.set(x.line,d.id);done++;
  }catch(err){failed.push("صف "+x.line+" "+x.name+": "+err.message);}
 }
 await loadUnits();
 $("#orgImportSummary").textContent="أُنشئت "+done+" وحدة. تعذر "+failed.length+". "+failed.slice(0,12).join(" | ");
 if(failed.length){button.disabled=true;msg("الاستيراد جزئي. لا تعِد رفع الملف نفسه؛ راجع الهيكل المحدّث ثم ارفع ملفاً جديداً بالوحدات التي لم تُنشأ فقط.");}
 else{msg("تم استيراد الهيكل التنظيمي بنجاح.",true);button.disabled=true;}
};
$("#addOrgUnit").onclick=async()=>{const b=$("#addOrgUnit");try{const kind=$("#orgKind").value,parent_id=$("#parentUnit").value||null;if(kind!=="sector"&&!parent_id)throw Error("اختر الوحدة الأعلى قبل الإضافة.");b.disabled=true;await api("/api/admin/org-units",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:$("#orgName").value.trim(),kind,parent_id})});msg("تمت إضافة الوحدة التنظيمية.",true);$("#orgName").value="";await loadUnits();}catch(e){msg(e.message)}finally{b.disabled=false}};
$("#uploadLogo").onclick=async()=>{const b=$("#uploadLogo");try{const f=$("#logoFile").files[0];if(!f)throw Error("اختر ملف الشعار");b.disabled=true;const d=new FormData();d.append("logo",f);await api("/api/admin/logo",{method:"POST",body:d});const logo=document.querySelector("header .logo");if(logo){logo.src="/api/public/logo?v="+Date.now();logo.hidden=false;}$("#logoFile").value="";msg("تم تحديث الشعار الرسمي.",true);}catch(e){msg(e.message)}finally{b.disabled=false}};
$("#uploadDesign").onclick=async()=>{try{const front=$("#designFront").files[0],back=$("#designBack").files[0];if(!front||!back)throw Error("اختر وجهي التصميم");const d=new FormData();d.append("name",$("#designName").value);d.append("front",front);d.append("back",back);await api("/api/admin/designs",{method:"POST",body:d});msg("تم رفع التصميم بانتظار اعتماده.",true);loadDesigns();}catch(e){msg(e.message)}};
async function loadDesigns(){try{const d=await api("/api/admin/designs");$("#designRows").innerHTML=d.designs.map(x=>"<tr><td>"+esc(x.name)+"</td><td>"+(x.approved?"معتمد":"بانتظار الاعتماد")+"</td><td>"+(x.active?"فعال":"غير فعال")+"</td><td>"+(!x.approved?"<button data-design='"+x.id+"'>اعتماد</button>":"—")+"</td></tr>").join("");$("#designRows").querySelectorAll("[data-design]").forEach(b=>b.onclick=async()=>{await api("/api/admin/designs/"+b.dataset.design+"/approve",{method:"POST"});msg("تم اعتماد التصميم وتفعيله.",true);loadDesigns();});}catch(e){msg(e.message)}}
async function loadRequests(){try{
 const d=await api("/api/admin/requests");
 const labels={pending:"بانتظار الاعتماد",approved:"معتمد",rejected:"مرفوض",printed:"تمت الطباعة"};
 const life={active:"فعال",suspended:"موقوف",revoked:"ملغى",lost:"مفقود",damaged:"تالف"};
 $("#requestRows").innerHTML=d.requests.map(x=>"<tr><td>"+esc(x.employee_number)+"</td><td>"+esc(x.full_name)+"</td><td>"+esc(x.org_unit||"")+"</td><td>"+(labels[x.status]||esc(x.status))+"</td><td>"+(life[x.lifecycle_state]||"—")+"</td><td>"+(x.status==="pending"?"<button data-photo='"+x.id+"'>معاينة الصورة</button> <button data-approve='"+x.id+"'>اعتماد</button> <button data-reject='"+x.id+"'>رفض</button>":((x.status==="approved"||x.status==="printed")?"<button data-card='"+x.id+"'>"+(x.status==="printed"?"إعادة طباعة":"طباعة الباج")+"</button> "+(x.lifecycle_state==="active"?"<button data-badge-state='"+x.id+"' data-state='suspended'>إيقاف</button> <button data-badge-state='"+x.id+"' data-state='lost'>مفقود</button> <button data-badge-state='"+x.id+"' data-state='damaged'>تالف</button> <button data-badge-state='"+x.id+"' data-state='revoked'>إلغاء</button>":(["lost","damaged","suspended"].includes(x.lifecycle_state)?"<button data-reissue='"+x.id+"'>إعادة إصدار</button>":"—")):"—"))+"</td></tr>").join("");
 $("#requestRows").querySelectorAll("[data-photo]").forEach(b=>b.onclick=()=>window.open("/api/admin/requests/"+b.dataset.photo+"/photo","_blank","noopener"));
 $("#requestRows").querySelectorAll("[data-card]").forEach(b=>b.onclick=()=>window.open("/api/admin/requests/"+b.dataset.card+"/card","_blank","noopener"));
 $("#requestRows").querySelectorAll("[data-approve]").forEach(b=>b.onclick=()=>review(b.dataset.approve,"approved"));
 $("#requestRows").querySelectorAll("[data-reject]").forEach(b=>b.onclick=()=>review(b.dataset.reject,"rejected"));
 $("#requestRows").querySelectorAll("[data-badge-state]").forEach(b=>b.onclick=async()=>{const names={suspended:"إيقاف",lost:"تسجيل كمفقود",damaged:"تسجيل كتالف",revoked:"إلغاء"};if(!confirm("هل تريد "+names[b.dataset.state]+" هذا الباج؟"))return;const note=prompt("سبب الإجراء / رقم الأمر الإداري:");if(!note||!note.trim()){msg("سبب الإجراء مطلوب.");return;}try{await api("/api/admin/requests/"+b.dataset.badgeState+"/lifecycle",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({state:b.dataset.state,note})});msg("تم تحديث حالة الباج.",true);loadRequests();}catch(e){msg(e.message)}});
 $("#requestRows").querySelectorAll("[data-reissue]").forEach(b=>b.onclick=async()=>{if(!confirm("سيُنشأ طلب جديد مرتبط بالباج السابق، وسيحتاج موافقة قبل الطباعة. متابعة؟"))return;const note=prompt("سبب إعادة الإصدار ورقم الأمر الإداري:");if(!note||!note.trim()){msg("سبب إعادة الإصدار مطلوب.");return;}try{await api("/api/admin/requests/"+b.dataset.reissue+"/reissue",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({note})});msg("تم إنشاء طلب إعادة الإصدار بانتظار الاعتماد.",true);loadRequests();}catch(e){msg(e.message)}});
 }catch(e){msg(e.message)}}


async function review(id,status){try{await api("/api/admin/requests/"+id+"/review",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({status})});msg("تم تحديث حالة الطلب.",true);loadRequests();}catch(e){msg(e.message)}}
async function loadAudit(){try{const d=await api("/api/admin/audit");$("#auditRows").innerHTML=d.events.map(x=>"<tr><td>"+esc(x.created_at)+"</td><td>"+esc(x.actor||"النظام")+"</td><td>"+esc(x.action)+"</td><td>"+esc(x.entity_type)+"</td><td>"+esc(x.entity_id||"")+"</td></tr>").join("");}catch(e){msg(e.message)}}
async function loadHrUsers(){try{const d=await api("/api/admin/users");$("#hrRows").innerHTML=d.users.map(x=>"<tr><td>"+esc(x.display_name)+"</td><td>"+esc(x.username)+"</td><td>"+(x.active?"فعال":"موقوف")+"</td><td>"+(x.active?"<button data-disable-hr='"+esc(x.id)+"'>إيقاف الحساب</button>":"<button data-enable-hr='"+esc(x.id)+"'>إعادة تفعيل الحساب</button>")+"</td></tr>").join("");$("#hrRows").querySelectorAll("[data-disable-hr]").forEach(b=>b.onclick=async()=>{if(!confirm("سيتم إيقاف الحساب وإنهاء جلساته الحالية. هل تريد المتابعة؟"))return;try{await api("/api/admin/users/"+b.dataset.disableHr+"/disable",{method:"POST"});msg("تم إيقاف حساب الموارد البشرية.",true);loadHrUsers();}catch(e){msg(e.message)}});$("#hrRows").querySelectorAll("[data-enable-hr]").forEach(b=>b.onclick=async()=>{if(!confirm("هل تريد إعادة تفعيل حساب مدير الموارد البشرية؟"))return;try{await api("/api/admin/users/"+b.dataset.enableHr+"/enable",{method:"POST"});msg("تمت إعادة تفعيل الحساب.",true);loadHrUsers();}catch(e){msg(e.message)}});}catch(e){msg(e.message)}}
$("#addHr").onclick=async()=>{try{await api("/api/admin/users",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:$("#hrUser").value,password:$("#hrPass").value,display_name:$("#hrDisplay").value,role:"hr_manager"})});msg("تم إنشاء حساب مدير الموارد البشرية.",true);loadHrUsers();}catch(e){msg(e.message)}};
$("#reloadRequests").onclick=loadRequests;
refreshAuth();

// Cache only the public application shell. API requests and personal data are never stored offline.
if ("serviceWorker" in navigator && location.protocol === "https:") {
 navigator.serviceWorker.register("/sw.js").catch(() => {});
}
