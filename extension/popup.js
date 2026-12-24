'use strict';
const checkbox = document.querySelector('#enabled');
const status = document.querySelector('#status');
function show(enabled) {
  checkbox.checked = enabled !== false;
  status.textContent = checkbox.checked ? '已启用' : '已暂停，知乎保持原样';
}
chrome.storage.local.get({ enabled: true }).then(settings => {
  show(settings.enabled); checkbox.disabled = false;
}).catch(() => { status.textContent = '无法读取设置，请重新打开扩展。'; });
checkbox.addEventListener('change', async () => {
  checkbox.disabled = true;
  try { await chrome.storage.local.set({ enabled: checkbox.checked }); show(checkbox.checked); }
  catch { checkbox.checked = !checkbox.checked; status.textContent = '保存失败，请重试。'; }
  finally { checkbox.disabled = false; }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.enabled) show(changes.enabled.newValue);
});
