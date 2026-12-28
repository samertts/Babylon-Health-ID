import os,re,csv,io,secrets,hashlib,hmac
from pathlib import Path
from datetime import datetime,timedelta
from functools import wraps
from flask import Flask,request,redirect,url_for,render_template,session,flash,abort,send_from_directory
from flask_sqlalchemy import SQLAlchemy
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from werkzeug.security import check_password_hash
from werkzeug.utils import secure_filename
from PIL import Image
import pytesseract

db=SQLAlchemy()
limiter=Limiter(key_func=get_remote_address, default_limits=['300 per day','60 per hour'], storage_uri=os.environ.get('RATELIMIT_STORAGE_URI','memory://'))
class Employee(db.Model):
 id=db.Column(db.Integer,primary_key=True); full_name=db.Column(db.String(180),nullable=False,index=True); national_number=db.Column(db.String(32),unique=True,nullable=False,index=True); employee_number=db.Column(db.String(40),unique=True,nullable=False,index=True); sector=db.Column(db.String(120),nullable=False,default="قطاع الهاشمية"); department=db.Column(db.String(160),nullable=False); unit=db.Column(db.String(160),nullable=False); job_title=db.Column(db.String(160),default=""); active=db.Column(db.Boolean,default=True,nullable=False)
class BadgeRequest(db.Model):
 id=db.Column(db.Integer,primary_key=True); employee_id=db.Column(db.Integer,db.ForeignKey("employee.id"),nullable=False,index=True); photo_path=db.Column(db.String(500),nullable=False); status=db.Column(db.String(20),default="pending",nullable=False,index=True); admin_note=db.Column(db.String(500),default="",nullable=False); created_at=db.Column(db.DateTime,default=datetime.utcnow,nullable=False); reviewed_at=db.Column(db.DateTime); public_token_hash=db.Column(db.String(64),unique=True,index=True); employee=db.relationship("Employee")
class Setting(db.Model):
 key=db.Column(db.String(80),primary_key=True); value=db.Column(db.String(500),nullable=False,default="")
class OrgItem(db.Model):
 id=db.Column(db.Integer,primary_key=True); kind=db.Column(db.String(20),nullable=False,index=True); name=db.Column(db.String(160),nullable=False); parent_name=db.Column(db.String(160),default="",nullable=False); active=db.Column(db.Boolean,default=True,nullable=False)
class AuditEvent(db.Model):
 id=db.Column(db.Integer,primary_key=True); actor=db.Column(db.String(80),nullable=False); action=db.Column(db.String(100),nullable=False); object_type=db.Column(db.String(60),nullable=False); object_id=db.Column(db.String(80),default="",nullable=False); created_at=db.Column(db.DateTime,default=datetime.utcnow,nullable=False)

def digits(s): return (s or "").translate(str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹","01234567890123456789"))
def norm(s):
 s=digits(s).lower(); s=re.sub(r"[\u064B-\u065F\u0670ـ]","",s)
 for a,b in [("أ","ا"),("إ","ا"),("آ","ا"),("ى","ي")]: s=s.replace(a,b)
 return re.sub(r"[^\w]","",s,flags=re.UNICODE)
def csrf():
 if "csrf" not in session: session["csrf"]=secrets.token_urlsafe(32)
 return session["csrf"]
def verify_csrf():
 if not hmac.compare_digest(session.get("csrf",""),request.form.get("csrf","")): abort(400)
def audit(action,kind,obj=""): db.session.add(AuditEvent(actor=session.get("admin_user","public"),action=action,object_type=kind,object_id=str(obj)))
def admin(fn):
 @wraps(fn)
 def w(*a,**k):
  if not session.get("admin_user"): return redirect(url_for("admin_login"))
  return fn(*a,**k)
 return w
def setting(key):
 x=db.session.get(Setting,key); return x.value if x else ""
def set_setting(key,value):
 x=db.session.get(Setting,key)
 if x is None: db.session.add(Setting(key=key,value=value))
 else: x.value=value
def validate_image(file):
 ext=(secure_filename(file.filename or "").rsplit(".",1)[-1]).lower()
 if ext not in {"jpg","jpeg","png","webp"}: raise ValueError("الصيغة المسموحة JPG أو PNG أو WEBP")
 file.stream.seek(0,2); size=file.stream.tell(); file.stream.seek(0)
 if size>8*1024*1024: raise ValueError("حجم الصورة يجب ألا يتجاوز 8 ميغابايت")
 im=Image.open(file.stream); im.verify(); file.stream.seek(0); return ext

def create_app():
 app=Flask(__name__,instance_relative_config=True); Path(app.instance_path).mkdir(parents=True,exist_ok=True)
 store=Path(os.environ.get("BHI_PRIVATE_STORAGE",Path(app.instance_path)/"private")); store.mkdir(parents=True,exist_ok=True)
 uri=os.environ.get("DATABASE_URL","sqlite:///"+str(Path(app.instance_path)/"bhi.sqlite3"))
 if uri.startswith("postgres://"): uri=uri.replace("postgres://","postgresql+psycopg://",1)
 elif uri.startswith("postgresql://"): uri=uri.replace("postgresql://","postgresql+psycopg://",1)
 app.config.update(SECRET_KEY=os.environ.get("BHI_SECRET_KEY",""),SQLALCHEMY_DATABASE_URI=uri,SQLALCHEMY_TRACK_MODIFICATIONS=False,MAX_CONTENT_LENGTH=9*1024*1024,SESSION_COOKIE_HTTPONLY=True,SESSION_COOKIE_SAMESITE="Lax",SESSION_COOKIE_SECURE=os.environ.get("BHI_HTTPS","0")=="1",PERMANENT_SESSION_LIFETIME=timedelta(minutes=30),PRIVATE_STORAGE=str(store),ADMIN_USER=os.environ.get("BHI_ADMIN_USERNAME","admin"),ADMIN_HASH=os.environ.get("BHI_ADMIN_PASSWORD_HASH",""))
 if len(app.config["SECRET_KEY"])<32: raise RuntimeError("Set BHI_SECRET_KEY to a random secret of at least 32 characters")
 if os.environ.get("BHI_ENV")=="production":
  if not uri.startswith("postgresql+psycopg://"): raise RuntimeError("Production requires PostgreSQL via DATABASE_URL")
  if not os.environ.get("BHI_PRIVATE_STORAGE"): raise RuntimeError("Production requires a persistent private BHI_PRIVATE_STORAGE mount")
  if not os.environ.get("RATELIMIT_STORAGE_URI","").startswith(("redis://","rediss://")): raise RuntimeError("Production requires Redis-backed rate limiting")
  if os.environ.get("BHI_HTTPS")!="1": raise RuntimeError("Production requires BHI_HTTPS=1 behind TLS")
 if not app.config["ADMIN_HASH"]: raise RuntimeError("Set BHI_ADMIN_PASSWORD_HASH before starting the service")
 db.init_app(app); limiter.init_app(app)
 @app.before_request
 def init_csrf(): csrf()
 @app.after_request
 def headers(r):
  r.headers.update({"X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"strict-origin-when-cross-origin","Permissions-Policy":"camera=(self), microphone=(), geolocation=()","Cache-Control":"no-store","Content-Security-Policy":"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'"}); return r
 @app.context_processor
 def globals(): return {"csrf_token":csrf(),"official_logo":setting("official_logo"),"approved_design":setting("approved_design")}
 with app.app_context(): db.create_all()
 @app.get("/")
 def home(): return render_template("home.html")
 @app.route("/employee",methods=["GET","POST"])
 @limiter.limit("5 per hour", methods=["POST"])
 def employee_portal():
  if request.method=="POST":
   verify_csrf()
   if request.form.get("website"): abort(400)
   card=request.files.get("national_card"); name=request.form.get("card_name","").strip(); number=re.sub(r"\D","",digits(request.form.get("national_number","")))
   if not card or not card.filename or not name or len(number)<8:
    flash("التقط صورة البطاقة بالكاميرا وأدخل الاسم والرقم الوطني.","error"); return redirect(url_for("employee_portal"))
   try:
    validate_image(card); image=Image.open(card.stream).convert("RGB"); text=pytesseract.image_to_string(image,lang=os.environ.get("TESSERACT_LANG","ara+eng"))
   except Exception:
    flash("تعذرت قراءة البطاقة. تحقق من وضوح الصورة وتثبيت Tesseract واللغة العربية بالخادم.","error"); return redirect(url_for("employee_portal"))
   if number not in re.sub(r"\D","",digits(text)) or not all(norm(t) in norm(text) for t in name.split() if len(norm(t))>1):
    flash("تعذر تأكيد الاسم والرقم من الصورة. أعد التصوير بإضاءة جيدة.","error"); return redirect(url_for("employee_portal"))
   emp=Employee.query.filter_by(national_number=number,active=True).first()
   if not emp or norm(emp.full_name)!=norm(name):
    audit("identity_match_failed","employee",hashlib.sha256(number.encode()).hexdigest()[:16]); db.session.commit()
    flash("لم يتم العثور على اسمك أو رقمك الوطني في سجل الموظفين.","error"); return redirect(url_for("employee_portal"))
   session.clear(); session["csrf"]=secrets.token_urlsafe(32); session["verified_employee_id"]=emp.id; session.permanent=True
   audit("identity_match_passed","employee",emp.id); db.session.commit(); return redirect(url_for("badge_request"))
  return render_template("employee.html")
 @app.route("/request",methods=["GET","POST"])
 def badge_request():
  emp=db.session.get(Employee,session.get("verified_employee_id")) if session.get("verified_employee_id") else None
  if not emp or not emp.active: session.pop("verified_employee_id",None); return redirect(url_for("employee_portal"))
  if request.method=="POST":
   verify_csrf(); photo=request.files.get("photo")
   if not photo or not photo.filename: photo=request.files.get("photo_gallery")
   if not photo or not photo.filename: flash("التقط صورتك أو اخترها من الاستوديو.","error"); return redirect(url_for("badge_request"))
   try:
    ext=validate_image(photo); filename=secrets.token_hex(24)+"."+ext; photo.save(Path(app.config["PRIVATE_STORAGE"])/filename)
   except Exception as e: flash(str(e),"error"); return redirect(url_for("badge_request"))
   token=secrets.token_urlsafe(32); item=BadgeRequest(employee_id=emp.id,photo_path=filename,public_token_hash=hashlib.sha256(token.encode()).hexdigest()); db.session.add(item); db.session.flush(); audit("badge_request_submitted","badge_request",item.id); db.session.commit()
   session.pop("verified_employee_id",None); session["badge_tracking_token"]=token; flash("تم استلام الطلب وإرساله إلى الإدارة للاعتماد.","success"); return redirect(url_for("request_status"))
  return render_template("request.html",employee=emp)
 @app.get("/status")
 def request_status():
  token=session.get("badge_tracking_token")
  if not token: return redirect(url_for("employee_portal"))
  digest=hashlib.sha256(token.encode()).hexdigest()
  item=BadgeRequest.query.filter_by(public_token_hash=digest).first()
  if not item: session.pop("badge_tracking_token",None); return redirect(url_for("employee_portal"))
  return render_template("status.html",item=item)

 @app.get("/badge/photo")
 def badge_photo():
  token=session.get("badge_tracking_token")
  if not token: abort(404)
  item=BadgeRequest.query.filter_by(public_token_hash=hashlib.sha256(token.encode()).hexdigest(),status="approved").first()
  if not item: abort(404)
  return send_from_directory(app.config["PRIVATE_STORAGE"],item.photo_path)

 @app.get("/badge/logo")
 def badge_logo():
  token=session.get("badge_tracking_token")
  if not token: abort(404)
  item=BadgeRequest.query.filter_by(public_token_hash=hashlib.sha256(token.encode()).hexdigest(),status="approved").first()
  logo=setting("official_logo")
  if not item or not logo: abort(404)
  return send_from_directory(app.config["PRIVATE_STORAGE"],logo)

 @app.get("/badge")
 def approved_badge():
  token=session.get("badge_tracking_token")
  if not token: abort(404)
  item=BadgeRequest.query.filter_by(public_token_hash=hashlib.sha256(token.encode()).hexdigest()).first()
  if not item or item.status!="approved": abort(404)
  return render_template("badge.html",item=item)

 @app.route("/admin/login",methods=["GET","POST"])
 @limiter.limit("10 per minute", methods=["POST"])
 def admin_login():
  if request.method=="POST":
   verify_csrf()
   if request.form.get("username")==app.config["ADMIN_USER"] and check_password_hash(app.config["ADMIN_HASH"],request.form.get("password","")):
    session.clear(); session["csrf"]=secrets.token_urlsafe(32); session["admin_user"]=app.config["ADMIN_USER"]; session.permanent=True; audit("admin_login","admin",app.config["ADMIN_USER"]); db.session.commit(); return redirect(url_for("admin_dashboard"))
   flash("اسم المستخدم أو كلمة المرور غير صحيحة.","error")
  return render_template("admin_login.html")
 @app.post("/admin/logout")
 @admin
 def admin_logout(): verify_csrf(); session.clear(); return redirect(url_for("home"))
 @app.get("/admin")
 @admin
 def admin_dashboard():
  requests_list=BadgeRequest.query.order_by(BadgeRequest.created_at.desc()).limit(100).all()
  employees=Employee.query.order_by(Employee.full_name).limit(500).all()
  return render_template("admin.html",requests_list=requests_list,employees=employees,org_items=OrgItem.query.order_by(OrgItem.kind,OrgItem.name).all(),pending_logo=setting("pending_logo"),pending_design=setting("pending_design"))
 @app.post("/admin/structure/add")
 @admin
 def structure_add():
  verify_csrf(); kind=request.form.get("kind"); name=request.form.get("name","").strip(); parent=request.form.get("parent_name","").strip()
  if kind not in {"sector","department","unit"} or not name: flash("حدد نوع العنصر واكتب اسمه.","error"); return redirect(url_for("admin_dashboard"))
  exists=OrgItem.query.filter_by(kind=kind,name=name,parent_name=parent).first()
  if exists: flash("هذا العنصر مسجل مسبقاً.","error")
  else: db.session.add(OrgItem(kind=kind,name=name,parent_name=parent)); audit("organization_item_added",kind,name); db.session.commit(); flash("تمت إضافة عنصر الهيكل التنظيمي.","success")
  return redirect(url_for("admin_dashboard"))

 @app.post("/admin/employees/add")
 @admin
 def add_employee():
  verify_csrf(); n=re.sub(r"\D","",digits(request.form.get("national_number",""))); name=request.form.get("full_name","").strip(); num=request.form.get("employee_number","").strip()
  if not name or len(n)<8 or not num: flash("الاسم والرقم الوطني والرقم الوظيفي إلزامية.","error"); return redirect(url_for("admin_dashboard"))
  db.session.add(Employee(full_name=name,national_number=n,employee_number=num,sector=request.form.get("sector","قطاع الهاشمية"),department=request.form.get("department",""),unit=request.form.get("unit",""),job_title=request.form.get("job_title","")))
  try: db.session.flush(); audit("employee_created","employee"); db.session.commit(); flash("تمت إضافة الموظف.","success")
  except Exception: db.session.rollback(); flash("الرقم الوطني أو الوظيفي موجود مسبقاً.","error")
  return redirect(url_for("admin_dashboard"))
 @app.post("/admin/employees/import")
 @admin
 def import_employees():
  verify_csrf(); f=request.files.get("roster")
  if not f or not f.filename.lower().endswith(".csv"): flash("ارفع ملف CSV بترميز UTF-8.","error"); return redirect(url_for("admin_dashboard"))
  try:
   reader=csv.DictReader(io.StringIO(f.stream.read().decode("utf-8-sig"))); required={"full_name","national_number","employee_number","sector","department","unit","job_title"}
   if not required.issubset(set(reader.fieldnames or [])): raise ValueError("أعمدة CSV غير مكتملة")
   count=0
   for row in reader:
    n=re.sub(r"\D","",digits(row["national_number"])); num=row["employee_number"].strip()
    if not row["full_name"].strip() or len(n)<8 or not num: continue
    if Employee.query.filter((Employee.national_number==n)|(Employee.employee_number==num)).first(): continue
    db.session.add(Employee(full_name=row["full_name"].strip(),national_number=n,employee_number=num,sector=row["sector"].strip(),department=row["department"].strip(),unit=row["unit"].strip(),job_title=row["job_title"].strip())); count+=1
   audit("roster_imported","employee",count); db.session.commit(); flash(f"تم استيراد {count} سجل جديد.","success")
  except Exception as e: db.session.rollback(); flash("فشل الاستيراد: "+str(e),"error")
  return redirect(url_for("admin_dashboard"))
 @app.post("/admin/branding/upload")
 @admin
 def branding_upload():
  verify_csrf(); kind=request.form.get("kind"); f=request.files.get("asset")
  if kind not in {"logo","design"} or not f or not f.filename: flash("اختر نوع الملف وارفع صورة.","error"); return redirect(url_for("admin_dashboard"))
  try:
   ext=validate_image(f); name=secrets.token_hex(24)+"."+ext; f.save(Path(app.config["PRIVATE_STORAGE"])/name); set_setting("pending_"+kind,name); audit("branding_pending",kind,name); db.session.commit(); flash("تم رفع الملف بانتظار اعتماد المسؤول.","success")
  except Exception as e: flash(str(e),"error")
  return redirect(url_for("admin_dashboard"))
 @app.post("/admin/branding/approve")
 @admin
 def branding_approve():
  verify_csrf(); kind=request.form.get("kind")
  if kind not in {"logo","design"}: abort(400)
  pending=setting("pending_"+kind)
  if not pending or not (Path(app.config["PRIVATE_STORAGE"])/pending).is_file(): flash("لا يوجد ملف صالح للاعتماد.","error")
  else: set_setting("official_logo" if kind=="logo" else "approved_design",pending); set_setting("pending_"+kind,""); audit("branding_approved",kind,pending); db.session.commit(); flash("تم اعتماد الملف.","success")
  return redirect(url_for("admin_dashboard"))
 @app.post("/admin/requests/<int:rid>/review")
 @admin
 def review(rid):
  verify_csrf(); item=db.get_or_404(BadgeRequest,rid); decision=request.form.get("decision")
  if decision not in {"approved","rejected"}: abort(400)
  item.status=decision; item.admin_note=request.form.get("admin_note","")[:500]; item.reviewed_at=datetime.utcnow(); audit("request_"+decision,"badge_request",rid); db.session.commit(); flash("تم تحديث حالة الطلب.","success"); return redirect(url_for("admin_dashboard"))
 @app.get("/admin/private/<path:filename>")
 @admin
 def private_file(filename): return send_from_directory(app.config["PRIVATE_STORAGE"],filename)
 return app
