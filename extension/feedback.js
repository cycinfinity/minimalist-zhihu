(() => {
  'use strict';
  const TYPES = ['image/png', 'image/jpeg', 'image/webp'];
  const MAX_IMAGE = 3 * 1024 * 1024;
  // Shared validation is also used by the worker; no DOM APIs run on import.
  function validPayload(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    if (Object.keys(value).some(key => !['title', 'dislike', 'wanted', 'screenshot'].includes(key))) return false;
    for (const [key, max] of [['title', 100], ['dislike', 3000], ['wanted', 3000]]) {
      if (typeof value[key] !== 'string' || value[key].length > max || value[key].includes('\0')) return false;
    }
    if (!value.title.trim() || /[\r\n]/.test(value.title) || !(value.dislike.trim() || value.wanted.trim())) return false;
    if (value.screenshot !== null) {
      const image = value.screenshot;
      if (!image || typeof image !== 'object' || Object.keys(image).sort().join() !== 'data,type' ||
          !TYPES.includes(image.type) || typeof image.data !== 'string' || !image.data.length ||
          image.data.length > 4 * Math.ceil(MAX_IMAGE / 3) || image.data.length % 4 ||
          !/^[A-Za-z0-9+/]*={0,2}$/.test(image.data)) return false;
    }
    return true;
  }

  function mount(root, trigger) {
    const make = (tag, attrs = {}, text) => {
      const node = document.createElement(tag);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      if (text) node.textContent = text;
      return node;
    };
    const dialog = make('dialog', {id:'zi-feedback', 'aria-labelledby':'zi-feedback-heading', 'aria-describedby':'zi-feedback-privacy'});
    const form = make('form');
    const heading = make('div', {class:'zi-feedback-heading'});
    const close = make('button', {type:'button', 'aria-label':'关闭反馈'}, '×');
    heading.append(make('h2', {id:'zi-feedback-heading'}, '反馈'), close);
    form.append(heading, make('p', {class:'zi-feedback-intro'}, '告诉我们，哪里可以更好。'));
    const fields = {};
    for (const [key, label, max, placeholder] of [
      ['title', '标题', 100, '用一句话描述问题或建议'],
      ['dislike', '你不喜欢的细节', 3000, '哪里让你感到不方便？'],
      ['wanted', '你想要的细节', 3000, '你希望它如何改进？']
    ]) {
      const group = make('label', {class:'zi-feedback-field', for:`zi-feedback-${key}`}, label);
      const input = make(key === 'title' ? 'input' : 'textarea', {
        id:`zi-feedback-${key}`, name:key, maxlength:String(max), placeholder,
        ...(key === 'title' ? {required:'', type:'text'} : {rows:'3'})
      });
      fields[key] = input; group.append(input); form.append(group);
    }
    const upload = make('label', {class:'zi-feedback-field', for:'zi-feedback-file'}, '屏幕截图（选填）');
    const file = make('input', {id:'zi-feedback-file', type:'file', accept:TYPES.join(',')});
    upload.append(file, make('span', {class:'zi-feedback-hint'}, '上传或在此窗口粘贴一张图片，最大 3 MiB。'));
    // Keep screenshot before the desired-details field in the visual/keyboard order.
    form.insertBefore(upload, fields.wanted.parentElement);
    const preview = make('div', {class:'zi-feedback-preview', hidden:''});
    const image = make('img', {alt:'待发送截图预览'});
    const remove = make('button', {type:'button'}, '移除截图');
    preview.append(image, remove); upload.after(preview);
    const privacy = make('p', {id:'zi-feedback-privacy', class:'zi-feedback-hint'}, '仅点击发送后，填写内容、扩展版本及所选截图会提交至 cycweb-bootcamp.cc 并通过邮件发送给开发者。截图可能包含个人信息，请确认后上传。');
    const notice = make('p', {class:'zi-feedback-result', role:'status', 'aria-live':'polite'});
    const send = make('button', {type:'submit', class:'zi-feedback-send'}, '发送反馈');
    form.append(privacy, notice, send); dialog.append(form); root.append(dialog);
    let screenshot = null, serial = 0, sending = false, reading = false;
    const busy = () => {
      send.disabled = sending || reading;
      for (const input of [...Object.values(fields), file, remove]) input.disabled = sending;
      send.textContent = sending ? '正在发送…' : '发送反馈';
      form.setAttribute('aria-busy', String(sending));
    };
    const clearImage = () => {
      screenshot = null; file.value = ''; image.removeAttribute('src'); preview.hidden = true;
    };
    const reset = () => {
      serial++; reading = sending = false;
      dialog.close(); form.reset(); clearImage(); notice.textContent = ''; busy();
    };
    const loadImage = async selected => {
      if (sending || !selected) return;
      const current = ++serial;
      reading = true; notice.textContent = ''; busy();
      try {
        if (!TYPES.includes(selected.type)) throw new Error('请选择 PNG、JPEG 或 WebP 图片。');
        if (!selected.size || selected.size > MAX_IMAGE) throw new Error('截图不能超过 3 MiB。');
        const dataURL = await new Promise((resolve, reject) => {
          const reader = new FileReader(); reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('无法读取截图，请重新选择。')); reader.readAsDataURL(selected);
        });
        const probe = new Image(); probe.src = dataURL;
        await probe.decode().catch(() => { throw new Error('截图损坏或无法读取，请重新选择。'); });
        if (probe.naturalWidth * probe.naturalHeight > 20_000_000) throw new Error('截图像素不能超过 2000 万。');
        if (current !== serial) return;
        screenshot = {type:selected.type, data:dataURL.slice(dataURL.indexOf(',') + 1)};
        image.src = dataURL; preview.hidden = false;
      } catch (error) {
        if (current === serial) { clearImage(); notice.textContent = error.message; }
      } finally {
        if (current === serial) { reading = false; busy(); }
      }
    };
    const closeDialog = () => { dialog.close(); trigger.focus(); };
    close.addEventListener('click', closeDialog);
    dialog.addEventListener('close', () => { if (root.isConnected) trigger.focus(); });
    dialog.addEventListener('cancel', event => { event.preventDefault(); event.stopPropagation(); closeDialog(); });
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeDialog(); }
      if (event.key === 'Tab') {
        const controls = [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled)')]
          .filter(node => node.getClientRects().length);
        const index = controls.indexOf(document.activeElement);
        if (index < 0 || (event.shiftKey && index === 0) || (!event.shiftKey && index === controls.length - 1)) {
          event.preventDefault(); controls[event.shiftKey ? controls.length - 1 : 0]?.focus();
        }
      }
    });
    file.addEventListener('change', () => void loadImage(file.files[0]));
    remove.addEventListener('click', () => { serial++; reading = false; clearImage(); notice.textContent = ''; busy(); });
    dialog.addEventListener('paste', event => {
      const selected = [...(event.clipboardData?.items || [])].find(item => item.kind === 'file');
      if (selected) { event.preventDefault(); void loadImage(selected.getAsFile()); }
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (sending || reading) return;
      const payload = {title:fields.title.value.trim(), dislike:fields.dislike.value.trim(), wanted:fields.wanted.value.trim(), screenshot};
      if (!validPayload(payload)) { notice.textContent = '请填写标题，并至少填写一项细节。'; return; }
      const current = ++serial; sending = true; notice.textContent = ''; busy();
      try {
        const response = await chrome.runtime.sendMessage({type:'zi-feedback', payload});
        if (current !== serial) return;
        if (!response?.ok) throw new Error(response?.message || '反馈暂未发送成功，请稍后重试。');
        form.reset(); clearImage();
        notice.textContent = `反馈已发送。反馈编号：${response.feedback_id}`;
      } catch (error) {
        if (current === serial) notice.textContent = error.message || '反馈暂未发送成功，请稍后重试。';
      } finally {
        if (current === serial) { sending = false; busy(); }
      }
    });
    return {
      open() { if (!dialog.open) { dialog.showModal(); fields.title.focus(); } },
      reset
    };
  }
  globalThis.ZhihuIntentFeedback = {validPayload, mount};
})();
