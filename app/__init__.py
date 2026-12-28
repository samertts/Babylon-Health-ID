import os,re,csv,io,secrets,hashlib,hmac,unicodedata
from pathlib import Path
from datetime import datetime,timedelta
from functools import wraps
from flask import Flask,request,redirect,url_for,render_template,session,flash,abort,send_from_directory,send_file
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import text
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from werkzeug.security import check_password_hash,generate_password_hash
from werkzeug.utils import secure_filename
from werkzeug.middleware.proxy_fix import ProxyFix
from PIL import Image
import pytesseract

db=SQLAlchemy()
limiter=Limiter(key_func=get_remote_address,default_limits=["300 per day","60 per hour"],storage_uri=os.environ.get("RATELIMIT_STORAGE_URI","memory://"))

class AdminUser(db.Model):
 id=db.Column(db.Integer,primary_key=True)
 username=db.Column(db.String(80),unique=True,nullable=False)
 password_hash=db.Column(db.String(300),nullable=False)
 role=db.Column(db.String(30),nullable=False,index=True)
 active=db.Column(db.Boolean,nullable=False,default=True)
 created_at=db.Column(db.DateTime,nullable=False,default=datetime.utcnow)

class Employee(db.Model):
 id=db.Column(db.Integer,primary_key=True)
 full_name=db.Column(db.String(180),nullable=False,index=True)
 national_number=db.Column(db.String(32),unique=True,nullable=False,index=True)
 employee_number=db.Column(db.String(40),unique=True,nullable=False,index=True)
 sector=db.Column(db.String(120),nullable=False,default="قطاع الهاشمية")
 department=db.Column(db.String(160),nullable=False)
 unit=db.Column(db.String(160),nullable=False)
 job_title=db.Column(db.String(160),default="")
 active=db.Column(db.Boolean,nullable=False,default=True)

class BadgeRequest(db.Model):
 id=db.Column(db.Integer,primary_key=True)
 employee_id=db.Column(db.Integer,db.ForeignKey("employee.id"),nullable=False,index=True)
 photo_path=db.Column(db.String(500),nullable=False)
 status=db.Column(db.String(20),nullable=False,default="pending",index=True)
 admin_note=db.Column(db.String(500),nullable=False,default="")
 created_at=db.Column(db.DateTime,nullable=False,default=datetime.utcnow)
 reviewed_at=db.Column(db.DateTime)
 public_token_hash=db.Column(db.String(64),unique=True,index=True)
 employee=db.relationship("Employee")

class Setting(db.Model):
 key=db.Column(db.String(80),primary_key=True)
 value=db.Column(db.String(500),nullable=False,default="")

class OrgItem(db.Model):
 id=db.Column(db.Integer,primary_key=True)
 kind=db.Column(db.String(20),nullable=False,index=True)
 name=db.Column(db.String(160),nullable=False)
 parent_name=db.Column(db.String(160),default="",nullable=False)
 active=db.Column(db.Boolean,nullable=False,default=True)

class AuditEvent(db.Model):
 id=db.Column(db.Integer,primary_key=True)
 actor=db.Column(db.String(80),nullable=False)
 action=db.Column(db.String(100),nullable=False)
 object_type=db.Column(db.String(60),nullable=False)
 object_id=db.Column(db.String(80),default="",nullable=False)
 created_at=db.Column(db.DateTime,nullable=False,default=datetime.utcnow)

def digit_text(s):
 return (s or "").translate(str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹","01234567890123456789"))
def only_digits(s):
 return re.sub(r"\D","",digit_text(s))
def norm(s):
 s=digit_text(s).strip().lower()
 s=re.sub(r"[\u064B-\u065F\u0670ـ]","",s)
 for a,b in [("أ","ا"),("إ","ا"),("آ","ا"),("ى","ي")]: s=s.replace(a,b)
 return re.sub(r"[^\w]","",s,flags=re.UNICODE)
def csrf():
 if "csrf" not in session: session["csrf"]=secrets.token_urlsafe(32)
 return session["csrf"]
def verify_csrf():
 if not hmac.compare_digest(str(session.get("csrf","")),str(request.form.get("csrf",""))): abort(400)
def audit(action,kind,obj=""):
 db.session.add(AuditEvent(actor=session.get("admin_username","public"),action=action,object_type=kind,object_id=str(obj)))
def current_admin():
 uid=session.get("admin_user_id")
 return db.session.get(AdminUser,uid) if uid else None
def admin_required(fn):
 @wraps(fn)
 def wrapped(*args,**kwargs):
  user=current_admin()
  if not user or not user.active:
   session.clear()
   return redirect(url_for("admin_login"))
  return fn(*args,**kwargs)
 return wrapped
def roles_required(*roles):
 def decorate(fn):
  @wraps(fn)
  @admin_required
  def wrapped(*args,**kwargs):
   user=current_admin()
   if not user or user.role not in roles: abort(403)
   return fn(*args,**kwargs)
  return wrapped
 return decorate
def home_for(user):
 return "hr_dashboard" if user.role=="hr_manager" else "admin_dashboard"
def setting(key):
 item=db.session.get(Setting,key)
 return item.value if item else ""
def set_setting(key,value):
 item=db.session.get(Setting,key)
 if item is None: db.session.add(Setting(key=key,value=value))
 else: item.value=value
def validate_image(file):
 ext=secure_filename(file.filename or "").rsplit(".",1)[-1].lower()
 if ext not in {"jpg","jpeg","png","webp"}: raise ValueError("الصيغ المسموحة: JPG أو PNG أو WEBP")
 file.stream.seek(0,2); size=file.stream.tell(); file.stream.seek(0)
 if size>8*1024*1024: raise ValueError("حجم الصورة يجب ألا يتجاوز 8 ميغابايت")
 image=Image.open(file.stream); image.verify(); file.stream.seek(0)
 return ext
def save_private(app,file,prefix):
 ext=validate_image(file)
 filename=secrets.token_hex(24)+"."+ext
 endpoint=os.environ.get("S3_ENDPOINT_URL")
 bucket=os.environ.get("S3_BUCKET")
 if endpoint and bucket:
  import boto3
  from botocore.config import Config
  client=boto3.client("s3",endpoint_url=endpoint,region_name=os.environ.get("S3_REGION","auto"),aws_access_key_id=os.environ["S3_ACCESS_KEY_ID"],aws_secret_access_key=os.environ["S3_SECRET_ACCESS_KEY"],config=Config(s3={"addressing_style":os.environ.get("S3_ADDRESSING_STYLE","path")}))
  key=f"{prefix}/{filename}"
  client.upload_fileobj(file.stream,bucket,key,ExtraArgs={"ContentType":file.mimetype or "application/octet-stream"})
  return "s3:"+key
 dest=Path(app.config["PRIVATE_STORAGE"])/prefix
 dest.mkdir(parents=True,exist_ok=True)
 file.save(dest/filename)
 return "local:"+prefix+"/"+filename
def send_private(app,key,as_attachment=False):
 if key.startswith("static:"):
  return send_from_directory(app.static_folder,key[7:],as_attachment=as_attachment)
 if key.startswith("s3:"):
  import boto3
  from botocore.config import Config
  client=boto3.client("s3",endpoint_url=os.environ["S3_ENDPOINT_URL"],region_name=os.environ.get("S3_REGION","auto"),aws_access_key_id=os.environ["S3_ACCESS_KEY_ID"],aws_secret_access_key=os.environ["S3_SECRET_ACCESS_KEY"],config=Config(s3={"addressing_style":os.environ.get("S3_ADDRESSING_STYLE","path")}))
  obj=client.get_object(Bucket=os.environ["S3_BUCKET"],Key=key[3:])
  return send_file(io.BytesIO(obj["Body"].read()),mimetype=obj.get("ContentType","application/octet-stream"),as_attachment=as_attachment)
 if key.startswith("local:"):
  relative=key[6:]
 else:
  relative=key
 path=Path(relative)
 if path.is_absolute() or ".." in path.parts: abort(404)
 return send_from_directory(app.config["PRIVATE_STORAGE"],str(path),as_attachment=as_attachment)

def import_roster(file):
 from openpyxl import load_workbook
 filename=(file.filename or "").lower()
 if filename.endswith(".csv"):
  rows=list(csv.reader(io.StringIO(file.stream.read().decode("utf-8-sig"))))
 elif filename.endswith(".xlsx"):
  wb=load_workbook(file.stream,read_only=True,data_only=True)
  ws=wb.active
  rows=list(ws.iter_rows(values_only=True))
  wb.close()
 else:
  raise ValueError("ارفع ملف Excel بصيغة XLSX أو CSV.")
 if len(rows)<2: raise ValueError("الملف لا يحتوي على بيانات.")
 aliases={
  "full_name":{"full_name","name","الاسم","الاسم الكامل","اسم الموظف","الاسم الثلاثي","الاسم الرباعي"},
  "national_number":{"national_number","national id","national_id","الرقم الوطني","رقم البطاقة الوطنية","الرقم الموحد"},
  "employee_number":{"employee_number","employee id","الرقم الوظيفي","رقم الموظف","رقم الهوية الوظيفية"},
  "sector":{"sector","القطاع"},
  "department":{"department","الشعبة","المركز الصحي","الشعبة / المركز الصحي"},
  "unit":{"unit","الوحدة"},
  "job_title":{"job_title","job title","العنوان الوظيفي","الدرجة الوظيفية"}
 }
 headers=[str(x or "").strip().lower() for x in rows[0]]
 mapped={}
 for field,opts in aliases.items():
  for idx,h in enumerate(headers):
   if h in opts: mapped[field]=idx; break
 missing=set(aliases)-set(mapped)
 if missing: raise ValueError("الأعمدة المفقودة: "+", ".join(sorted(missing)))
 added=0; skipped=0
 for line in rows[1:]:
  if not line or not any(str(v or "").strip() for v in line): continue
  def val(k):
   i=mapped[k]
   return str(line[i] if i<len(line) and line[i] is not None else "").strip()
  name=val("full_name"); national=only_digits(val("national_number")); empno=val("employee_number")
  if not name or len(national)<8 or not empno:
   skipped+=1; continue
  duplicate=Employee.query.filter((Employee.national_number==national)|(Employee.employee_number==empno)).first()
  if duplicate: skipped+=1; continue
  db.session.add(Employee(full_name=name,national_number=national,employee_number=empno,
   sector=val("sector") or "قطاع الهاشمية",department=val("department") or "غير محدد",
   unit=val("unit") or "غير محدد",job_title=val("job_title")))
  added+=1
 return added,skipped

def create_app():
 app=Flask(__name__,instance_relative_config=True)
 Path(app.instance_path).mkdir(parents=True,exist_ok=True)
 storage=Path(os.environ.get("BHI_PRIVATE_STORAGE",Path(app.instance_path)/"private"))
 storage.mkdir(parents=True,exist_ok=True)
 uri=os.environ.get("DATABASE_URL","sqlite:///"+str(Path(app.instance_path)/"bhi.sqlite3"))
 if uri.startswith("postgres://"): uri=uri.replace("postgres://","postgresql+psycopg://",1)
 elif uri.startswith("postgresql://"): uri=uri.replace("postgresql://","postgresql+psycopg://",1)
 app.config.update(SECRET_KEY=os.environ.get("BHI_SECRET_KEY",""),SQLALCHEMY_DATABASE_URI=uri,SQLALCHEMY_TRACK_MODIFICATIONS=False,
  MAX_CONTENT_LENGTH=10*1024*1024,SESSION_COOKIE_HTTPONLY=True,SESSION_COOKIE_SAMESITE="Lax",
  SESSION_COOKIE_SECURE=os.environ.get("BHI_HTTPS","0")=="1",PERMANENT_SESSION_LIFETIME=timedelta(minutes=30),
  PRIVATE_STORAGE=str(storage),ADMIN_USER=os.environ.get("BHI_ADMIN_USERNAME","admin"),
  ADMIN_HASH=os.environ.get("BHI_ADMIN_PASSWORD_HASH",""))
 if len(app.config["SECRET_KEY"])<32: raise RuntimeError("BHI_SECRET_KEY must be a random secret of at least 32 characters.")
 if not app.config["ADMIN_HASH"]: raise RuntimeError("BHI_ADMIN_PASSWORD_HASH must be configured.")
 if os.environ.get("BHI_ENV")=="production":
  if not uri.startswith("postgresql+psycopg://"): raise RuntimeError("Production requires PostgreSQL.")
  if not (os.environ.get("S3_ENDPOINT_URL") and os.environ.get("S3_BUCKET")): raise RuntimeError("Production requires private S3-compatible object storage.")
  if not os.environ.get("RATELIMIT_STORAGE_URI","").startswith(("redis://","rediss://")): raise RuntimeError("Production requires Redis-backed rate limiting.")
  if os.environ.get("BHI_HTTPS")!="1": raise RuntimeError("Production requires HTTPS.")
 db.init_app(app); limiter.init_app(app)
 if os.environ.get("BHI_TRUST_PROXY")=="1":
  app.wsgi_app=ProxyFix(app.wsgi_app,x_for=1,x_proto=1,x_host=1)
 @app.before_request
 def issue_csrf(): csrf()
 @app.after_request
 def security_headers(r):
  r.headers.update({"X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"strict-origin-when-cross-origin",
   "Permissions-Policy":"camera=(self), microphone=(), geolocation=()","Cache-Control":"no-store",
   "Content-Security-Policy":"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'"}); return r
 @app.context_processor
 def inject_globals(): return {"csrf_token":csrf(),"official_logo":setting("official_logo") or "static:babylon-health-logo.jpg","approved_design":setting("approved_design")}
 with app.app_context():
  db.create_all()
  if AdminUser.query.count()==0:
   db.session.add(AdminUser(username=app.config["ADMIN_USER"],password_hash=app.config["ADMIN_HASH"],role="system_admin",active=True))
   db.session.commit()

 @app.get("/healthz")
 def healthz():
  try:
   db.session.execute(text("SELECT 1"))
   return {"status":"ok"},200
  except Exception:
   app.logger.exception("Health check failed")
   return {"status":"unavailable"},503

 @app.get("/")
 def home(): return render_template("home.html")
 @app.route("/employee",methods=["GET","POST"])
 @limiter.limit("5 per hour",methods=["POST"])
 def employee_portal():
  if request.method=="POST":
   verify_csrf()
   if request.form.get("website"): abort(400)
   card=request.files.get("national_card"); name=request.form.get("card_name","").strip(); number=only_digits(request.form.get("national_number",""))
   if not card or not card.filename or not name or len(number)<8:
    flash("التقط صورة البطاقة بالكاميرا وأدخل الاسم والرقم الوطني.","error"); return redirect(url_for("employee_portal"))
   try:
    validate_image(card)
    image=Image.open(card.stream).convert("RGB")
    text=pytesseract.image_to_string(image,lang=os.environ.get("TESSERACT_LANG","ara+eng"))
   except Exception:
    flash("تعذرت قراءة البطاقة. تحقق من وضوح الصورة وتثبيت Tesseract واللغة العربية على الخادم.","error")
    return redirect(url_for("employee_portal"))
   ocr_digits=only_digits(text)
   name_parts=[norm(p) for p in name.split() if len(norm(p))>1]
   if number not in ocr_digits or not name_parts or not all(part in norm(text) for part in name_parts):
    flash("تعذر تأكيد الاسم والرقم من الصورة. أعد التصوير بإضاءة جيدة.","error"); return redirect(url_for("employee_portal"))
   emp=Employee.query.filter_by(national_number=number,active=True).first()
   if not emp or norm(emp.full_name)!=norm(name):
    audit("identity_match_failed","employee",hashlib.sha256(number.encode()).hexdigest()[:16]); db.session.commit()
    flash("لم يتم العثور على اسمك أو رقمك الوطني في سجل الموظفين.","error"); return redirect(url_for("employee_portal"))
   session.clear(); session["csrf"]=secrets.token_urlsafe(32); session["verified_employee_id"]=emp.id; session.permanent=True
   audit("identity_match_passed","employee",emp.id); db.session.commit()
   return redirect(url_for("badge_request"))
  return render_template("employee.html")

 @app.route("/request",methods=["GET","POST"])
 def badge_request():
  emp=db.session.get(Employee,session.get("verified_employee_id")) if session.get("verified_employee_id") else None
  if not emp or not emp.active: session.pop("verified_employee_id",None); return redirect(url_for("employee_portal"))
  if request.method=="POST":
   verify_csrf()
   photo=request.files.get("photo")
   if not photo or not photo.filename: photo=request.files.get("photo_gallery")
   if not photo or not photo.filename: flash("التقط صورتك أو اخترها من الاستوديو.","error"); return redirect(url_for("badge_request"))
   try: photo_key=save_private(app,photo,"employee-portraits")
   except Exception as e: flash(str(e),"error"); return redirect(url_for("badge_request"))
   token=secrets.token_urlsafe(32)
   item=BadgeRequest(employee_id=emp.id,photo_path=photo_key,public_token_hash=hashlib.sha256(token.encode()).hexdigest())
   db.session.add(item); db.session.flush(); audit("badge_request_submitted","badge_request",item.id); db.session.commit()
   session.pop("verified_employee_id",None); session["badge_tracking_token"]=token
   flash("تم استلام الطلب وإرساله إلى الإدارة للاعتماد.","success"); return redirect(url_for("request_status"))
  return render_template("request.html",employee=emp)

 @app.get("/status")
 def request_status():
  token=session.get("badge_tracking_token")
  if not token: return redirect(url_for("employee_portal"))
  item=BadgeRequest.query.filter_by(public_token_hash=hashlib.sha256(token.encode()).hexdigest()).first()
  if not item: session.pop("badge_tracking_token",None); return redirect(url_for("employee_portal"))
  return render_template("status.html",item=item)

 @app.get("/badge/photo")
 def badge_photo():
  token=session.get("badge_tracking_token")
  if not token: abort(404)
  item=BadgeRequest.query.filter_by(public_token_hash=hashlib.sha256(token.encode()).hexdigest(),status="approved").first()
  if not item: abort(404)
  return send_private(app,item.photo_path)
 @app.get("/badge/logo")
 def badge_logo():
  token=session.get("badge_tracking_token")
  logo=setting("official_logo")
  item=BadgeRequest.query.filter_by(public_token_hash=hashlib.sha256(token.encode()).hexdigest(),status="approved").first() if token else None
  if not item or not logo: abort(404)
  return send_private(app,logo)
 @app.get("/badge")
 def approved_badge():
  token=session.get("badge_tracking_token")
  item=BadgeRequest.query.filter_by(public_token_hash=hashlib.sha256(token.encode()).hexdigest(),status="approved").first() if token else None
  if not item: abort(404)
  return render_template("badge.html",item=item)

 @app.route("/admin/login",methods=["GET","POST"])
 @limiter.limit("10 per minute",methods=["POST"])
 def admin_login():
  if request.method=="POST":
   verify_csrf()
   user=AdminUser.query.filter_by(username=request.form.get("username",""),active=True).first()
   if user and check_password_hash(user.password_hash,request.form.get("password","")):
    session.clear(); session["csrf"]=secrets.token_urlsafe(32); session["admin_user_id"]=user.id
    session["admin_username"]=user.username; session.permanent=True
    audit("admin_login",user.role,user.id); db.session.commit()
    return redirect(url_for(home_for(user)))
   flash("اسم المستخدم أو كلمة المرور غير صحيحة.","error")
  return render_template("admin_login.html")

 @app.post("/admin/logout")
 @admin_required
 def admin_logout():
  verify_csrf(); session.clear(); return redirect(url_for("home"))

 @app.get("/hr")
 @roles_required("hr_manager")
 def hr_dashboard():
  return render_template("hr.html")

 @app.get("/hr/roster-template.xlsx")
 @roles_required("hr_manager","system_admin")
 def roster_template():
  from openpyxl import Workbook
  wb=Workbook(); ws=wb.active; ws.title="Employee Roster"
  ws.append(["full_name","national_number","employee_number","sector","department","unit","job_title"])
  ws.append(["اسم الموظف التجريبي","000000000000","TEST-001","قطاع الهاشمية","مركز تجريبي","المختبر","موظف"])
  output=io.BytesIO(); wb.save(output); output.seek(0)
  return send_file(output,as_attachment=True,download_name="babylon-employee-roster-template.xlsx",mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")

 @app.get("/admin")
 @roles_required("system_admin")
 def admin_dashboard():
  reqs=BadgeRequest.query.order_by(BadgeRequest.created_at.desc()).limit(200).all()
  employees=Employee.query.order_by(Employee.full_name).limit(500).all()
  managers=AdminUser.query.filter_by(role="hr_manager").order_by(AdminUser.username).all()
  items=OrgItem.query.order_by(OrgItem.kind,OrgItem.name).all()
  return render_template("admin.html",requests_list=reqs,employees=employees,hr_managers=managers,
   org_items=items,pending_logo=setting("pending_logo"),pending_design=setting("pending_design"))

 @app.post("/admin/hr-managers/create")
 @roles_required("system_admin")
 def create_hr_manager():
  verify_csrf(); username=request.form.get("username","").strip()
  password=request.form.get("password","")
  if len(username)<4 or len(password)<14:
   flash("اسم المستخدم 4 أحرف على الأقل وكلمة المرور 14 حرفاً على الأقل.","error")
  elif AdminUser.query.filter_by(username=username).first():
   flash("اسم المستخدم مسجل مسبقاً.","error")
  else:
   user=AdminUser(username=username,password_hash=generate_password_hash(password),role="hr_manager",active=True)
   db.session.add(user); db.session.flush(); audit("hr_manager_created","admin_user",user.id); db.session.commit()
   flash("تم إنشاء حساب مدير الموارد البشرية بصلاحية إضافة الموظفين والاستيراد فقط.","success")
  return redirect(url_for("admin_dashboard"))

 @app.post("/admin/hr-managers/<int:user_id>/toggle")
 @roles_required("system_admin")
 def toggle_hr_manager(user_id):
  verify_csrf(); user=db.get_or_404(AdminUser,user_id)
  if user.role!="hr_manager": abort(400)
  user.active=not user.active; audit("hr_manager_access_toggled","admin_user",user.id); db.session.commit()
  flash("تم تحديث حالة حساب مدير الموارد البشرية.","success"); return redirect(url_for("admin_dashboard"))

 @app.post("/admin/structure/add")
 @roles_required("system_admin")
 def structure_add():
  verify_csrf(); kind=request.form.get("kind"); name=request.form.get("name","").strip(); parent=request.form.get("parent_name","").strip()
  if kind not in {"sector","department","unit"} or not name:
   flash("حدد نوع العنصر واكتب اسمه.","error"); return redirect(url_for("admin_dashboard"))
  if OrgItem.query.filter_by(kind=kind,name=name,parent_name=parent).first():
   flash("العنصر مسجل مسبقاً.","error")
  else:
   db.session.add(OrgItem(kind=kind,name=name,parent_name=parent)); audit("organization_item_added",kind,name); db.session.commit()
   flash("تمت إضافة عنصر الهيكل التنظيمي.","success")
  return redirect(url_for("admin_dashboard"))

 @app.post("/admin/employees/add")
 @roles_required("system_admin","hr_manager")
 def add_employee():
  verify_csrf()
  national=only_digits(request.form.get("national_number",""))
  number=request.form.get("employee_number","").strip()
  name=request.form.get("full_name","").strip()
  if not name or len(national)<8 or not number:
   flash("الاسم والرقم الوطني والرقم الوظيفي إلزامية.","error")
   return redirect(url_for(home_for(current_admin())))
  item=Employee(full_name=name,national_number=national,employee_number=number,
   sector=request.form.get("sector","قطاع الهاشمية").strip(),
   department=request.form.get("department","").strip(),unit=request.form.get("unit","").strip(),
   job_title=request.form.get("job_title","").strip())
  db.session.add(item)
  try:
   db.session.flush(); audit("employee_created","employee",item.id); db.session.commit()
   flash("تمت إضافة الموظف إلى السجل.","success")
  except Exception:
   db.session.rollback(); flash("تعذرت الإضافة: الرقم الوطني أو الوظيفي موجود مسبقاً.","error")
  return redirect(url_for(home_for(current_admin())))

 @app.post("/admin/employees/import")
 @roles_required("system_admin","hr_manager")
 def import_employees():
  verify_csrf(); upload=request.files.get("roster")
  if not upload or not upload.filename:
   flash("اختر ملف Excel أو CSV.","error"); return redirect(url_for(home_for(current_admin())))
  try:
   added,skipped=import_roster(upload)
   audit("employee_roster_imported","employee",added); db.session.commit()
   flash(f"اكتمل الاستيراد: {added} موظف جديد، {skipped} سجل متجاوز أو مكرر.","success")
  except Exception as e:
   db.session.rollback(); flash("فشل استيراد السجل: "+str(e),"error")
  return redirect(url_for(home_for(current_admin())))

 @app.post("/admin/branding/upload")
 @roles_required("system_admin")
 def branding_upload():
  verify_csrf(); kind=request.form.get("kind"); file=request.files.get("asset")
  if kind not in {"logo","design"} or not file or not file.filename:
   flash("حدد نوع الملف وارفع صورة صالحة.","error"); return redirect(url_for("admin_dashboard"))
  try:
   key=save_private(app,file,"branding")
   set_setting("pending_"+kind,key); audit("branding_uploaded_pending_approval",kind,key); db.session.commit()
   flash("تم رفع الملف للمعاينة وهو غير معتمد بعد.","success")
  except Exception as e: flash(str(e),"error")
  return redirect(url_for("admin_dashboard"))

 @app.post("/admin/branding/approve")
 @roles_required("system_admin")
 def branding_approve():
  verify_csrf(); kind=request.form.get("kind")
  if kind not in {"logo","design"}: abort(400)
  pending=setting("pending_"+kind)
  if not pending:
   flash("لا يوجد ملف بانتظار الاعتماد.","error")
  else:
   set_setting("official_logo" if kind=="logo" else "approved_design",pending)
   set_setting("pending_"+kind,"")
   audit("branding_approved",kind,pending); db.session.commit(); flash("تم اعتماد الملف.","success")
  return redirect(url_for("admin_dashboard"))

 @app.post("/admin/requests/<int:rid>/review")
 @roles_required("system_admin")
 def review(rid):
  verify_csrf(); item=db.get_or_404(BadgeRequest,rid); decision=request.form.get("decision")
  if decision not in {"approved","rejected"}: abort(400)
  item.status=decision; item.admin_note=request.form.get("admin_note","")[:500]; item.reviewed_at=datetime.utcnow()
  audit("badge_request_"+decision,"badge_request",rid); db.session.commit()
  flash("تم تحديث حالة الطلب.","success"); return redirect(url_for("admin_dashboard"))

 @app.get("/admin/private/<path:filename>")
 @roles_required("system_admin")
 def private_file(filename):
  return send_private(app,filename)

 return app
