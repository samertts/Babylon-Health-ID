(() => {
  const video=document.getElementById('camera-video'); if(!video)return;
  const start=document.getElementById('start-camera'),capture=document.getElementById('capture-camera'),stop=document.getElementById('stop-camera');
  const canvas=document.getElementById('camera-canvas'),preview=document.getElementById('camera-preview'),status=document.getElementById('camera-status');
  const fileInput=document.getElementById('national-card-file')||document.getElementById('camera-file');
  const submit=document.getElementById('verify-submit')||document.getElementById('request-submit'); let stream=null;
  const say=m=>{if(status)status.textContent=m};
  const stopCamera=()=>{if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;capture.disabled=true;stop.disabled=true};
  start.addEventListener('click',async()=>{try{if(!navigator.mediaDevices?.getUserMedia)throw Error('التصوير المباشر يحتاج متصفحاً حديثاً واتصال HTTPS.');stopCamera();stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:start.dataset.facing||'environment',width:{ideal:1920},height:{ideal:1080}},audio:false});video.srcObject=stream;await video.play();capture.disabled=false;stop.disabled=false;say('الكاميرا تعمل. ضع البطاقة أو الوجه داخل الإطار.')}catch(e){say(e.message||'تعذر تشغيل الكاميرا. تحقق من الصلاحيات.')}});
  stop.addEventListener('click',()=>{stopCamera();say('تم إيقاف الكاميرا.')});
  capture.addEventListener('click',()=>{if(!stream||!video.videoWidth){say('انتظر ظهور معاينة الكاميرا.');return}const scale=Math.min(1,2400/video.videoWidth);canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);canvas.getContext('2d',{alpha:false}).drawImage(video,0,0,canvas.width,canvas.height);canvas.toBlob(blob=>{if(!blob){say('تعذر تجهيز الصورة.');return}const f=new File([blob],fileInput.id==='national-card-file'?'national-card.jpg':'employee-photo.jpg',{type:'image/jpeg'});const dt=new DataTransfer();dt.items.add(f);fileInput.files=dt.files;preview.src=URL.createObjectURL(blob);preview.hidden=false;if(submit)submit.disabled=false;say('تم التقاط الصورة وتجهيزها للإرسال.');stopCamera()},'image/jpeg',.9)});
  const gallery=document.getElementById('gallery-file');if(gallery)gallery.addEventListener('change',()=>{if(gallery.files.length){fileInput.value='';preview.src=URL.createObjectURL(gallery.files[0]);preview.hidden=false;say('تم اختيار الصورة من الاستوديو.')}});
  if(fileInput?.id==='camera-file'&&gallery)fileInput.addEventListener('change',()=>{if(fileInput.files.length)gallery.value=''});
  if(fileInput?.id==='national-card-file'&&submit)submit.disabled=true;
  window.addEventListener('pagehide',stopCamera);
})();