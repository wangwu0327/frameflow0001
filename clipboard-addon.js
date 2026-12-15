/* FRAMEFLOW clipboard addon 2026-12-15
 * No changes to sw.js, manifest or IndexedDB schema.
 * Works with FRAMEFLOW's existing #image-input change handler.
 */
(() => {
  'use strict';
  function ready() {
    const fileInput = document.getElementById('image-input');
    if (!fileInput) {
      console.warn('[FRAMEFLOW clipboard] image-input not found; no changes made.');
      return;
    }
    if (document.getElementById('ff-clipboard-import')) return;

    const wrap = document.createElement('div');
    wrap.style.cssText = 'margin:12px 0;padding:12px;border:1px solid #64748b55;border-radius:12px;display:grid;gap:8px';
    wrap.innerHTML = '<button type="button" id="ff-clipboard-import" style="width:100%;padding:13px;border:0;border-radius:9px;background:#2364df;color:white;font-weight:700;font-size:15px">从剪贴板导入图片（无需保存）</button>' +
      '<div id="ff-clipboard-paste" contenteditable="true" role="textbox" aria-label="粘贴图片" style="min-height:44px;border:1px dashed #9ca3af;border-radius:8px;padding:11px;font-size:13px" data-ff-paste="1">备用：长按这里 → 粘贴图片</div>' +
      '<div id="ff-clipboard-status" role="status" aria-live="polite" style="font-size:13px;overflow-wrap:anywhere">复制ChatGPT图片后，回来点击蓝色按钮。</div>';
    const pick = document.getElementById('pick-image');
    if (pick?.parentNode) pick.parentNode.insertBefore(wrap, pick);
    else fileInput.parentNode.insertBefore(wrap, fileInput);

    const button = document.getElementById('ff-clipboard-import');
    const zone = document.getElementById('ff-clipboard-paste');
    const status = document.getElementById('ff-clipboard-status');
    const message = s => { status.textContent = s; };

    async function deliver(blob, mime) {
      if (!blob || !blob.size) {message('收到空图片，请重新在ChatGPT复制图片。');return;}
      if (!['image/png','image/jpeg','image/webp'].includes(mime)) {message('图片格式暂不支持：'+mime);return;}
      if (blob.size > 12*1024*1024) {message('图片超过12MB，请先压缩或改用文件选择。');return;}
      const extension = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
      const file = new File([blob], 'chatgpt-clipboard.'+extension, {type:mime});
      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new Event('change', {bubbles:true}));
        message('已提交图片给FRAMEFLOW原有导入程序。请确认页面出现图片预览；若无预览，检查原有导入提示。');
      } catch (e) {
        // Fallback for implementations that do not allow setting input.files.
        if (typeof window.importImage === 'function') {
          await window.importImage(file);
          message('已使用原有导入函数提交图片，请确认预览。');
        } else {
          message('无法交给现有图片上传控件：'+(e.message || e.name)+'。请发送此错误信息。');
        }
      }
    }

    button.addEventListener('click', async () => {
      if (!navigator.clipboard?.read) {message('当前浏览器未开放图片剪贴板读取。请长按下方粘贴区域尝试。');return;}
      message('正在读取剪贴板；如果弹出权限提示，请允许。');
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const type = ['image/png','image/jpeg','image/webp'].find(t=>item.types.includes(t));
          if (type) {await deliver(await item.getType(type),type);return;}
        }
        const types = items.flatMap(i=>i.types);
        message('没有发现图片字节。剪贴板类型：'+(types.join(', ')||'(空)')+'。请确认ChatGPT使用的是“复制图片”而非“复制链接”。');
      } catch (e) {
        message('读取失败：'+(e.name||'Error')+'：'+(e.message||'')+'。请尝试长按下方区域选择“粘贴”。');
      }
    });

    zone.addEventListener('paste', e => {
      const entries = Array.from(e.clipboardData?.items || []);
      const item = entries.find(x=>x.kind==='file' && ['image/png','image/jpeg','image/webp'].includes(x.type));
      e.preventDefault();
      e.stopPropagation();
      zone.textContent = '备用：长按这里 → 粘贴图片';
      if (!item) {message('本次粘贴没有图片文件；收到的类型：'+(entries.map(x=>x.type).join(', ')||'(空)'));return;}
      deliver(item.getAsFile(), item.type);
    });
  }
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',ready,{once:true});
  else ready();
})();
