/* FRAMEFLOW — static PWA. No API keys, accounts, tracking or external JS. */
'use strict';
const DB_NAME='frameflow-db', DB_VERSION=1, MAX_IMAGE=12*1024*1024, MAX_VIDEO=150*1024*1024;
const $=id=>document.getElementById(id);
let current=null, imageUrl=null, videoUrl=null, saveTimer=null, toastTimer=null, installEvent=null;
let projects=[];
const now=()=>Date.now();
const makeProject=()=>({id:crypto.randomUUID(),title:'新视频项目',idea:'',prompt:'',image:null,imageName:'',video:null,status:'draft',createdAt:now(),updatedAt:now(),shareAt:null});
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains('projects'))d.createObjectStore('projects',{keyPath:'id'});if(!d.objectStoreNames.contains('inbox'))d.createObjectStore('inbox',{keyPath:'id'});};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function idbAction(table,mode,action){const db=await openDB();return new Promise((resolve,reject)=>{const tx=db.transaction(table,mode);const req=action(tx.objectStore(table));tx.oncomplete=()=>{const result=req?.result;db.close();resolve(result);};tx.onerror=()=>{db.close();reject(tx.error);};tx.onabort=()=>{db.close();reject(tx.error||new Error('数据库事务取消'));};});}
const getAll=table=>idbAction(table,'readonly',store=>store.getAll());
const put=(table,value)=>idbAction(table,'readwrite',store=>store.put(value));
const remove=(table,id)=>idbAction(table,'readwrite',store=>store.delete(id));
function toast(message){const el=$('toast');el.textContent=message;el.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),3700);}
function revoke(){if(imageUrl)URL.revokeObjectURL(imageUrl);if(videoUrl)URL.revokeObjectURL(videoUrl);imageUrl=null;videoUrl=null;}
function invalidate(){if(current.status!=='draft'){current.status='draft';$('confirm').checked=false;}current.updatedAt=now();updateGate();scheduleSave();}
function scheduleSave(){clearTimeout(saveTimer);saveTimer=setTimeout(async()=>{if(current){try{await put('projects',current);projects=await getAll('projects');$('project-count').textContent=projects.length;}catch(e){toast('无法保存：设备空间不足或浏览器存储不可用');}}},330);}
async function persist(){clearTimeout(saveTimer);if(!current)return;current.updatedAt=now();await put('projects',current);projects=await getAll('projects');$('project-count').textContent=projects.length;}
function updateGate(){if(!current)return;const ready=Boolean(current.image && current.prompt.trim() && $('confirm').checked);const approved=['approved','share_opened','webhook_accepted','submitted','done'].includes(current.status);$('approve').disabled=!ready;$('share').disabled=!approved;$('copy-image-grok').disabled=!approved;$('webhook-submit').disabled=!approved;const bar=$('approve-status');bar.classList.toggle('approved',approved);bar.textContent='审核状态：'+(approved?'当前版本已审核':'待确认（需要图片、提示词和勾选同意）');$('project-state').textContent='当前项目状态：'+({draft:'草稿',approved:'已审核',share_opened:'已打开系统分享（未确认Grok提交）',webhook_accepted:'Webhook已接收（视频结果未确认）',submitted:'人工确认已在Grok提交',done:'成片已归档'}[current.status]||current.status);}
function render(){if(!current)return;revoke();$('title').value=current.title;$('idea').value=current.idea;$('prompt').value=current.prompt;$('confirm').checked=current.status!=='draft';const hasImage=!!current.image;$('image-empty').classList.toggle('hidden',hasImage);$('image-present').classList.toggle('hidden',!hasImage);if(hasImage){imageUrl=URL.createObjectURL(current.image);$('preview').src=imageUrl;$('photo-info').textContent=(current.imageName||'图片')+' · '+(current.image.size/1024/1024).toFixed(1)+'MB';}const hasVideo=!!current.video;$('video-preview').classList.toggle('hidden',!hasVideo);if(hasVideo){videoUrl=URL.createObjectURL(current.video);$('video-preview').src=videoUrl;}else $('video-preview').removeAttribute('src');$('video-input').value='';$('send-result').textContent='';updateGate();}
async function selectProject(id){clearTimeout(saveTimer);if(current)await persist();current=await idbAction('projects','readonly',store=>store.get(id));if(!current){toast('项目不存在');return;}render();switchTab('editor');}
async function newProject(){if(current)await persist();current=makeProject();await persist();render();switchTab('editor');toast('已创建项目');}
function switchTab(name){document.querySelectorAll('.tab').forEach(el=>el.classList.toggle('active',el.dataset.tab===name));document.querySelectorAll('.panel-view').forEach(el=>el.classList.add('hidden'));$(name+'-view').classList.remove('hidden');if(name==='library')renderLibrary();}
const humanTime=timestamp=>new Date(timestamp).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
function safeText(text){return String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function renderLibrary(){const list=$('projects-list');list.textContent='';const sorted=[...projects].sort((a,b)=>b.updatedAt-a.updatedAt);if(!sorted.length){list.innerHTML='<p class="hint">暂无项目。点击「新项目」创建。</p>';return;}for(const p of sorted){const div=document.createElement('div');div.className='project-item';const photo=document.createElement('div');if(p.image){const img=document.createElement('img');img.className='project-thumb';const url=URL.createObjectURL(p.image);img.src=url;img.onload=()=>URL.revokeObjectURL(url);photo.append(img);}else{photo.className='project-thumb';photo.style.display='grid';photo.style.placeItems='center';photo.textContent='▧';}const info=document.createElement('div');info.className='project-meta';info.innerHTML=`<strong>${safeText(p.title)}</strong><small>${humanTime(p.updatedAt)}</small><em>${safeText(({draft:'草稿',approved:'已审核',share_opened:'分享面板已开启',webhook_accepted:'Webhook已接收',submitted:'已提交',done:'已归档'}[p.status]||p.status))}</em>`;const actions=document.createElement('div');actions.className='project-buttons';const open=document.createElement('button');open.className='btn tiny primary';open.textContent='打开';open.onclick=()=>selectProject(p.id);const del=document.createElement('button');del.className='btn tiny ghost';del.textContent='删除';del.onclick=async()=>{if(!confirm('永久删除本机项目及附带图片、视频？'))return;await remove('projects',p.id);projects=await getAll('projects');if(current?.id===p.id){current=projects[0]||makeProject();if(!projects.length)await put('projects',current);render();}renderLibrary();$('project-count').textContent=projects.length;};actions.append(open,del);div.append(photo,info,actions);list.append(div);}}
function chatGPTPrompt(){const idea=(current.idea||'请创作一张适合图生视频的高质量电影感画面。').trim();return `请按照下面要求完成一次“图片＋Grok图生视频提示词”的创作任务。\n\n【画面要求】\n${idea}\n\n【图片要求】\n1. 请真正生成一张9:16竖屏高清写实图片，作为Grok图生视频首帧。\n2. 主体完整、五官和肢体自然，服装细节及背景清晰，保持风格和人物一致。\n3. 如果提供图片参考，请确实读取参考图像像素后再分析；未获取真实图像，不得根据URL或名称猜测。\n4. 仅依照提供的参考与描述，不添加未经确认的人物身份。\n\n【Grok 视频提示词要求】\n生成图片后，单独给出一条适合Grok Imagine的英文图生视频prompt，包含：主体连续动作、表情、服装及头发自然运动、镜头运动、场景动态、光照变化、物理真实性、声音氛围；避免人物变形和多余肢体。目标竖屏9:16，约15秒，尽量单镜头稳定呈现。\n将英文提示词放在以下边界标记之间，不要把解释放在边界内部：\n===GROK_VIDEO_PROMPT===\n(英文视频提示词)\n===END_GROK_PROMPT===\n\n如果本轮只能先返回图片，请先生成图片；我随后会要求你补充上述带标记的视频提示词。`}
async function copyText(text){if(!text.trim()){toast('没有可以复制的内容');return false;}try{await navigator.clipboard.writeText(text);toast('已复制到剪贴板');return true;}catch(e){const area=document.createElement('textarea');area.value=text;area.style.position='fixed';area.style.opacity='0';document.body.append(area);area.select();const ok=document.execCommand('copy');area.remove();toast(ok?'已复制到剪贴板':'复制失败，请手动选择文本');return ok;}}
function extractPrompt(value){const a=value.match(/===GROK_VIDEO_PROMPT===\s*([\s\S]*?)\s*===END_GROK_PROMPT===/i);if(a)return a[1].trim();const b=value.match(/```(?:text|english|prompt)?\s*([\s\S]*?)```/i);return b?b[1].trim():value.trim();}
async function importImage(file){if(!file)return;if(!['image/png','image/jpeg','image/webp'].includes(file.type)){toast('请使用PNG、JPG或WEBP图片');return;}if(file.size>MAX_IMAGE){toast('图片不能超过12MB');return;}try{await createImageBitmap(file);}catch(e){toast('图片文件无法正确解码');return;}current.image=file;current.imageName=file.name||'GPT首帧图片';invalidate();await persist();render();toast('已导入真实图片，可以预览审核');}
// Clipboard bridge: only reads data after a direct user gesture; never uploads it.
async function pasteImageFromClipboard(){
 if(!navigator.clipboard?.read){toast('当前浏览器不支持读取图片剪贴板，请尝试长按下方粘贴区域');return;}
 try{
  const items=await navigator.clipboard.read();
  for(const item of items){
   const mime=item.types.find(t=>['image/png','image/jpeg','image/webp'].includes(t));
   if(!mime)continue;
   const blob=await item.getType(mime);
   await importImage(new File([blob],`chatgpt-clipboard.${mime.split('/')[1]==='jpeg'?'jpg':mime.split('/')[1]}`,{type:mime}));
   return;
  }
  toast('剪贴板里没有图片。请在ChatGPT长按图片选「复制」，不要选「复制链接」。');
 }catch(e){
  if(e.name==='NotAllowedError'||e.name==='SecurityError')toast('浏览器拒绝读取剪贴板，请允许权限，或长按下方区域选择「粘贴」');
  else toast('读取剪贴板失败：'+(e.message||e.name));
 }
}
function handlePastedImage(event){
 const transfers=event.clipboardData?.items;
 if(!transfers?.length)return;
 for(const item of transfers){
  if(item.kind==='file'&&item.type.startsWith('image/')){
   event.preventDefault();
   const file=item.getAsFile();
   if(file)importImage(file);
   $('paste-image-zone').textContent='';
   return;
  }
 }
 event.preventDefault();
 $('paste-image-zone').textContent='';
 toast('粘贴内容不是图片，请从ChatGPT复制图片像素，而非网页链接');
}
async function pastePromptFromClipboard(){
 if(!navigator.clipboard?.readText){toast('请长按提示词输入框粘贴文字');return;}
 try{
  const raw=await navigator.clipboard.readText();
  const cleaned=extractPrompt(raw);
  if(!cleaned){toast('剪贴板没有文字提示词');return;}
  current.prompt=cleaned;invalidate();await persist();render();toast('已从剪贴板导入视频提示词');
 }catch(e){toast('无法读取文字剪贴板：请长按提示词输入框粘贴');}
}
async function toPng(blob){
 if(blob.type==='image/png')return blob;
 const bitmap=await createImageBitmap(blob);
 const canvas=document.createElement('canvas');
 canvas.width=bitmap.width;canvas.height=bitmap.height;
 try{
  const context=canvas.getContext('2d');
  if(!context)throw new Error('无法创建图片转换画布');
  context.drawImage(bitmap,0,0);
  return await new Promise((resolve,reject)=>canvas.toBlob(result=>result?resolve(result):reject(new Error('转换PNG失败')),'image/png'));
 }finally{bitmap.close?.();canvas.width=0;canvas.height=0;}
}
async function copyImageForGrok(){
 if(!current?.image||!['approved','share_opened','webhook_accepted','submitted','done'].includes(current.status)){toast('请先审核首帧与视频提示词');return;}
 if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined'){toast('此浏览器无法复制图片，请尝试系统分享或备用方式');return;}
 try{
  const pngPromise=toPng(current.image);
  await navigator.clipboard.write([new ClipboardItem({'image/png':pngPromise})]);
  $('send-result').textContent='首帧已复制为图片。请打开Grok Imagine，尝试粘贴到图片输入处。如果它不接受图片粘贴，无法从工作台强制上传；添加图片后可返回这里复制视频提示词。';
  toast('图片已复制，可打开Grok尝试粘贴');
 }catch(e){
  toast('图片复制失败：'+(e.message||e.name)+'。请检查Chrome剪贴板权限');
 }
}
function downloadFile(file,name){if(!file){toast('请先导入图片');return;}const url=URL.createObjectURL(file);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);}
async function nativeShare(){if(!current.image||!current.prompt.trim()||!['approved','share_opened','webhook_accepted','submitted','done'].includes(current.status)){toast('请先完成审核');return;}const mime=current.image.type||'image/png';const ext=({ 'image/png':'.png','image/jpeg':'.jpg','image/webp':'.webp'})[mime]||'.png';const file=new File([current.image],`gpt-first-frame${ext}`,{type:mime});if(!navigator.share||!navigator.canShare||!navigator.canShare({files:[file]})){toast('此浏览器暂不支持图片分享，请用下方保存＋复制入口');return;}try{await navigator.share({title:current.title,text:current.prompt,files:[file]});current.status='share_opened';current.shareAt=now();await persist();updateGate();$('send-result').textContent='系统已交付分享操作。请核对Grok是否确实接收图片和提示词；必要时用下方“复制文字”补充。';toast('已打开或完成系统分享，请在Grok检查');}catch(e){if(e.name==='AbortError'){toast('已取消分享');return;}toast('分享失败，请用保存图片＋复制文字：'+e.message);}}
async function readInbox(){
 const arrivals=await getAll('inbox');if(!arrivals.length)return;
 const newest=arrivals.sort((a,b)=>b.receivedAt-a.receivedAt)[0];
 if(newest.image?.size>0){
  const file=new File([newest.image],newest.image.name||'Android分享图片.png',{type:newest.image.type});
  await importImage(file);
  toast('已从安卓分享接收图片');
 }else{
  const fields=(newest.diagnostic?.fields||[]).map(f=>f.kind==='file'
    ?`${f.key}: 文件 ${f.type} ${f.size}字节`:`${f.key}: 文本 ${f.chars}字`).join('；');
  const message='分享请求已到达FRAMEFLOW，但没有收到可识别的图片文件。\n'
    +'实际字段：'+(fields||'未检测到字段')+'\n'
    +(newest.url?'发现分享链接（不代表可直接下载原图）：'+newest.url+'\n':'')
    +'请把这段诊断结果发给ChatGPT。';
  console.warn('FRAMEFLOW接收诊断',message);
  const output=$('send-result');
  if(output) output.textContent=message;
  alert(message);
 }
 if(newest.text?.trim() && newest.image?.size>0){
  current.prompt=extractPrompt(newest.text);invalidate();await persist();render();
  toast('图片与分享文字已收到');
 }
 for(const item of arrivals)await remove('inbox',item.id);
}
async function submitWebhook(){const url=$('worker-url').value.trim().replace(/\/$/,'');const token=$('worker-token').value.trim();if(!/^https:\/\//.test(url)||token.length<24){toast('先在设置填写HTTPS Worker网址与至少24位访问令牌');switchTab('settings');return;}if(!current.image||!current.prompt.trim())return;const fd=new FormData();fd.set('image',current.image,current.imageName||'first-frame.png');fd.set('prompt',current.prompt);fd.set('project',current.id);const btn=$('webhook-submit');btn.disabled=true;btn.textContent='投递中…';try{const response=await fetch(url+'/submit',{method:'POST',headers:{'Authorization':'Bearer '+token},body:fd});const payload=await response.json().catch(()=>({message:response.statusText}));if(!response.ok){throw new Error(payload.message||'HTTP '+response.status);}current.status='webhook_accepted';await persist();updateGate();$('send-result').textContent='Grok Webhook已接收事件（HTTP 202）。不代表已经生成视频；请前往Grok自动化执行记录核验。任务号：'+String(payload.delivery_id||'未知');toast('已投递Grok官方Webhook（生成结果待核验）');}catch(e){$('send-result').textContent='Webhook投递失败：'+e.message;toast('投递失败：'+e.message);}finally{btn.textContent='③ 官方Webhook投递（实验）';updateGate();}}
async function testWorker(){const url=$('worker-url').value.trim().replace(/\/$/,'');if(!/^https:\/\//.test(url)){toast('请填入HTTPS Worker网址');return;}try{const res=await fetch(url+'/health');const json=await res.json();toast(res.ok&&json.ok?'Worker在线（不代表Grok已连接）':'Worker响应异常');}catch(e){toast('无法连接Worker：'+e.message);}}
function bind(){document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>switchTab(b.dataset.tab)));$('new-project').onclick=newProject;$('library-new').onclick=newProject;$('title').addEventListener('input',()=>{current.title=$('title').value;invalidate();});$('idea').addEventListener('input',()=>{current.idea=$('idea').value;invalidate();});$('prompt').addEventListener('input',()=>{current.prompt=$('prompt').value;invalidate();});$('confirm').onchange=updateGate;$('copy-gpt').onclick=()=>copyText(chatGPTPrompt());$('paste-image-btn').onclick=pasteImageFromClipboard;$('paste-image-zone').addEventListener('paste',handlePastedImage);$('paste-prompt-btn').onclick=pastePromptFromClipboard;$('copy-image-grok').onclick=copyImageForGrok;$('pick-image').onclick=()=> $('image-input').click();$('image-empty').onclick=e=>{if(e.target.closest('button'))return;$('image-input').click();};$('replace-image').onclick=()=> $('image-input').click();$('image-input').onchange=async()=>{await importImage($('image-input').files[0]);$('image-input').value='';};$('extract-prompt').onclick=async()=>{const txt=extractPrompt($('prompt').value);current.prompt=txt;invalidate();await persist();render();toast('已尝试提取Grok提示词');};$('copy-video').onclick=()=>copyText(current.prompt);$('copy-video-2').onclick=()=>copyText(current.prompt);$('approve').onclick=async()=>{if(!current.image||!current.prompt.trim()||!$('confirm').checked){toast('审核条件不完整');return;}current.status='approved';await persist();updateGate();toast('首帧和提示词已审核');};$('share').onclick=nativeShare;$('download-image').onclick=()=>downloadFile(current.image,current.imageName||'gpt-image.png');$('mark-submitted').onclick=async()=>{if(current.status==='draft'){toast('请先审核');return;}current.status='submitted';await persist();updateGate();toast('已记录你的提交确认');};$('video-input').onchange=async()=>{const file=$('video-input').files[0];if(!file)return;if(!file.type.startsWith('video/')){toast('请使用视频文件');return;}if(file.size>MAX_VIDEO){toast('视频超过150MB，请先压缩或自行备份');return;}current.video=file;current.status='done';try{await persist();render();toast('视频已保存到当前浏览器');}catch(e){toast('视频存储失败：设备空间不足');}};$('webhook-submit').onclick=submitWebhook;$('worker-test').onclick=testWorker;$('worker-url').value=sessionStorage.getItem('workerUrl')||'';$('worker-token').value=sessionStorage.getItem('workerToken')||'';$('worker-url').oninput=()=>sessionStorage.setItem('workerUrl',$('worker-url').value);$('worker-token').oninput=()=>sessionStorage.setItem('workerToken',$('worker-token').value);$('install-app').onclick=async()=>{if(!installEvent){toast('若没有安装按钮，请使用Chrome菜单「安装应用」');return;}installEvent.prompt();const result=await installEvent.userChoice;toast(result.outcome==='accepted'?'已接受安装':'已取消安装');installEvent=null;};window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installEvent=event;});window.addEventListener('pagehide',()=>{if(current)put('projects',current).catch(()=>{});});}
async function init(){bind();try{projects=await getAll('projects');current=[...projects].sort((a,b)=>b.updatedAt-a.updatedAt)[0]||makeProject();if(!projects.length)await put('projects',current);projects=await getAll('projects');$('project-count').textContent=projects.length;render();await readInbox();if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(e=>console.warn('ServiceWorker 注册失败',e));}catch(e){console.error(e);toast('启动失败，请检查是否通过HTTPS或localhost访问，并允许浏览器存储。');}}
init();
