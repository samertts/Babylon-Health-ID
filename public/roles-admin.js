"use strict";
const $=selector=>document.querySelector(selector);
async function api(path,options={}){
 const response=await fetch(path,{credentials:"same-origin",cache:"no-store",...options,headers:{"Accept":"application/json",...(options.headers||{})}});
 const data=await response.json().catch(()=>({error:"invalid_response"}));
 if(!response.ok)throw new Error(data.error||("http_"+response.status));
 return data;
}
const status=$("#status"),accountSelect=$("#account"),roleSelect=$("#role"),assignButton=$("#assign"),feedback=$("#feedback"),currentAssignment=$("#currentAssignment");
let users=[],roles=[];
function esc(value){return String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));}
function renderRoles(){
 $("#roles").innerHTML=roles.map(role=>"<article class='role'><strong>"+esc(role.name)+" ("+esc(role.code)+")</strong><span>"+esc(role.description||"")+"</span><div class='muted'>الحالة: "+(role.active?"فعال":"غير فعال")+" — الحسابات المسندة: "+Number(role.assigned_users||0)+"</div><ul>"+(role.permissions||[]).map(permission=>"<li>"+esc(permission)+"</li>").join("")+"</ul></article>").join("")||"<p>لا توجد أدوار.</p>";
}
function selectedUser(){return users.find(item=>item.id===accountSelect.value)||null;}
function roleOptionsFor(user){
 if(!user||user.role!=="hr_manager")return [];
 const allowedProfiles={
  hr_manager:["employees.read","employees.write","org.read"],
  badge_operator:["badges.condition","requests.print","requests.read","requests.review"]
 };
 return roles.filter(role=>{
  const expected=allowedProfiles[role.code],permissions=(role.permissions||[]).slice().sort();
  return !!expected&&permissions.length===expected.length&&expected.slice().sort().every((permission,index)=>permissions[index]===permission);
 });
}
function renderRoleOptions(selectedId=""){
 const available=roleOptionsFor(selectedUser());
 roleSelect.innerHTML="<option value=''>"+(available.length?"اختر دوراً":"لا توجد أدوار متوافقة مع نوع الحساب")+"</option>"+available.map(role=>"<option value='"+esc(role.id)+"'>"+esc(role.name)+" ("+esc(role.code)+")</option>").join("");
 if(selectedId&&available.some(role=>role.id===selectedId))roleSelect.value=selectedId;
}
function renderUsers(selectedId=accountSelect.value){
 accountSelect.innerHTML="<option value=''>اختر حساباً</option>"+users.map(user=>{
  const assigned=user.assigned_role_name||user.assigned_role_code||"لا يوجد دور ديناميكي";
  return "<option value='"+esc(user.id)+"'>"+esc(user.display_name)+" — "+esc(user.username)+" — الدور: "+esc(assigned)+(user.active?"":" (موقوف)")+"</option>";
 }).join("");
 if(selectedId&&users.some(user=>user.id===selectedId))accountSelect.value=selectedId;
 renderRoleOptions();renderCurrentAssignment();refreshAssignButton();
}
function renderCurrentAssignment(){
 const user=selectedUser();
 if(!user){currentAssignment.textContent="اختر حساباً لعرض دوره الحالي.";return;}
 const legacy=user.role||"غير محدد";
 if(user.assigned_role_id){
  currentAssignment.textContent="الدور الأساسي للحساب: "+legacy+" — الدور الديناميكي الحالي: "+(user.assigned_role_name||user.assigned_role_code||user.assigned_role_id)+" ("+(Number(user.assigned_role_active)===1?"فعال":"غير فعال")+"). اختيار دور آخر سيستبدل التعيين الديناميكي الحالي.";
 }else{
  currentAssignment.textContent="الدور الأساسي للحساب: "+legacy+" — لا يوجد تعيين دور ديناميكي حالياً.";
 }
}
function refreshAssignButton(){
 const user=selectedUser();
 assignButton.disabled=!(user&&roleSelect.value&&roleOptionsFor(user).some(role=>role.id===roleSelect.value));
 if(user&&roleSelect.value&&user.assigned_role_id===roleSelect.value)assignButton.disabled=true;
}
async function loadAdminData(selectedId=""){
 const [userData,roleData]=await Promise.all([api("/api/admin/users"),api("/api/admin/roles")]);
 users=(userData.users||[]).filter(user=>user.role!=="system_admin");
 roles=(roleData.roles||[]).filter(role=>role.active&&!(role.permissions||[]).includes("users.manage"));
 renderUsers(selectedId); renderRoles();refreshAssignButton();
}
async function initialize(){
 try{
  const me=await api("/api/auth/me");
  if(!me.user||me.user.role!=="system_admin")throw new Error("هذه الصفحة متاحة لمسؤول النظام فقط.");
  await loadAdminData();
  $("#assignPanel").hidden=false;$("#rolesPanel").hidden=false;status.textContent="تم التحقق من صلاحية مسؤول النظام وتحميل الحسابات والأدوار والتعيينات الحالية.";status.className="ok";
 }catch(error){status.textContent="تعذر فتح إدارة الأدوار: "+error.message;status.className="error";}
}
accountSelect.addEventListener("change",()=>{renderRoleOptions();renderCurrentAssignment();refreshAssignButton();});
roleSelect.addEventListener("change",refreshAssignButton);
assignButton.addEventListener("click",async()=>{
 const user=selectedUser(),role=roles.find(item=>item.id===roleSelect.value);
 if(!user||!role||user.assigned_role_id===role.id)return;
 const previous=user.assigned_role_name||user.assigned_role_code||"لا يوجد";
 if(!window.confirm("الدور الحالي: "+previous+"\nالدور الجديد: "+role.name+"\nسيتم استبدال التعيين الديناميكي الحالي للحساب. هل تريد المتابعة؟"))return;
 assignButton.disabled=true;feedback.textContent="جارٍ تنفيذ الإسناد…";feedback.className="muted";
 try{
  await api("/api/admin/users/"+encodeURIComponent(user.id)+"/role",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({role_id:role.id})});
 }catch(error){feedback.textContent="فشل إسناد الدور: "+error.message;feedback.className="error";refreshAssignButton();return;}
 feedback.textContent="تم إسناد الدور وتسجيل العملية في سجل التدقيق.";feedback.className="ok";
 try{
  await loadAdminData(user.id);
 }catch(error){
  feedback.textContent="تم إسناد الدور بنجاح، لكن تعذر تحديث بيانات العرض. أعد تحميل الصفحة للتحقق من التعيين. ("+error.message+")";
  feedback.className="error";
 }
 refreshAssignButton();
});
initialize();
