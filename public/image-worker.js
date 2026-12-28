"use strict";
self.onmessage=async event=>{
 const {file,maxSide=1500,quality=0.84}=event.data||{};
 let bitmap;
 try{
  if(!file||typeof createImageBitmap!=="function"||typeof OffscreenCanvas==="undefined")throw new Error("unsupported");
  bitmap=await createImageBitmap(file);
  const scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height));
  const canvas=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)));
  const context=canvas.getContext("2d",{alpha:false});
  if(!context)throw new Error("canvas_unavailable");
  context.fillStyle="#fff";
  context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  const blob=await canvas.convertToBlob({type:"image/jpeg",quality});
  self.postMessage({ok:true,blob});
 }catch(error){
  self.postMessage({ok:false,error:String(error&&error.message||error)});
 }finally{
  if(bitmap)bitmap.close();
 }
};