/* URL/history-entry policy only; no session-wide recommendation permission. */
(function (root) {
  'use strict';
  const HOME = 'https://www.zhihu.com';
  const PARAM = 'zhihu_intent';
  const STATE = '__zhihuIntentRecommend';
  function isHome(value) {
    const u = new URL(value);
    return u.origin === HOME && ['/', '/index'].includes(u.pathname);
  }
  function isRecommendation(value, state) {
    return isHome(value) && (new URL(value).searchParams.get(PARAM) === 'recommend' || state?.[STATE] === true);
  }
  function pageType(value, state) {
    const u = new URL(value), p = u.pathname;
    if (isHome(value)) return isRecommendation(value, state) ? 'recommend' : 'home';
    if (u.origin === HOME) {
      if (p === '/follow') return 'follow';
      if (p === '/search') return 'search';
      if (/^\/people\/[^/]+\/collections\/?$/.test(p) || /^\/collection\/\d+\/?$/.test(p)) return 'collections';
      if (/^\/question\/\d+(\/answer\/\d+)?\/?$/.test(p)) return 'reading';
    }
    if (u.origin === 'https://zhuanlan.zhihu.com' && /^\/p\/\d+\/?$/.test(p)) return 'reading';
    return 'native';
  }
  const api = Object.freeze({ HOME, PARAM, STATE, isHome, isRecommendation, pageType,
    recommendationURL: `${HOME}/?${PARAM}=recommend` });
  root.ZhihuIntentRouting = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
