'use strict';
importScripts('feedback.js');

const FEEDBACK_URL = 'https://cycweb-bootcamp.cc/forum/api/extension-feedback';
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'zi-feedback') return;
  let trusted = false;
  try {
    const url = new URL(sender.url);
    trusted = sender.id === chrome.runtime.id && Number.isInteger(sender.tab?.id) &&
      sender.frameId === 0 && url.protocol === 'https:' &&
      ['www.zhihu.com', 'zhuanlan.zhihu.com'].includes(url.hostname);
  } catch { /* Invalid senders cannot submit feedback. */ }
  if (!trusted || !ZhihuIntentFeedback.validPayload(message.payload)) {
    respond({ok:false, message:'反馈内容或来源不正确。'}); return;
  }
  void (async () => {
    try {
      const response = await fetch(FEEDBACK_URL, {
        method:'POST', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...message.payload, version:chrome.runtime.getManifest().version}),
        signal:AbortSignal.timeout(25000)
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        const messages = {
          400:'反馈内容或截图格式不正确，请检查后重试。',
          413:'反馈或截图过大，请缩小截图后重试。',
          429:'反馈发送较频繁，请稍后再试。',
          503:'反馈邮件服务尚未配置，请稍后再试。'
        };
        throw new Error(messages[response.status] || '反馈暂未发送成功，请稍后重试。');
      }
      if (!/^[a-f0-9]{32}$/.test(result?.feedback_id)) throw new Error('未收到发送确认，内容已保留，请稍后检查再重试。');
      respond({ok:true, feedback_id:result.feedback_id});
    } catch (error) {
      respond({ok:false, message:error.name === 'TimeoutError' || error.name === 'TypeError'
        ? '网络异常，未收到发送确认；内容已保留，请稍后检查再重试。' : error.message});
    }
  })();
  return true;
});
async function updateBadge() {
  const { enabled = true } = await chrome.storage.local.get('enabled');
  await chrome.action.setBadgeText({ text: enabled ? '' : '停' });
  await chrome.action.setBadgeBackgroundColor({ color: '#667085' });
}
chrome.runtime.onInstalled.addListener(updateBadge);
chrome.runtime.onStartup.addListener(updateBadge);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.enabled) void updateBadge();
});
