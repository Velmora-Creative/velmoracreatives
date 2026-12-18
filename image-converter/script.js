(function(){
 'use strict';
 var ALLOWED = ['image/png','image/jpeg','image/webp','image/bmp'];
 var EXT = {'image/webp':'webp','image/jpeg':'jpg','image/png':'png'};
 var $ = function(id){return document.getElementById(id)};
 var dropzone=$('dropzone'), fileInput=$('fileInput'), errorEl=$('error'), workspace=$('workspace');
 var formatSel=$('format'), quality=$('quality'), qualityVal=$('qualityVal'), sliderWrap=$('sliderWrap'), qualityHint=$('qualityHint');
 var previewImg=$('previewImg'), spinner=$('spinner'), origSize=$('origSize'), newSize=$('newSize'), dims=$('dims'), badge=$('badge');
 var downloadBtn=$('downloadBtn'), resetBtn=$('resetBtn'), fileNameEl=$('fileName');

 var state={file:null,img:null,imgUrl:null,outUrl:null,outBlob:null,baseName:'image',token:0,timer:null};

 function fmt(bytes){
  if(bytes<1024) return bytes+' B';
  if(bytes<1048576) return (bytes/1024).toFixed(1)+' KB';
  return (bytes/1048576).toFixed(2)+' MB';
 }
 function showError(msg){errorEl.textContent=msg;errorEl.classList.add('show')}
 function clearError(){errorEl.textContent='';errorEl.classList.remove('show')}
 function revoke(key){
  if(state[key]){URL.revokeObjectURL(state[key]);state[key]=null}
 }
 function isAllowed(file){
  if(ALLOWED.indexOf(file.type)!==-1) return true;
  return /\.(png|jpe?g|webp|bmp)$/i.test(file.name);
 }

 /* Dropzone interactions */
 dropzone.addEventListener('click',function(){fileInput.click()});
 dropzone.addEventListener('keydown',function(e){
  if(e.key==='Enter'||e.key===' '){e.preventDefault();fileInput.click()}
 });
 ['dragenter','dragover'].forEach(function(ev){
  dropzone.addEventListener(ev,function(e){e.preventDefault();dropzone.classList.add('drag')});
 });
 ['dragleave','drop'].forEach(function(ev){
  dropzone.addEventListener(ev,function(e){e.preventDefault();dropzone.classList.remove('drag')});
 });
 dropzone.addEventListener('drop',function(e){
  var f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
  if(f) handleFile(f);
 });
 fileInput.addEventListener('change',function(){
  if(fileInput.files&&fileInput.files[0]) handleFile(fileInput.files[0]);
 });
 window.addEventListener('dragover',function(e){e.preventDefault()});
 window.addEventListener('drop',function(e){e.preventDefault()});

 function handleFile(file){
  clearError();
  if(!isAllowed(file)){
   showError('Unsupported file type. Please upload a PNG, JPG, JPEG, WebP or BMP image.');
   return;
  }
  var url=URL.createObjectURL(file);
  var img=new Image();
  img.onload=function(){
   revoke('imgUrl');
   state.file=file;
   state.img=img;
   state.imgUrl=url;
   state.baseName=file.name.replace(/\.[^.]+$/,'')||'image';
   fileNameEl.textContent='File: '+file.name;
   origSize.textContent=fmt(file.size);
   dims.textContent=img.naturalWidth+' x '+img.naturalHeight;
   dropzone.style.display='none';
   workspace.classList.add('show');
   convert();
  };
  img.onerror=function(){
   URL.revokeObjectURL(url);
   showError('This image could not be read. The file may be corrupted or unsupported by your browser.');
  };
  img.src=url;
 }

 function updateSlider(){
  var isPng=formatSel.value==='image/png';
  quality.disabled=isPng;
  sliderWrap.classList.toggle('disabled',isPng);
  qualityHint.textContent=isPng?'PNG is lossless, so quality does not apply.':'Lower quality means a smaller file.';
  qualityVal.textContent=quality.value+'%';
 }

 function schedule(){
  clearTimeout(state.timer);
  state.timer=setTimeout(convert,120);
 }

 function convert(){
  if(!state.img) return;
  var myToken=++state.token;
  spinner.classList.add('show');
  downloadBtn.disabled=true;
  var img=state.img, type=formatSel.value;
  var w=img.naturalWidth, h=img.naturalHeight;
  var canvas=document.createElement('canvas');
  canvas.width=w; canvas.height=h;
  var ctx=canvas.getContext('2d');
  if(type==='image/jpeg'){
   ctx.fillStyle='#ffffff';
   ctx.fillRect(0,0,w,h);
  }
  ctx.drawImage(img,0,0,w,h);
  var q=type==='image/png'?undefined:parseInt(quality.value,10)/100;
  canvas.toBlob(function(blob){
   if(myToken!==state.token) return;
   spinner.classList.remove('show');
   if(!blob){
    showError('Your browser could not export this format. Please try a different output format.');
    return;
   }
   if(type==='image/webp'&&blob.type!=='image/webp'){
    showError('Your browser does not support exporting WebP. Please choose JPG or PNG.');
   } else {
    clearError();
   }
   revoke('outUrl');
   state.outBlob=blob;
   state.outUrl=URL.createObjectURL(blob);
   previewImg.src=state.outUrl;
   newSize.textContent=fmt(blob.size);
   dims.textContent=w+' x '+h;
   updateBadge(state.file.size,blob.size);
   downloadBtn.disabled=false;
  },type,q);
 }

 function updateBadge(orig,now){
  var pct=((orig-now)/orig)*100;
  var text,cls;
  if(pct>=0){
   text=pct.toFixed(1)+'% saved';
   cls=pct>=30?'good':'mid';
  } else {
   text=Math.abs(pct).toFixed(1)+'% larger';
   cls='bad';
  }
  badge.textContent=text;
  badge.className='badge '+cls;
 }

 formatSel.addEventListener('change',function(){updateSlider();convert()});
 quality.addEventListener('input',function(){qualityVal.textContent=quality.value+'%';schedule()});

 downloadBtn.addEventListener('click',function(){
  if(!state.outUrl) return;
  var ext=EXT[formatSel.value]||'img';
  var a=document.createElement('a');
  a.href=state.outUrl;
  a.download=state.baseName+'-optimized.'+ext;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
 });

 resetBtn.addEventListener('click',function(){
  state.token++;
  clearTimeout(state.timer);
  revoke('outUrl');
  revoke('imgUrl');
  state.file=null;state.img=null;state.outBlob=null;
  previewImg.removeAttribute('src');
  fileInput.value='';
  clearError();
  spinner.classList.remove('show');
  origSize.textContent='–';newSize.textContent='–';dims.textContent='–';
  badge.textContent='–';badge.className='badge mid';
  workspace.classList.remove('show');
  dropzone.style.display='';
 });

 window.addEventListener('beforeunload',function(){revoke('outUrl');revoke('imgUrl')});
 updateSlider();
})();