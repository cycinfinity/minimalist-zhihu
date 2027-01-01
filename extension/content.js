(() => {
  'use strict';
  const R = globalThis.ZhihuIntentRouting;
  const HTML = document.documentElement;
  let enabled = false, ready = false, pending, ui, status, observer, scheduled = false;
  let lastURL = '', lastState = '', type = 'native', generation = 0, collectionsBusy = false;
  let menuOpen = false, moreOpen = false;
  let feedback;
  const anchors = new Map();
  const marks = new Map();
  const ROOT = 'data-zhihu-intent';
  const iconPaths = {
    menu: 'M4 6h16M4 12h16M4 18h16',
    search: 'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
    collections: 'M5 4h14v17l-7-4-7 4z',
    follow: 'M4 6h16M4 12h10M4 18h10m3-3 4 3-4 3',
    recommend: 'm12 3 3 6 6 3-6 3-3 6-3-6-6-3 6-3z',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    feedback: 'M21 11a8 8 0 0 1-8 8H8l-5 3V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3zM7 8h10M7 12h7'
  };
  function el(tag, attrs = {}, text) {
    const n = document.createElement(tag);
    for (const [k,v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text) n.textContent = text;
    return n;
  }
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [k,v] of Object.entries({ viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', 'stroke-width':'1.7', 'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':'true' })) svg.setAttribute(k,v);
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', iconPaths[name]); svg.append(path); return svg;
  }
  function mark(n, name) {
    if (!n || n.hasAttribute(name)) return;
    if (!marks.has(n)) marks.set(n, new Set());
    marks.get(n).add(name); n.setAttribute(name, '');
  }
  function clearMarks() {
    for (const [n,names] of marks) for (const name of names) n.removeAttribute(name);
    marks.clear();
  }
  function setMenu(open, focus = false) {
    menuOpen = open;
    HTML.toggleAttribute('data-zi-sidebar', open);
    if (!ui) return;
    const button = ui.querySelector('#zi-menu');
    button.setAttribute('aria-expanded', String(open));
    const sidebar = ui.querySelector('#zi-sidebar');
    sidebar.inert = !open;
    sidebar.setAttribute('aria-hidden', String(!open));
    if (open && focus) sidebar.querySelector('button,a').focus();
    if (!open && focus) button.focus();
  }
  function setMore(open) {
    moreOpen = open;
    HTML.toggleAttribute('data-zi-more', open);
    ui?.querySelector('#zi-more').setAttribute('aria-expanded', String(open));
  }
  function searchForm(className) {
    const form = el('form', {action:`${R.HOME}/search`, method:'get', role:'search', class:className});
    form.append(el('input', {type:'hidden', name:'type', value:'content'}));
    form.append(el('input', {type:'search', name:'q', placeholder:'搜索知乎', 'aria-label':'搜索知乎', required:'', maxlength:'500'}));
    const submit = el('button', {type:'submit', 'aria-label':'搜索'});
    submit.append(icon('search')); form.append(submit); return form;
  }
  function mount() {
    if (!enabled || !document.body) return;
    if (ui?.isConnected) return;
    feedback?.reset();
    ui = el('div', {id:'zhihu-intent-ui'});
    const header = el('header', {class:'zi-header'});
    const menu = el('button', {id:'zi-menu', type:'button', 'aria-label':'切换侧栏', 'aria-controls':'zi-sidebar', 'aria-expanded':'false'});
    menu.append(icon('menu')); menu.addEventListener('click', () => setMenu(!menuOpen, !menuOpen));
    const logo = el('a', {href:`${R.HOME}/`, class:'zi-logo', 'aria-label':'知乎首页'}, '知乎');
    const more = el('button', {id:'zi-more', type:'button', 'aria-label':'更多', 'aria-expanded':'false'}, '更多');
    more.append(icon('more')); more.addEventListener('click', () => setMore(!moreOpen));
    header.append(menu, logo, searchForm('zi-search zi-compact-search'), more, el('a', {id:'zi-login', href:`${R.HOME}/signin`, 'aria-label':'登录知乎'}, '登录'));
    const backdrop = el('button', {class:'zi-backdrop', type:'button', 'aria-label':'关闭侧栏', tabindex:'-1'});
    backdrop.addEventListener('click', () => setMenu(false, true));
    const side = el('nav', {id:'zi-sidebar', 'aria-label':'主要导航', 'aria-hidden':'true'});
    for (const [key,label,href] of [['collections','我的收藏',null],['follow','关注',`${R.HOME}/follow`],['recommend','推荐',R.recommendationURL]]) {
      const item = el(href ? 'a' : 'button', {'data-zi':key, ...(href ? {href} : {type:'button'})});
      item.append(icon(key), el('span', {}, label));
      if (!href) item.addEventListener('click', () => void openCollections());
      side.append(item);
    }
    const home = el('section', {class:'zi-home', 'aria-label':'知乎搜索首页'});
    home.append(el('a', {href:`${R.HOME}/`, class:'zi-home-logo', 'aria-label':'知乎首页'}, '知乎'), searchForm('zi-search zi-home-search'));
    status = el('div', {class:'zi-status', role:'status', 'aria-live':'polite'});
    ui.append(header, backdrop, side, home, status, el('p', {class:'zi-more-note'}, '此页面未识别到消息或创作入口，请通过知乎原有账号菜单访问。'));
    const feedbackButton = el('button', {id:'zi-feedback-open', type:'button'}, '反馈');
    feedbackButton.prepend(icon('feedback'));
    feedbackButton.addEventListener('click', () => { setMore(false); setMenu(false); feedback.open(); });
    ui.append(feedbackButton);
    document.body.append(ui);
    feedback = ZhihuIntentFeedback.mount(ui, more);
    setMenu(menuOpen); setMore(moreOpen);
  }
  function message(text) { if (status) status.textContent = text; }
  async function openCollections() {
    if (!enabled || collectionsBusy) return;
    collectionsBusy = true;
    const current = generation;
    message('正在确认当前登录账号…');
    try {
      if (location.origin !== R.HOME) {
        location.assign(`${R.HOME}/follow?${R.PARAM}=collections`); return;
      }
      const response = await fetch('/api/v4/me', {credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{Accept:'application/json'}});
      if (!enabled || current !== generation) return;
      if (!response.ok) throw new Error(response.status === 401 ? 'login' : 'unavailable');
      const me = await response.json();
      if (!enabled || current !== generation) return;
      if (typeof me.url_token !== 'string' || !/^[\w-]+$/.test(me.url_token)) throw new Error('unavailable');
      location.assign(`${R.HOME}/people/${encodeURIComponent(me.url_token)}/collections`);
    } catch (e) {
      if (enabled && current === generation) message(e.message === 'login' ? '请先通过知乎原页面登录，再打开我的收藏。' : '暂时无法确认账号，请从知乎头像菜单进入“我的收藏”，或稍后重试。');
    } finally { collectionsBusy = false; }
  }
  function adaptNative() {
    // Do not reparent React-owned controls: their delegated events and portals stay intact.
    const labels = /^(热搜|热搜榜|热门搜索|搜索发现|知乎热榜|推荐关注|相关推荐|相关问题|猜你喜欢)$/;
    for (const n of document.querySelectorAll('.SearchBar-menu .AutoComplete-group, .Topstory-rightContainer .Card, .Question-sideColumn .Card')) {
      const title = n.querySelector('.AutoComplete-groupHeader, .AutoComplete-groupTitle, .Card-headerText, .Card-header');
      if (title && labels.test(title.textContent.trim())) mark(n, 'data-zi-hide');
      else if (marks.get(n)?.has('data-zi-hide')) { n.removeAttribute('data-zi-hide'); marks.get(n).delete('data-zi-hide'); }
    }
    if (type === 'home') {
      // Keep all site roots mounted; hide only their background content, never dialogs/login portals.
      for (const n of document.querySelectorAll('main, .Topstory-container, .Topstory-mainColumn, .Topstory-rightContainer')) {
        if (!n.closest('#zhihu-intent-ui, [role="dialog"], .Modal-wrapper')) mark(n, 'data-zi-home-content');
      }
    } else {
      for (const [n,names] of marks) if (names.has('data-zi-home-content')) { n.removeAttribute('data-zi-home-content'); names.delete('data-zi-home-content'); }
    }
    // Drop obsolete header annotations when React replaces or reuses a control.
    for (const [n,names] of marks) for (const name of ['data-zi-account','data-zi-extra','data-zi-native-header']) {
      if (names.has(name)) { n.removeAttribute(name); names.delete(name); }
    }
    let fallback = false, extraCount = 0, hasHeader = false;
    for (const n of document.querySelectorAll('.AppHeader, .ColumnPageHeader')) {
      hasHeader = true;
      // Unknown header structures stay native rather than losing account/login controls.
      const account = n.querySelector('.AppHeader-profile, .AppHeader-login, .AppHeader-userInfo .Popover:last-child, .ColumnPageHeader-profile');
      if (!account) { fallback = true; continue; }
      mark(n, 'data-zi-native-header'); mark(account, 'data-zi-account');
      for (const control of n.querySelectorAll('.AppHeader-notifications, .AppHeader-messages, .AppHeader-creator, .SearchBar-askButton, .ColumnPageHeader-WriteButton')) {
        mark(control, 'data-zi-extra');
        if (marks.get(control)?.has('data-zi-extra')) control.setAttribute('data-zi-extra', String(extraCount++));
      }
    }
    HTML.toggleAttribute('data-zi-header-fallback', fallback);
    HTML.toggleAttribute('data-zi-has-native-header', hasHeader);
    HTML.toggleAttribute('data-zi-no-extras', extraCount === 0);
    ui?.style.setProperty('--zi-feedback-top', `${66 + extraCount * 46}px`);
    for (const [n] of marks) if (!n.isConnected) marks.delete(n);
    for (const a of anchors.keys()) if (!a.isConnected) anchors.delete(a);
  }
  function update() {
    scheduled = false;
    if (!enabled) return;
    // A URL marker plus a per-history-entry field permits refresh and back, never a whole tab.
    if (R.isRecommendation(location.href, history.state)) {
      const u = new URL(location.href); u.searchParams.set(R.PARAM, 'recommend');
      const state = history.state && typeof history.state === 'object' ? history.state : {};
      if (u.href !== location.href || state[R.STATE] !== true) history.replaceState({...state,[R.STATE]:true}, '', u.href);
    }
    const next = R.pageType(location.href, history.state);
    const changed = location.href !== lastURL || next !== type;
    type = next;
    HTML.setAttribute(ROOT, 'on'); HTML.setAttribute('data-zi-page', type);
    mount();
    if (changed) {
      feedback?.reset();
      setMenu(false); setMore(false); message('');
      for (const input of ui?.querySelectorAll('input[type="search"]') || []) input.value = type === 'search' ? new URL(location.href).searchParams.get('q') || '' : '';
    }
    lastURL = location.href; lastState = String(history.state?.[R.STATE]);
    for (const n of ui?.querySelectorAll('[data-zi]') || []) {
      if (n.dataset.zi === type) n.setAttribute('aria-current','page'); else n.removeAttribute('aria-current');
    }
    adaptNative();
  }
  function schedule() {
    if (enabled && !scheduled) { scheduled = true; requestAnimationFrame(update); }
  }
  function setEnabled(value) {
    generation++; enabled = value !== false;
    if (enabled) {
      update();
      if (!observer) observer = new MutationObserver(records => {
        if (records.some(r => !ui?.contains(r.target))) schedule();
      });
      observer.observe(document, {childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class']});
    } else {
      feedback?.reset(); feedback = undefined;
      observer?.disconnect();
      clearMarks();
      for (const [a,original] of anchors) if (a.isConnected) a.setAttribute('href', original);
      anchors.clear();
      for (const name of [ROOT,'data-zi-page','data-zi-sidebar','data-zi-more','data-zi-header-fallback','data-zi-no-extras','data-zi-has-native-header']) HTML.removeAttribute(name);
      ui?.remove(); ui = undefined; status = undefined; menuOpen = false; moreOpen = false;
    }
  }
  const isLogo = a => a.matches('.AppHeader-logo, .ColumnPageHeader-logo, .ColumnPageHeader-Logo, [data-za-detail-view-element_name="Logo"]') || a.closest('.AppHeader-logo, .ColumnPageHeader-logo, .ColumnPageHeader-Logo');
  function routeAnchor(event) {
    if (!enabled || !(event.target instanceof Element)) return;
    const a = event.target.closest('a[href]');
    if (!a || a.closest('#zhihu-intent-ui')) return;
    let u; try { u = new URL(a.href, location.href); } catch { return; }
    if (isLogo(a) && ['www.zhihu.com','zhuanlan.zhihu.com'].includes(u.hostname)) {
      if (!anchors.has(a)) anchors.set(a, a.getAttribute('href'));
      a.href = `${R.HOME}/`;
    } else if (R.isHome(u.href)) {
      if (!anchors.has(a)) anchors.set(a,a.getAttribute('href'));
      a.href = R.recommendationURL;
    } else return;
    if (event.type === 'click' && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && a.target !== '_blank' && !a.hasAttribute('download')) {
      event.preventDefault(); event.stopImmediatePropagation(); location.assign(a.href);
    }
  }
  for (const event of ['pointerdown','contextmenu','click','auxclick']) document.addEventListener(event,routeAnchor,true);
  document.addEventListener('keydown', event => {
    if (!enabled) return;
    if (event.key === 'Escape') { if (menuOpen) setMenu(false,true); if (moreOpen) { setMore(false); ui?.querySelector('#zi-more').focus(); } }
    // Drawer keeps keyboard focus on the menu and its items while narrow-screen overlay is open.
    if (event.key === 'Tab' && menuOpen && matchMedia('(max-width: 760px)').matches) {
      const list = [ui.querySelector('#zi-menu'), ...ui.querySelectorAll('#zi-sidebar a, #zi-sidebar button')];
      const index = list.indexOf(document.activeElement);
      if (index < 0 || (!event.shiftKey && index === list.length-1) || (event.shiftKey && index === 0)) {
        event.preventDefault(); list[event.shiftKey ? list.length-1 : 0].focus();
      }
    }
  });
  document.addEventListener('click', e => {
    if (enabled && moreOpen && !e.target.closest('#zi-more, #zi-feedback-open, [data-zi-extra], [role="dialog"], .Popover-content, .Modal-wrapper')) setMore(false);
  });
  for (const e of ['popstate','pageshow']) window.addEventListener(e,schedule);
  // Clear before a page enters the back/forward cache, not just on SPA routes.
  window.addEventListener('pagehide', () => feedback?.reset());
  document.addEventListener('DOMContentLoaded',schedule,{once:true});
  setInterval(() => { if (enabled && (location.href !== lastURL || String(history.state?.[R.STATE]) !== lastState)) schedule(); },250);
  chrome.storage.onChanged.addListener((changes,area) => {
    if (area !== 'local' || !changes.enabled) return;
    if (ready) setEnabled(changes.enabled.newValue); else pending = changes.enabled.newValue !== false;
  });
  chrome.storage.local.get({enabled:true}).then(settings => {
    ready = true; setEnabled(pending ?? settings.enabled);
    const u = new URL(location.href);
    if (enabled && u.origin === R.HOME && u.pathname === '/follow' && u.searchParams.get(R.PARAM) === 'collections') {
      u.searchParams.delete(R.PARAM); history.replaceState(history.state,'',u.href);
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',() => void openCollections(),{once:true});
      else void openCollections();
    }
  }).catch(() => { /* Fail open if extension storage is unavailable. */ });
})();
