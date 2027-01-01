"use strict";
const $=selector=>document.querySelector(selector);
async function api(path,options={}){
 const response=await fetch(path,{credentials:"same-origin",cache:"no-store",...options,headers:{"Accept":"application/json",...(options.headers||{})}});
 const data=await response.json().catch(()=>({error:"invalid_response"}));
 if(!response.ok)throw new Error(data.error||("http_"+response.status));
 return data;
}
const status=$("#status"),accountSelect=$("#account"),roleSelect=$("#role"),assignButton=$("#assign"),feedback=$("#feedback");
let users=[],roles=[];
function esc(value){return String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));}
function renderRoles(){
 $("#roles").innerHTML=roles.map(role=>"<article class='role'><strong>"+esc(role.name)+" ("+esc(role.code)+")</strong><span>"+esc(role.description||"")+"</span><div class='muted'>الحالة: "+(role.active?"فعال":"غير فعال")+" — الحسابات المسندة: "+Number(role.assigned_users||0)+"</div><ul>"+(role.permissions||[]).map(permission=>"<li>"+esc(permission)+"</li>").join("")+"</ul></article>").join("")||"<p>لا توجد أدوار.</p>";
}
function refreshAssignButton(){assignButton.disabled=!(accountSelect.value&&roleSelect.value);}
async function initialize(){
 try{
  const me=await api("/api/auth/me");
  if(!me.user||me.user.role!=="system_admin")throw new Error("هذه الصفحة متاحة لمسؤول النظام فقط.");
  const [userData,roleData]=await Promise.all([api("/api/admin/users"),api("/api/admin/roles")]);
  users=(userData.users||[]).filter(user=>user.role!=="system_admin");
  roles=(roleData.roles||[]).filter(role=>role.active&&!(role.permissions||[]).includes("users.manage"));
  accountSelect.innerHTML="<option value=''>اختر حساباً</option>"+users.map(user=>"<option value='"+esc(user.id)+"'>"+esc(user.display_name)+" — "+esc(user.username)+(user.active?"":" (موقوف)")+"</option>").join("");
  roleSelect.innerHTML="<option value=''>اختر دوراً</option>"+roles.map(role=>"<option value='"+esc(role.id)+"'>"+esc(role.name)+" ("+esc(role.code)+")</option>").join("");
  renderRoles();$("#assignPanel").hidden=false;$("#rolesPanel").hidden=false;status.textContent="تم التحقق من صلاحية مسؤول النظام وتحميل البيانات.";status.className="ok";refreshAssignButton();
 }catch(error){status.textContent="تعذر فتح إدارة الأدوار: "+error.message;status.className="error";}
}
accountSelect.addEventListener("change",refreshAssignButton);roleSelect.addEventListener("change",refreshAssignButton);
assignButton.addEventListener("click",async()=>{
 const user=users.find(item=>item.id===accountSelect.value),role=roles.find(item=>item.id===roleSelect.value);
 if(!user||!role)return;
 if(!window.confirm("سيتم إسناد الدور "+role.name+" إلى الحساب "+user.display_name+"، واستبدال تعيين الدور الديناميكي السابق إن وجد. هل تريد المتابعة؟"))return;
 assignButton.disabled=true;feedback.textContent="جارٍ تنفيذ الإسناد…";feedback.className="muted";
 try{
  await api("/api/admin/users/"+encodeURIComponent(user.id)+"/role",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({role_id:role.id})});
  feedback.textContent="نجح إسناد الدور. تم تسجيل العملية في سجل التدقيق.";feedback.className="ok";
  const refreshed=await api("/api/admin/roles");roles=(refreshed.roles||[]).filter(item=>item.active&&!(item.permissions||[]).includes("users.manage"));renderRoles();
 }catch(error){feedback.textContent="فشل إسناد الدور: "+error.message;feedback.className="error";}
 finally{refreshAssignButton();}
});
initialize();
