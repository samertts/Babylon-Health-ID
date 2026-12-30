const $=s=>document.querySelector(s);
const msg=(s,ok=false)=>{const e=$("#message");e.textContent=s;e.className=ok?"ok":"error";};
async function api(path,options={}) {
 const r=await fetch(path,{credentials:"same-origin",...options});
 const data=await r.json().catch(()=>({error:"invalid_response"}));
 if(!r.ok) throw new Error(data.error||"request_failed");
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
 try{const d=await api("/api/auth/me");if(d.user){$("#who").textContent=d.user.display_name+" – "+(d.user.role==="system_admin"?"مسؤول النظام":"مدير الموارد البشرية");show("#staff");$("#loginBox").hidden=true;$("#verifyPanel").hidden=true;$("#bootstrapPanel").hidden=true;$("#staff").hidden=false;$("#hrPanel").hidden=d.user.role!=="hr_manager";$("#adminPanel").hidden=d.user.role!=="system_admin";if(d.user.role==="system_admin"){loadRequests();loadUnits();loadDesigns();loadHrUsers();loadAudit();loadAdminSettings();}if(d.user.role==="hr_manager"){loadEmployees();loadUnits();}return;}}catch{}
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

let orgCache=[];
function orgLabel(x,byId){let parts=[x.name],p=byId[x.parent_id],n=0;while(p&&n++<5){parts.unshift(p.name);p=byId[p.parent_id];}return parts.join(" / ");}
function renderOrgRows(){
 const q=($("#orgSearch")?.value||"").trim().toLocaleLowerCase(),byId=Object.fromEntries(orgCache.map(x=>[x.id,x]));
 const rows=orgCache.filter(x=>(orgLabel(x,byId)+" "+x.kind).toLocaleLowerCase().includes(q));
 $("#orgRows").innerHTML=rows.length?rows.map(x=>"<tr><td>"+esc(x.name)+"</td><td>"+esc(({sector:"قطاع",division:"شعبة",center:"مركز صحي",unit:"وحدة"})[x.kind]||x.kind)+"</td><td>"+esc(byId[x.parent_id]?.name||"—")+"</td><td><button data-org-edit='"+esc(x.id)+"'>تعديل</button> <button class='secondary' data-org-disable='"+esc(x.id)+"'>إيقاف</button></td></tr>").join(""):"<tr><td colspan='4'>لا توجد وحدات مطابقة.</td></tr>";
 $("#orgRows").querySelectorAll("[data-org-edit]").forEach(b=>b.onclick=()=>{const x=orgCache.find(y=>y.id===b.dataset.orgEdit);$("#orgEditId").value=x.id;$("#orgName").value=x.name;$("#orgKind").value=x.kind;$("#orgKind").disabled=true;$("#parentUnit").value=x.parent_id||"";$("#addOrgUnit").textContent="حفظ تعديل الوحدة";$("#cancelOrgEdit").hidden=false;msg("نوع الوحدة ثابت أثناء التعديل.");});
 $("#orgRows").querySelectorAll("[data-org-disable]").forEach(b=>b.onclick=async()=>{if(!confirm("إيقاف الوحدة؟ يجب معالجة الموظفين والوحدات التابعة أولاً."))return;b.disabled=true;try{await api("/api/admin/org-units/"+b.dataset.orgDisable+"/deactivate",{method:"POST"});msg("تم إيقاف الوحدة.",true);await loadUnits();await loadAudit();}catch(e){msg(e.message==="active_child_units_exist"?"توجد وحدات تابعة فعالة.":e.message==="active_employees_assigned"?"توجد سجلات موظفين فعالة مرتبطة بهذه الوحدة.":e.message);b.disabled=false;}});
 $("#metricUnits").textContent=orgCache.length;
}
async function loadUnits(){try{
 const d=await api("/api/org-units");orgCache=d.org_units||[];
 const byId=Object.fromEntries(orgCache.map(x=>[x.id,x]));
 const opts="<option value=\"\">غير محدد</option>"+orgCache.map(x=>"<option value=\""+esc(x.id)+"\">"+esc(orgLabel(x,byId)+" ("+x.kind+")")+"</option>").join("");
 $("#empUnit").innerHTML=opts;$("#parentUnit").innerHTML=opts;renderOrgRows();
 }catch(e){msg("تعذر تحميل الهيكل التنظيمي: "+e.message)}}
$("#orgSearch")?.addEventListener("input",renderOrgRows);

function renderEmployeeRows(){
 const rows=window.employeeCache||[],q=($("#employeeSearch")?.value||"").trim().toLocaleLowerCase();
 const filtered=rows.filter(x=>[x.employee_number,x.full_name,x.job_title,x.org_unit].some(v=>String(v||"").toLocaleLowerCase().includes(q)));
 $("#employeeCount").textContent="المعروض "+filtered.length+" من أصل "+rows.length+" موظف";
 $("#employeeRows").innerHTML=filtered.length?filtered.map(x=>"<tr><td>"+esc(x.employee_number)+"</td><td>"+esc(x.full_name)+"</td><td>"+esc(x.job_title||"—")+"</td><td>"+esc(x.org_unit||"غير مرتبط")+"</td><td>"+esc(x.source_type==="excel"?"Excel":"إدخال يدوي")+"</td><td>"+esc(x.created_at||"—")+"</td><td><span class='status-chip "+(x.active?"":"bad")+"'>"+(x.active?"فعال":"موقوف")+"</span></td><td><button data-edit-emp='"+esc(x.id)+"'>تعديل</button> <button class='secondary' data-move-emp='"+esc(x.id)+"'>نقل</button> <button class='secondary' data-history-emp='"+esc(x.id)+"'>السجل</button> <button class='secondary' data-emp-toggle='"+esc(x.id)+"' data-active='"+(x.active?"0":"1")+"'>"+(x.active?"إيقاف":"إعادة تفعيل")+"</button></td></tr>").join(""):"<tr><td colspan='8'>"+(rows.length?"لا توجد نتائج مطابقة.":"لا توجد سجلات موظفين بعد.")+"</td></tr>";
 $("#employeeRows").querySelectorAll("[data-edit-emp]").forEach(b=>b.onclick=()=>{const e=window.employeeCache.find(x=>x.id===b.dataset.editEmp);$("#employeeEditId").value=e.id;$("#empNo").value=e.employee_number;$("#empName").value=e.full_name;$("#empTitle").value=e.job_title||"";$("#empUnit").value=e.org_unit_id||"";$("#empNational").value="";$("#addEmployee").textContent="حفظ التعديلات";$("#cancelEmployeeEdit").hidden=false;msg("اترك الرقم الوطني فارغاً للاحتفاظ بالرقم الحالي. تغيير الوحدة يتم من زر النقل حتى يُحفظ التاريخ.");});
 $("#employeeRows").querySelectorAll("[data-move-emp]").forEach(b=>b.onclick=()=>{
  const employee=window.employeeCache.find(x=>x.id===b.dataset.moveEmp);if(!employee)return;
  let dialog=$("#employeeMoveDialog");if(!dialog){dialog=document.createElement("dialog");dialog.id="employeeMoveDialog";dialog.style.cssText="width:min(560px,calc(100% - 24px));max-height:85vh;overflow:auto;border:1px solid #cbd5e1;border-radius:14px;padding:18px";document.body.appendChild(dialog);}
  const options=orgCache.map(x=>"<option value='"+esc(x.id)+"'>"+esc(x.name+" ("+x.kind+")")+"</option>").join("");
  dialog.innerHTML="<h3>نقل الموظف إلى وحدة تنظيمية</h3><p>"+esc(employee.full_name)+"</p><label>الوحدة الجديدة</label><select id='moveEmployeeUnit'>"+options+"</select><label>سبب النقل (إجباري)</label><textarea id='moveEmployeeReason' rows='3' maxlength='500'></textarea><div class='actions'><button id='confirmEmployeeMove'>تأكيد النقل</button><button type='button' class='secondary' id='cancelEmployeeMove'>إلغاء</button></div>";
  $("#moveEmployeeUnit").value=employee.org_unit_id||"";
  $("#cancelEmployeeMove").onclick=()=>dialog.close();
  $("#confirmEmployeeMove").onclick=async()=>{const target=$("#moveEmployeeUnit").value,reason=$("#moveEmployeeReason").value.trim();if(!target||reason.length<3){msg("اختر وحدة واكتب سبباً واضحاً للنقل.");return;}const button=$("#confirmEmployeeMove");button.disabled=true;try{await api("/api/hr/employees/"+employee.id+"/move",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({org_unit_id:target,reason})});dialog.close();msg("تم نقل الموظف وحفظ سجل الوحدة السابقة.",true);await loadEmployees();}catch(e){msg("تعذر نقل الموظف: "+e.message);button.disabled=false;}};
  dialog.showModal();
 });
 $("#employeeRows").querySelectorAll("[data-history-emp]").forEach(b=>b.onclick=async()=>{
  try{const d=await api("/api/hr/employees/"+b.dataset.historyEmp+"/history");let dialog=$("#employeeHistoryDialog");if(!dialog){dialog=document.createElement("dialog");dialog.id="employeeHistoryDialog";dialog.style.cssText="width:min(680px,calc(100% - 24px));max-height:85vh;overflow:auto;border:1px solid #cbd5e1;border-radius:14px;padding:18px";document.body.appendChild(dialog);}
  dialog.innerHTML="<h3>تاريخ الارتباط التنظيمي</h3><div class='table-wrap'><table><thead><tr><th>الوحدة</th><th>من</th><th>إلى</th><th>سبب التغيير</th><th>المنفذ</th></tr></thead><tbody>"+(d.history||[]).map(x=>"<tr><td>"+esc(x.org_unit||"غير مرتبط")+"</td><td>"+esc(x.valid_from)+"</td><td>"+esc(x.valid_to||"حالي")+"</td><td>"+esc(x.reason)+"</td><td>"+esc(x.changed_by||"ترحيل سابق")+"</td></tr>").join("")+"</tbody></table></div><button id='closeEmployeeHistory'>إغلاق</button>";
  dialog.showModal();$("#closeEmployeeHistory").onclick=()=>dialog.close();
  }catch(e){msg("تعذر تحميل تاريخ الموظف: "+e.message);}
 });
 $("#employeeRows").querySelectorAll("[data-emp-toggle]").forEach(b=>b.onclick=async()=>{b.disabled=true;try{await api("/api/hr/employees/"+b.dataset.empToggle+"/status",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({active:b.dataset.active==="1"})});msg("تم تحديث حالة الموظف.",true);await loadEmployees();}catch(e){msg(e.message);b.disabled=false;}});
}
$("#showImportHistory")?.addEventListener("click",async()=>{
 const panel=$("#importHistoryPanel");panel.hidden=false;$("#importHistorySummary").textContent="جارٍ تحميل السجل...";
 try{
  const d=await api("/api/hr/imports"),rows=d.imports||[];
  $("#importHistorySummary").textContent="عمليات الاستيراد المسجلة: "+rows.length;
  $("#importHistoryRows").innerHTML=rows.map(x=>"<tr><td>"+esc(x.import_type==="employees"?"الموظفون":"الهيكل التنظيمي")+"</td><td>"+esc(x.source_filename)+"</td><td>"+esc(({staged:"بانتظار الاعتماد",approved:"معتمد",cancelled:"ملغى"})[x.status]||x.status)+"</td><td>"+esc(x.total_rows)+"</td><td>"+esc(x.error_count)+"</td><td>"+esc(x.created_at)+"</td><td>"+(x.status==="staged"?"<button data-cancel-import='"+esc(x.id)+"'>إلغاء الدفعة</button>":"—")+"</td></tr>").join("")||"<tr><td colspan='7'>لا توجد عمليات استيراد.</td></tr>";
  $("#importHistoryRows").querySelectorAll("[data-cancel-import]").forEach(b=>b.onclick=async()=>{if(!confirm("إلغاء دفعة الاستيراد غير المعتمدة وحذف بيانات المعاينة؟"))return;b.disabled=true;try{await api("/api/hr/imports/"+b.dataset.cancelImport+"/cancel",{method:"POST"});msg("تم إلغاء الدفعة غير المعتمدة.",true);$("#showImportHistory").click();}catch(e){msg("تعذر إلغاء الدفعة: "+e.message);b.disabled=false;}});
 }catch(e){$("#importHistorySummary").textContent="تعذر تحميل السجل: "+e.message;}
});
$("#showUnassignedEmployees")?.addEventListener("click",async()=>{
 const panel=$("#unassignedEmployeesPanel");panel.hidden=false;$("#unassignedReportSummary").textContent="جارٍ إعداد التقرير...";
 try{const d=await api("/api/hr/employees/unassigned");$("#unassignedReportSummary").textContent="عدد الموظفين غير المرتبطين بوحدة تنظيمية: "+d.total+" (يعرض أول "+(d.employees||[]).length+" سجل).";
 $("#unassignedCount").textContent="غير مرتبط: "+d.total;
 $("#unassignedEmployeesRows").innerHTML=(d.employees||[]).map(x=>"<tr><td>"+esc(x.employee_number)+"</td><td>"+esc(x.full_name)+"</td><td>"+esc(x.source_type==="excel"?"Excel":"إدخال يدوي")+"</td><td>"+esc(x.created_at)+"</td></tr>").join("")||"<tr><td colspan='4'>لا توجد سجلات.</td></tr>";
 }catch(e){$("#unassignedReportSummary").textContent="تعذر تحميل التقرير: "+e.message;}
});
async function loadEmployees(){try{
 $("#employeeRows").innerHTML="<tr><td colspan='5'>جارٍ تحميل سجل الموظفين...</td></tr>";
 const d=await api("/api/hr/employees");window.employeeCache=d.employees||[];renderEmployeeRows();
 }catch(e){$("#employeeRows").innerHTML="<tr><td colspan='5'>تعذر تحميل السجل. حاول تحديث الصفحة.</td></tr>";msg(e.message)}}

$("#employeeSearch")?.addEventListener("input",renderEmployeeRows);
function esc(s){return String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}
let excelImportRows=[];
function excelValue(row,en,ar){return String(row[en]??row[ar]??"").trim();}
function validateExcelRows(rows){
 const seenNo=new Set(),seenName=new Set();
 return rows.map((row,i)=>{
  const employee_number=excelValue(row,"employee_number","الرقم الوظيفي");
  const full_name=excelValue(row,"full_name","الاسم الكامل");
  const national_id=excelValue(row,"national_id","الرقم الوطني").replace(/[٠-٩]/g,c=>"٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[۰-۹]/g,c=>"۰۱۲۳۴۵۶۷۸۹".indexOf(c)).replace(/\\D/g,"");
  const job_title=excelValue(row,"job_title","العنوان الوظيفي");
  const orgUnitName=excelValue(row,"org_unit","الوحدة التنظيمية");
  const errors=[],warnings=[];
  let org_unit_id=null;
  if(orgUnitName){
   const key=orgUnitName.normalize("NFKC").replace(/[\\u064B-\\u065F\\u0670\\u0640]/g,"").replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه").replace(/[^\\p{L}\\p{N}]/gu,"").toLowerCase();
   const matches=orgCache.filter(x=>x.name.normalize("NFKC").replace(/[\\u064B-\\u065F\\u0670\\u0640]/g,"").replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه").replace(/[^\\p{L}\\p{N}]/gu,"").toLowerCase()===key);
   if(matches.length===1)org_unit_id=matches[0].id;else errors.push(matches.length?"اسم الوحدة التنظيمية غير فريد":"الوحدة التنظيمية غير موجودة");
  }else warnings.push("غير مرتبط بوحدة تنظيمية");
  if(employee_number.length<2)errors.push("رقم وظيفي مفقود");
  if(full_name.length<5)errors.push("اسم غير مكتمل");
  if(national_id.length<8||national_id.length>20)errors.push("رقم وطني غير صالح");
  const noKey=employee_number.toLowerCase(),nameKey=full_name.normalize("NFKC").replace(/[\\u064B-\\u065F\\u0670\\u0640]/g,"").replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه").replace(/[^\\p{L}\\p{N}]/gu,"").toLowerCase();
  if(noKey&&seenNo.has(noKey))errors.push("رقم وظيفي مكرر داخل الملف");else if(noKey)seenNo.add(noKey);
  if(nameKey&&seenName.has(nameKey))warnings.push("اسم مشابه مكرر داخل الملف؛ يلزم التحقق من أنه ليس موظفاً مكرراً");else if(nameKey)seenName.add(nameKey);
  if(window.employeeCache?.some(x=>String(x.employee_number).toLowerCase()===noKey))errors.push("الرقم الوظيفي موجود مسبقاً في السجل");
  return {row:i+2,employee_number,full_name,national_id,job_title,org_unit_id,errors,warnings};
 });
}
function renderExcelPreview(){
 const box=$("#excelImportPreview");if(!box)return;
 const bad=excelImportRows.filter(x=>x.errors.length).length;
 box.hidden=false;
 $("#excelImportSummary").textContent="عدد الصفوف: "+excelImportRows.length+" | أخطاء: "+bad+" | تنبيهات: "+excelImportRows.reduce((n,x)=>n+x.warnings.length,0)+" | جاهزة: "+(excelImportRows.length-bad);
 $("#excelImportRows").innerHTML=excelImportRows.slice(0,500).map(x=>"<tr><td>"+x.row+"</td><td>"+esc(x.employee_number)+"</td><td>"+esc(x.full_name)+"</td><td>"+esc([...x.errors,...x.warnings].join("، ")||"جاهز")+"</td></tr>").join("");
 $("#applyExcelImport").disabled=bad>0||excelImportRows.length===0||excelImportRows.length>10;
}
$("#excelFile").onchange=async e=>{try{
 const file=e.target.files[0];if(!file)return;
 if(file.size>5*1024*1024)throw Error("حجم الملف يتجاوز 5MB.");
 if(!/\\.(xlsx|xls|csv)$/i.test(file.name))throw Error("الصيغ المدعومة: XLSX أو XLS أو CSV.");
 if(!window.XLSX)throw Error("تعذر تحميل قارئ Excel.");
 const wb=XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:false});
 if(!wb.SheetNames.length)throw Error("الملف لا يحتوي أوراق عمل.");
 const rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:"",raw:false});
 if(!rows.length||rows.length>1000)throw Error("يجب أن يحتوي الملف من 1 إلى 1000 صف بيانات.");
 excelImportRows=validateExcelRows(rows);$("#excelFileStatus").textContent="تم فحص "+file.name+" ("+Math.ceil(file.size/1024)+" KB).";renderExcelPreview();
 }catch(err){excelImportRows=[];$("#excelImportPreview").hidden=true;$("#excelFileStatus").textContent="فشل فحص الملف.";msg("تعذر فحص الملف: "+err.message)}};
let activeEmployeeImportId=null,activeEmployeeImportHasErrors=false;
$("#cancelExcelImport").onclick=async()=>{
 try{if(activeEmployeeImportId)await api("/api/hr/imports/"+activeEmployeeImportId+"/cancel",{method:"POST"});}
 catch(e){msg("تعذر إلغاء دفعة الاستيراد: "+e.message);return;}
 activeEmployeeImportId=null;activeEmployeeImportHasErrors=false;$("#excelFile").value="";excelImportRows=[];$("#excelImportPreview").hidden=true;$("#excelFileStatus").textContent="تم إلغاء المعاينة والدفعة غير المعتمدة.";
};
$("#applyExcelImport").onclick=async()=>{
 const btn=$("#applyExcelImport");
 if(!excelImportRows.length||excelImportRows.some(x=>x.errors.length))return;
 if(activeEmployeeImportHasErrors){msg("هذه الدفعة تحتوي أخطاء مانعة. ألغِها وصحّح الملف ثم أعد المعاينة.");return;}
 btn.disabled=true;
 try{
  if(!activeEmployeeImportId){
   const result=await api("/api/hr/imports/preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
    type:"employees",source_filename:$("#excelFile").files[0]?.name||"employees.xlsx",
    rows:excelImportRows.map(x=>({employee_number:x.employee_number,full_name:x.full_name,national_id:x.national_id,job_title:x.job_title,org_unit_id:x.org_unit_id||null}))
   })});
   activeEmployeeImportId=result.batch_id;activeEmployeeImportHasErrors=result.error_count>0;
   const detail=await api("/api/hr/imports/"+activeEmployeeImportId);
   const rows=detail.rows||[];
   $("#excelImportSummary").textContent="فحص الخادم: "+result.total_rows+" صفاً؛ أخطاء مانعة: "+result.error_count+"؛ تنبيهات تشابه أسماء: "+result.warning_count+".";
   $("#excelImportRows").innerHTML=rows.slice(0,500).map(x=>"<tr><td>"+x.row_number+"</td><td>"+esc(x.payload.employee_number||"")+"</td><td>"+esc(x.payload.full_name||"")+"</td><td>"+esc([...(x.errors||[]),...(x.warnings||[])].join("، ")||"جاهز")+"</td></tr>").join("");
   if(result.error_count){btn.textContent="صحّح الأخطاء ثم أعد المعاينة";msg("تم حفظ تقرير الأخطاء فقط. لم يُضف أي موظف. ألغِ الدفعة، صحّح الملف ثم أعد رفعه.");return;}
   btn.textContent="اعتماد الدفعة المفحوصة";
   if(!confirm("اكتمل فحص الخادم دون أخطاء مانعة. عدد السجلات: "+result.total_rows+". التنبيهات: "+result.warning_count+". اعتماد الاستيراد؟"))return;
  }else{
   if(!confirm("اعتماد دفعة الاستيراد التي تمت معاينتها؟"))return;
  }
  const approved=await api("/api/hr/imports/"+activeEmployeeImportId+"/approve",{method:"POST"});
  msg("تم اعتماد الاستيراد وإضافة "+approved.imported+" موظفاً. رقم الدفعة: "+activeEmployeeImportId,true);
  activeEmployeeImportId=null;activeEmployeeImportHasErrors=false;excelImportRows=[];$("#excelImportPreview").hidden=true;$("#excelFile").value="";await loadEmployees();
 }catch(error){msg("لم يكتمل الاستيراد: "+error.message);}
 finally{btn.disabled=false;}
};
let orgExcelRows=[];
const orgKinds={sector:"sector",قطاع:"sector",division:"division",شعبة:"division",center:"center",مركز:"center","مركز صحي":"center",unit:"unit",وحدة:"unit"};
function readOrgExcel(rows){
 const refs=new Map(),out=[];
 rows.forEach((r,i)=>{
  const name=String(r.name??r["اسم الوحدة"]??r["الوحدة"]??"").trim();
  const rawKind=String(r.kind??r.type??r["النوع"]??"").trim().toLowerCase();
  const kind=orgKinds[rawKind]||rawKind;
  const parentName=String(r.parent_name??r["اسم الوحدة الأعلى"]??r["الوحدة الأعلى"]??"").trim();
  const ref="org-row-"+(i+1),errors=[];
  if(name.length<2||name.length>120)errors.push("اسم الوحدة غير صالح");
  if(!["sector","division","center","unit"].includes(kind))errors.push("نوع الوحدة غير صالح");
  if(i===0&&kind!=="sector"&&!parentName)errors.push("يجب أن يبدأ الملف بقطاع");
  let parentRef=null,parentId=null;
  if(kind==="sector"&&parentName)errors.push("القطاع لا يملك وحدة أعلى");
  if(kind!=="sector"){
   const earlier=out.filter(x=>x.name===parentName);
   if(earlier.length===1)parentRef=earlier[0].ref;
   else {
    const existing=orgCache.filter(x=>x.name===parentName&&x.active!==0);
    if(existing.length===1)parentId=existing[0].id;
    else errors.push(existing.length>1||earlier.length>1?"اسم الوحدة الأعلى غير فريد":"الوحدة الأعلى غير موجودة أو يجب أن تسبق الوحدة في الملف");
   }
  }
  const parentKind=parentRef?out.find(x=>x.ref===parentRef)?.kind:orgCache.find(x=>x.id===parentId)?.kind;
  const allowed={sector:[],division:["sector"],center:["division"],unit:["center"]};
  if(kind!=="sector"&&parentKind&&!allowed[kind].includes(parentKind))errors.push("تسلسل الأنواع التنظيمية غير صحيح");
  if(out.some(x=>x.kind===kind&&x.name.toLocaleLowerCase()===name.toLocaleLowerCase())||orgCache.some(x=>x.kind===kind&&x.name.toLocaleLowerCase()===name.toLocaleLowerCase()))errors.push("وحدة مكررة");
  const item={ref,name,kind,parent_name:parentName,parent_ref:parentRef,parent_id:parentId,errors,row:i+2};out.push(item);
 });
 return out;
}
$("#orgExcelFile")?.addEventListener("change",async e=>{try{
 const file=e.target.files[0];if(!file)return;if(file.size>5*1024*1024)throw Error("حجم الملف يتجاوز 5MB.");if(!window.XLSX)throw Error("قارئ Excel غير متاح.");
 const wb=XLSX.read(await file.arrayBuffer(),{type:"array"});if(!wb.SheetNames.length)throw Error("الملف بلا أوراق.");
 const rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:"",raw:false});if(!rows.length||rows.length>1000)throw Error("عدد الصفوف يجب أن يكون بين 1 و1000.");
 orgExcelRows=readOrgExcel(rows);const bad=orgExcelRows.filter(x=>x.errors.length).length;
 $("#orgExcelRows").innerHTML=orgExcelRows.map(x=>"<tr><td>"+esc(x.name)+"</td><td>"+esc(x.kind)+"</td><td>"+esc(x.parent_name||"—")+"</td><td>"+esc(x.errors.join("؛ ")||"سليم")+"</td></tr>").join("");
 $("#orgExcelSummary").textContent="عدد الوحدات: "+orgExcelRows.length+"؛ أخطاء: "+bad+".";
 $("#applyOrgExcel").disabled=bad>0;$("#orgExcelPreview").hidden=false;$("#orgExcelStatus").textContent="تمت معاينة الملف دون حفظ أي بيانات.";
 }catch(err){orgExcelRows=[];$("#orgExcelPreview").hidden=true;msg("تعذر فحص الهيكل: "+err.message);}});
let activeOrgImportId=null;
$("#cancelOrgExcel")?.addEventListener("click",async()=>{
 try{if(activeOrgImportId)await api("/api/hr/imports/"+activeOrgImportId+"/cancel",{method:"POST"});}
 catch(e){msg("تعذر إلغاء دفعة الهيكل: "+e.message);return;}
 activeOrgImportId=null;$("#orgExcelFile").value="";orgExcelRows=[];$("#orgExcelPreview").hidden=true;$("#orgExcelStatus").textContent="تم إلغاء المعاينة والدفعة غير المعتمدة.";
});
$("#applyOrgExcel")?.addEventListener("click",async()=>{
 if(!orgExcelRows.length||orgExcelRows.some(x=>x.errors.length))return;
 const btn=$("#applyOrgExcel");btn.disabled=true;
 try{
  if(activeOrgImportId){
   const detail=await api("/api/hr/imports/"+activeOrgImportId),errors=(detail.rows||[]).reduce((n,x)=>n+(x.errors||[]).length,0);
   if(errors||detail.batch?.error_count){msg("توجد أخطاء مانعة في الدفعة. ألغِها وصحّح الملف.");return;}
   if(!confirm("اعتماد الدفعة المفحوصة ذات الرقم "+activeOrgImportId+"؟"))return;
   const approved=await api("/api/hr/imports/"+activeOrgImportId+"/approve",{method:"POST"});
   msg("تم استيراد "+approved.imported+" وحدة تنظيمية في عملية اعتماد واحدة.",true);
   activeOrgImportId=null;orgExcelRows=[];$("#orgExcelPreview").hidden=true;$("#orgExcelFile").value="";await loadUnits();await loadAudit();return;
  }
  const preview=await api("/api/hr/imports/preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
   type:"org_units",source_filename:$("#orgExcelFile").files[0]?.name||"org-units.xlsx",
   rows:orgExcelRows.map(x=>({ref:x.ref,name:x.name,kind:x.kind,parent_ref:x.parent_ref,parent_id:x.parent_id}))
  })});
  activeOrgImportId=preview.batch_id;
  const detail=await api("/api/hr/imports/"+activeOrgImportId);
  const rows=detail.rows||[];
  const errors=rows.reduce((n,x)=>n+(x.errors||[]).length,0);
  $("#orgExcelRows").innerHTML=rows.map(x=>"<tr><td>"+esc(x.payload.name||"")+"</td><td>"+esc(x.payload.kind||"")+"</td><td>"+esc([...(x.errors||[]),...(x.warnings||[])].join("؛ ")||"سليم")+"</td></tr>").join("");
  $("#orgExcelSummary").textContent="فحص الخادم: "+preview.total_rows+" وحدة؛ أخطاء مانعة: "+errors+".";
  if(errors){msg("وجدت أخطاء في علاقات الهيكل. لم تُدخل أي وحدة. ألغِ الدفعة وصحّح الملف.");return;}
  if(!confirm("اجتاز الهيكل التنظيمي الفحص. سيتم اعتماد "+preview.total_rows+" وحدة وفق تسلسل قطاع ← شعبة ← مركز ← وحدة. متابعة؟"))return;
  const approved=await api("/api/hr/imports/"+activeOrgImportId+"/approve",{method:"POST"});
  msg("تم استيراد "+approved.imported+" وحدة تنظيمية في عملية اعتماد واحدة.",true);
  activeOrgImportId=null;orgExcelRows=[];$("#orgExcelPreview").hidden=true;$("#orgExcelFile").value="";await loadUnits();await loadAudit();
 }catch(err){msg("تعذر اعتماد الهيكل: "+err.message);}
 finally{btn.disabled=false;}
});
function clearOrgForm(){$("#orgEditId").value="";$("#orgName").value="";$("#orgKind").disabled=false;$("#parentUnit").value="";$("#addOrgUnit").textContent="إضافة إلى الهيكل";$("#cancelOrgEdit").hidden=true;}
$("#cancelOrgEdit").onclick=clearOrgForm;
$("#addOrgUnit").onclick=async()=>{const id=$("#orgEditId").value;try{await api(id?"/api/admin/org-units/"+id:"/api/admin/org-units",{method:id?"PUT":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:$("#orgName").value,kind:$("#orgKind").value,parent_id:$("#parentUnit").value||null})});msg(id?"تم تحديث الوحدة التنظيمية.":"تمت إضافة الوحدة التنظيمية.",true);clearOrgForm();await loadUnits();await loadAudit();}catch(e){msg(e.message)}};
$("#uploadLogo").onclick=async()=>{try{const f=$("#logoFile").files[0];if(!f)throw Error("اختر ملف الشعار");const d=new FormData();d.append("logo",f);await api("/api/admin/logo",{method:"POST",body:d});msg("تم تحديث الشعار الرسمي.",true);}catch(e){msg(e.message)}};
$("#uploadDesign").onclick=async()=>{try{const front=$("#designFront").files[0],back=$("#designBack").files[0];if(!front||!back)throw Error("اختر وجهي التصميم");const d=new FormData();d.append("name",$("#designName").value);d.append("front",front);d.append("back",back);await api("/api/admin/designs",{method:"POST",body:d});msg("تم رفع التصميم بانتظار اعتماده.",true);loadDesigns();}catch(e){msg(e.message)}};
async function loadAdminSettings(){try{const d=await api("/api/admin/settings"),m=Object.fromEntries((d.settings||[]).map(x=>[x.key,x.value]));$("#settingPhone").value=m.admin_phone||"07801710545";$("#settingExpiry").value=m.badge_expiry||"2027-12-31";$("#settingsStatus").textContent="تم تحميل الإعدادات."; }catch(e){$("#settingsStatus").textContent="تعذر تحميل الإعدادات: "+e.message;}}
$("#saveAdminSettings").onclick=async()=>{const btn=$("#saveAdminSettings");btn.disabled=true;try{for(const [key,value] of [["admin_phone",$("#settingPhone").value.trim()],["badge_expiry",$("#settingExpiry").value]])await api("/api/admin/settings",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({key,value})});$("#settingsStatus").textContent="تم حفظ الإعدادات.";msg("تم حفظ إعدادات النظام.",true);await loadAudit();}catch(e){msg("تعذر حفظ الإعدادات: "+e.message);}finally{btn.disabled=false;}};
async function loadDesigns(){try{const d=await api("/api/admin/designs"),rows=d.designs||[];$("#designRows").innerHTML=rows.length?rows.map(x=>"<tr><td>"+esc(x.name)+"</td><td>"+(x.approved?"معتمد":"بانتظار الاعتماد")+"</td><td>"+(x.active?"فعال":"غير فعال")+"</td><td>"+(!x.approved?"<button data-design='"+esc(x.id)+"'>اعتماد وتفعيل</button>":(x.active?"<button class='secondary' data-design-off='"+esc(x.id)+"'>إيقاف</button>":"—"))+"</td></tr>").join(""):"<tr><td colspan='4'>لا توجد تصاميم.</td></tr>";$("#designRows").querySelectorAll("[data-design]").forEach(b=>b.onclick=async()=>{if(!confirm("اعتماد هذا التصميم وتفعيله؟ سيتم إيقاف التصميم الحالي."))return;b.disabled=true;try{await api("/api/admin/designs/"+b.dataset.design+"/approve",{method:"POST"});msg("تم اعتماد التصميم وتفعيله.",true);await loadDesigns();await loadAudit();}catch(e){msg(e.message);b.disabled=false;}});$("#designRows").querySelectorAll("[data-design-off]").forEach(b=>b.onclick=async()=>{if(!confirm("إيقاف التصميم الحالي؟ لن يمكن إصدار طلبات جديدة حتى تفعيل تصميم معتمد آخر."))return;b.disabled=true;try{await api("/api/admin/designs/"+b.dataset.design+"/deactivate",{method:"POST"});msg("تم إيقاف التصميم.",true);await loadDesigns();await loadAudit();}catch(e){msg(e.message);b.disabled=false;}});}catch(e){msg("تعذر تحميل التصاميم: "+e.message)}}
let requestCache=[];
function renderRequests(){
 const status=$("#requestFilter")?.value||"all",q=($("#requestSearch")?.value||"").trim().toLocaleLowerCase();
 const rows=requestCache.filter(x=>(status==="all"||x.status===status)&&[x.full_name,x.employee_number,x.org_unit].some(v=>String(v||"").toLocaleLowerCase().includes(q)));
 const labels={pending:"بانتظار الاعتماد",approved:"معتمد",rejected:"مرفوض",printed:"تمت الطباعة"};
 $("#requestRows").innerHTML=rows.length?rows.map(x=>"<tr><td>"+esc(x.employee_number)+"</td><td>"+esc(x.full_name)+"</td><td>"+esc(x.org_unit||"")+"</td><td>"+(labels[x.status]||esc(x.status))+"</td><td>"+(x.status==="pending"?"<button data-photo='"+esc(x.id)+"'>معاينة الصورة</button> <button data-approve='"+esc(x.id)+"'>اعتماد</button> <button class='secondary' data-reject='"+esc(x.id)+"'>رفض</button>":((x.status==="approved"||x.status==="printed")?"<button data-card='"+esc(x.id)+"'>"+(x.status==="printed"?"إعادة طباعة":"طباعة الباج")+"</button>":"—"))+"</td></tr>").join(""):"<tr><td colspan='5'>لا توجد طلبات مطابقة.</td></tr>";
 $("#requestRows").querySelectorAll("[data-photo]").forEach(b=>b.onclick=()=>window.open("/api/admin/requests/"+b.dataset.photo+"/photo","_blank","noopener"));
 $("#requestRows").querySelectorAll("[data-card]").forEach(b=>b.onclick=()=>window.open("/api/admin/requests/"+b.dataset.card+"/card","_blank","noopener"));
 $("#requestRows").querySelectorAll("[data-approve]").forEach(b=>b.onclick=()=>review(b.dataset.approve,"approved"));
 $("#requestRows").querySelectorAll("[data-reject]").forEach(b=>b.onclick=()=>review(b.dataset.reject,"rejected"));
}
async function loadRequests(){try{
 const d=await api("/api/admin/requests");requestCache=d.requests||[];
 $("#metricRequests").textContent=requestCache.length;$("#metricPending").textContent=requestCache.filter(x=>x.status==="pending").length;
 $("#adminDashboardStatus").textContent="تم تحديث مؤشرات الإدارة.";renderRequests();
 }catch(e){msg("تعذر تحميل الطلبات: "+e.message)}}
$("#requestFilter")?.addEventListener("change",renderRequests);
$("#requestSearch")?.addEventListener("input",renderRequests);

async function review(id,status){const note=status==="rejected"?prompt("اكتب سبب رفض الطلب (إلزامي):"):"";if(status==="rejected"&&(!note||note.trim().length<5)){msg("سبب الرفض مطلوب، ويجب ألا يقل عن 5 أحرف.");return;}if(status==="approved"&&!confirm("تأكيد اعتماد طلب الباج؟"))return;try{await api("/api/admin/requests/"+id+"/review",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({status,note:note.trim()})});msg(status==="approved"?"تم اعتماد الطلب.":"تم رفض الطلب مع توثيق السبب.",true);await loadRequests();await loadAudit();}catch(e){msg(e.message)}}
let auditCache=[];
function renderAudit(){const q=($("#auditSearch")?.value||"").trim().toLocaleLowerCase();const rows=auditCache.filter(x=>[x.created_at,x.actor,x.action,x.entity_type,x.entity_id].some(v=>String(v||"").toLocaleLowerCase().includes(q)));$("#auditRows").innerHTML=rows.length?rows.map(x=>"<tr><td>"+esc(x.created_at)+"</td><td>"+esc(x.actor||"النظام")+"</td><td>"+esc(x.action)+"</td><td>"+esc(x.entity_type)+"</td><td>"+esc(x.entity_id||"")+"</td></tr>").join(""):"<tr><td colspan='5'>لا توجد نتائج مطابقة.</td></tr>";}
async function loadAudit(){try{const d=await api("/api/admin/audit");auditCache=d.events||[];renderAudit();}catch(e){msg("تعذر تحميل سجل التدقيق: "+e.message)}}
$("#auditSearch")?.addEventListener("input",renderAudit);
async function loadHrUsers(){try{
 const d=await api("/api/admin/users"),users=d.users||[];$("#metricHrUsers").textContent=users.length;
 $("#hrRows").innerHTML=users.length?users.map(x=>"<tr><td>"+esc(x.display_name)+"</td><td>"+esc(x.username)+"</td><td><span class='status-chip "+(x.active?"":"bad")+"'>"+(x.active?"فعال":"موقوف")+"</span></td><td>"+(x.active?"<button data-disable-hr='"+esc(x.id)+"'>إيقاف</button> <button data-reset-hr='"+esc(x.id)+"'>تعيين كلمة مرور</button>":"<button data-enable-hr='"+esc(x.id)+"'>إعادة تفعيل</button> <button data-reset-hr='"+esc(x.id)+"'>تعيين كلمة مرور</button>")+"</td></tr>").join(""):"<tr><td colspan='4'>لا توجد حسابات موارد بشرية.</td></tr>";
 $("#hrRows").querySelectorAll("[data-disable-hr]").forEach(b=>b.onclick=async()=>{if(!confirm("سيتم إيقاف الحساب وإنهاء جلساته الحالية. هل تريد المتابعة؟"))return;b.disabled=true;try{await api("/api/admin/users/"+b.dataset.disableHr+"/disable",{method:"POST"});msg("تم إيقاف الحساب وإنهاء جلساته.",true);await loadHrUsers();await loadAudit();}catch(e){msg(e.message);b.disabled=false;}});
 $("#hrRows").querySelectorAll("[data-reset-hr]").forEach(b=>b.onclick=async()=>{const password=prompt("أدخل كلمة مرور مؤقتة جديدة (14 حرفاً على الأقل). سيتم إنهاء جميع جلسات الحساب.");if(password===null)return;if(password.length<14){msg("كلمة المرور يجب ألا تقل عن 14 حرفاً.");return;}if(!confirm("تأكيد إعادة تعيين كلمة المرور؟"))return;b.disabled=true;try{await api("/api/admin/users/"+b.dataset.resetHr+"/password",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password})});msg("تم تغيير كلمة المرور وإنهاء الجلسات السابقة. سلّمها للموظف عبر قناة آمنة.",true);await loadAudit();}catch(e){msg(e.message);b.disabled=false;}});
 $("#hrRows").querySelectorAll("[data-enable-hr]").forEach(b=>b.onclick=async()=>{if(!confirm("إعادة تفعيل حساب الموارد البشرية؟"))return;b.disabled=true;try{await api("/api/admin/users/"+b.dataset.enableHr+"/enable",{method:"POST"});msg("تمت إعادة تفعيل الحساب.",true);await loadHrUsers();await loadAudit();}catch(e){msg(e.message);b.disabled=false;}});
 }catch(e){msg("تعذر تحميل حسابات الموارد البشرية: "+e.message)}}

$("#addHr").onclick=async()=>{try{await api("/api/admin/users",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:$("#hrUser").value,password:$("#hrPass").value,display_name:$("#hrDisplay").value,role:"hr_manager"})});msg("تم إنشاء حساب مدير الموارد البشرية.",true);loadHrUsers();}catch(e){msg(e.message)}};
$("#reloadRequests").onclick=loadRequests;
refreshAuth();

// Cache only the public application shell. API requests and personal data are never stored offline.
if ("serviceWorker" in navigator && location.protocol === "https:") {
 navigator.serviceWorker.register("/sw.js").catch(() => {});
}
