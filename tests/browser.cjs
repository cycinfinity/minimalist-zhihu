/* Real unpacked MV3 extension, disposable Chrome profile, controlled site fixtures only. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const fixture=require('./fixture.cjs');
const results=[];let context,profile;
async function check(name,fn){await fn();results.push(name);console.log('PASS',name)}
(async()=>{
 profile=await fs.mkdtemp(path.join(os.tmpdir(),'zhihu-intent-test-'));
 context=await chromium.launchPersistentContext(profile,{executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',ignoreDefaultArgs:['--disable-extensions'],headless:true,viewport:{width:1440,height:1000},args:['--enable-unsafe-extension-debugging']});
 context.setDefaultTimeout(10000);
 const cdp=await context.browser().newBrowserCDPSession();
 const {id}=await cdp.send('Extensions.loadUnpacked',{path:path.resolve(__dirname,'../extension')});
 const worker=context.serviceWorkers().find(w=>w.url().startsWith('chrome-extension://'+id))||await context.waitForEvent('serviceworker',{timeout:15000});
 let meStatus=200,meBody={url_token:'test-user'},meCalls=0,delayedMe;
 const requests=[],feedbackCalls=[];
 let feedbackStatus=200,feedbackDelay;
 const feedbackURL='https://cycweb-bootcamp.cc/forum/api/extension-feedback';
 await context.route('https://**/*',async route=>{
  const u=new URL(route.request().url());requests.push(u.href);
  if(u.href===feedbackURL){
   const data=route.request().postDataJSON();feedbackCalls.push(data);
   if(feedbackDelay)await feedbackDelay;
   if(feedbackStatus===200&&process.env.FEEDBACK_TEST_BASE){
    const response=await fetch(process.env.FEEDBACK_TEST_BASE+'/forum/api/extension-feedback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    await route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
   }else await route.fulfill({status:feedbackStatus,contentType:'application/json',body:JSON.stringify(feedbackStatus===200?{feedback_id:'a'.repeat(32)}:{error:{code:'test_error'}})});
   return;
  }
  if(!['www.zhihu.com','zhuanlan.zhihu.com'].includes(u.hostname)) throw Error('Unexpected request '+u.href);
  if(u.pathname==='/api/v4/me'){meCalls++;if(delayedMe)await delayedMe;await route.fulfill({status:meStatus,contentType:'application/json',body:JSON.stringify(meBody)})}
  else await route.fulfill({contentType:'text/html',body:fixture(u.href)});
 });
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const active=()=>page.locator('#zi-menu').waitFor();
 const go=async(url)=>{await page.goto(url.startsWith('https:')?url:'https://www.zhihu.com'+url);await active()};
 const type=()=>page.locator('html').getAttribute('data-zi-page');
 const menu=async()=>{if(await page.locator('#zi-menu').getAttribute('aria-expanded')!=='true')await page.locator('#zi-menu').click()};
 const side=async(key)=>{await menu();await page.locator(`[data-zi="${key}"]`).click()};
 const setEnabled=v=>worker.evaluate(enabled=>chrome.storage.local.set({enabled}),v);
 await check('minimal home keeps native feed mounted but hidden; no auto focus or bottom bar',async()=>{
  await go('/');assert.equal(await type(),'home');assert.equal(page.url(),'https://www.zhihu.com/');
  assert.equal(await page.locator('.zi-home-search').isVisible(),true);assert.equal(await page.locator('#organic').count(),1);assert.equal(await page.locator('#organic').isVisible(),false);
  assert.equal(await page.locator('#zhihu-intent-nav').count(),0);assert.equal(await page.locator('input:focus').count(),0);
 });
 await check('serif home logo and search form are centered as one group, with or without sidebar',async()=>{
  for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   await page.setViewportSize(viewport);
   for(const expanded of [false,true]){
    if(expanded)await menu();
    const logo=await page.locator('.zi-home-logo').boundingBox();
    const search=await page.locator('.zi-home-search').boundingBox();
    const sidebar=expanded&&viewport.width>760?240:0;
    assert(Math.abs((logo.y+search.y+search.height)/2-viewport.height/2)<2);
    assert(Math.abs(search.x+search.width/2-(viewport.width+sidebar)/2)<2);
    assert.match(await page.locator('.zi-home-logo').evaluate(n=>getComputedStyle(n).fontFamily),/Songti SC/);
    if(expanded)await page.keyboard.press('Escape');
   }
  }
  await page.setViewportSize({width:1440,height:1000});
 });
 await check('sidebar defaults closed, has exactly three destinations, supports Escape and focus',async()=>{
  assert.equal(await page.locator('#zi-menu').getAttribute('aria-expanded'),'false');assert.equal(await page.locator('#zi-sidebar a,#zi-sidebar button').count(),3);
  await menu();assert.equal(await page.locator('[data-zi="collections"]').isVisible(),true);assert.equal(await page.locator('[data-zi="collections"]').evaluate(n=>n===document.activeElement),true);
  await page.keyboard.press('Escape');assert.equal(await page.locator('#zi-menu').getAttribute('aria-expanded'),'false');assert.equal(await page.locator('#zi-menu').evaluate(n=>n===document.activeElement),true);
 });
 await check('follow is a native stream destination with working pagination',async()=>{
  await side('follow');await page.waitForURL('**/follow');await active();assert.equal(await type(),'follow');assert.equal(await page.locator('#organic').isVisible(),true);
  await page.locator('#load-more').click();await page.locator('#loaded').waitFor();
 });
 await check('feed uses gray canvas, white panel and no right column while retaining native content',async()=>{
  assert.equal(await page.locator('body').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(245, 246, 248)');
  assert.equal(await page.locator('.Topstory-mainColumn').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(255, 255, 255)');
  assert.equal(await page.locator('.Topstory-rightContainer').isVisible(),false);
  const outer=await page.locator('main').boundingBox(),inner=await page.locator('.Topstory-container').boundingBox();
  assert(Math.abs(outer.x-inner.x)<2);assert(inner.x+inner.width<=1440);
  assert.equal(await page.locator('#organic').isVisible(),true);
 });
 await check('reported css-18888ld sidebar is hidden initially, after dynamic insertion and class reuse; pause restores it',async()=>{
  await go('/follow');
  await page.evaluate(()=>{const n=document.createElement('div');n.className='css-18888ld';n.id='reported-sidebar';n.textContent='实际反馈的新右侧栏';document.querySelector('main').append(n)});
  assert.equal(await page.locator('#reported-sidebar').isVisible(),false);
  await page.evaluate(()=>{document.querySelector('#reported-sidebar').className='different-class'});
  assert.equal(await page.locator('#reported-sidebar').isVisible(),true);
  await page.evaluate(()=>{document.querySelector('#reported-sidebar').className='css-18888ld'});
  assert.equal(await page.locator('#reported-sidebar').isVisible(),false);
  await setEnabled(false);await page.locator('#zhihu-intent-ui').waitFor({state:'detached'});
  assert.equal(await page.locator('#reported-sidebar').isVisible(),true);
  await setEnabled(true);await active();assert.equal(await page.locator('#reported-sidebar').isVisible(),false);
  assert.equal(await page.locator('#organic').isVisible(),true);
 });
 await check('all smart sticky anchor divs stay hidden across routes and mutations; pause restores native nodes',async()=>{
  for(const url of ['/follow','/settings','https://zhuanlan.zhihu.com/p/123']){
   await go(url);
   await page.evaluate(()=>{
    const host=document.createElement('section');host.id='sticky-fixture';
    host.innerHTML='<div id="sticky-empty" data-smart-sticky-anchor>Empty anchor</div><div id="sticky-valued" data-smart-sticky-anchor="false">Valued anchor</div><span id="sticky-span" data-smart-sticky-anchor>Not a div</span><div id="sticky-plain">Plain div</div>';
    document.body.append(host);
   });
   for(const id of ['sticky-empty','sticky-valued']){
    assert.equal(await page.locator('#'+id).evaluate(n=>getComputedStyle(n).display),'none');
    assert.equal(await page.locator('#'+id).count(),1);
   }
   assert.equal(await page.locator('#sticky-span').isVisible(),true);
   assert.equal(await page.locator('#sticky-plain').isVisible(),true);
   await page.locator('#sticky-plain').evaluate(n=>n.setAttribute('data-smart-sticky-anchor','dynamic'));
   assert.equal(await page.locator('#sticky-plain').isVisible(),false);
   await page.locator('#sticky-plain').evaluate(n=>n.removeAttribute('data-smart-sticky-anchor'));
   assert.equal(await page.locator('#sticky-plain').isVisible(),true);
   await setEnabled(false);await page.locator('#zhihu-intent-ui').waitFor({state:'detached'});
   assert.equal(await page.locator('#sticky-empty').isVisible(),true);
   assert.equal(await page.locator('#sticky-valued').isVisible(),true);
   await setEnabled(true);await active();
   assert.equal(await page.locator('#sticky-empty').isVisible(),false);
   assert.equal(await page.locator('#sticky-valued').isVisible(),false);
  }
  await go('/follow');
 });
 await check('native account delegation remains functional without reparenting',async()=>{
  assert.equal(await page.locator('.AppHeader-profile').evaluate(n=>n.parentElement.className),'AppHeader-userInfo');
  await page.getByRole('button',{name:'知乎账号',exact:true}).click();await page.locator('#account-menu').waitFor();await page.locator('#account-menu').evaluate(n=>n.remove());
 });
 await check('more opens native message/creation controls; badges hidden and clicks still delegated',async()=>{
  assert.equal(await page.locator('.AppHeader-notifications').isVisible(),false);await page.locator('#zi-more').click();
  for(const s of ['.AppHeader-notifications','.AppHeader-messages','.AppHeader-creator','.SearchBar-askButton'])assert.equal(await page.locator(s).isVisible(),true,s);
  assert.equal(await page.locator('.AppHeader-notifications .Badge').isVisible(),false);
  await page.locator('.AppHeader-notifications').click();assert.equal(await page.locator('body').getAttribute('data-message-clicked'),'yes');
  await page.keyboard.press('Escape');assert.equal(await page.locator('.AppHeader-notifications').isVisible(),false);
 });
 const openFeedback=async()=>{await page.locator('#zi-more').click();await page.locator('#zi-feedback-open').click();await page.locator('#zi-feedback[open]').waitFor()};
 const feedbackNotice=()=>page.locator('.zi-feedback-result');
 const pixel={name:'screenshot.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAAAI0lEQVR4nGNcffY9AzUAE1VMYRg1iBgwGtiEwWgYEQaDL4wAPxMChzQjA1UAAAAASUVORK5CYII=','base64')};
 await check('feedback is explicit, modal, keyboard accessible and preserves draft on close',async()=>{
  assert.equal(feedbackCalls.length,0);await openFeedback();
  assert.equal(await page.locator('#zi-feedback-title').evaluate(n=>n===document.activeElement),true);
  assert.equal(await page.locator('#zi-more').getAttribute('aria-expanded'),'false');
  await page.locator('#zi-feedback-title').fill('受控反馈标题');
  await page.locator('.zi-feedback-send').click();assert.match(await feedbackNotice().textContent(),/至少填写/);assert.equal(feedbackCalls.length,0);
  await page.locator('#zi-feedback-dislike').fill('正文太窄');
  await page.locator('.zi-feedback-send').focus();await page.keyboard.press('Tab');
  assert.equal(await page.getByRole('button',{name:'关闭反馈',exact:true}).evaluate(n=>n===document.activeElement),true);
  await page.keyboard.press('Escape');await page.locator('#zi-feedback[open]').waitFor({state:'hidden'});
  assert.equal(await page.locator('#zi-more').evaluate(n=>n===document.activeElement),true);
  await openFeedback();assert.equal(await page.locator('#zi-feedback-title').inputValue(),'受控反馈标题');
 });
 await check('feedback rejects corrupt or large images and supports upload, preview and removal',async()=>{
  const input=page.locator('#zi-feedback-file');
  await input.setInputFiles({name:'bad.png',mimeType:'image/png',buffer:Buffer.from('not an image')});
  await feedbackNotice().filter({hasText:'损坏'}).waitFor();assert.equal(await page.locator('.zi-feedback-preview').isVisible(),false);
  await input.setInputFiles({name:'large.png',mimeType:'image/png',buffer:Buffer.alloc(3*1024*1024+1)});
  await feedbackNotice().filter({hasText:'不能超过'}).waitFor();
  await input.setInputFiles(pixel);await page.locator('.zi-feedback-preview img').waitFor();
  assert.equal(feedbackCalls.length,0);
  await page.getByRole('button',{name:'移除截图',exact:true}).click();assert.equal(await page.locator('.zi-feedback-preview').isVisible(),false);
  await page.locator('#zi-feedback').evaluate((dialog,data)=>{
   const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));const transfer=new DataTransfer();
   transfer.items.add(new File([bytes],'pasted.png',{type:'image/png'}));
   dialog.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true}));
  },pixel.buffer.toString('base64'));
  await page.locator('.zi-feedback-preview img').waitFor();assert.equal(feedbackCalls.length,0);
 });
 await check('feedback fits narrow screens and keeps failed draft and screenshot for retry',async()=>{
  await page.setViewportSize({width:390,height:844});
  const box=await page.locator('#zi-feedback').boundingBox();assert(box.x>=0&&box.x+box.width<=390);
  assert(await page.locator('#zi-feedback').evaluate(n=>n.scrollWidth<=n.clientWidth));
  if(process.env.SCREENSHOT_DIR){await fs.mkdir(process.env.SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,'feedback-narrow.png')})}
  feedbackStatus=502;await page.locator('.zi-feedback-send').click();
  await feedbackNotice().filter({hasText:'重试'}).waitFor();
  assert.equal(await page.locator('#zi-feedback-title').inputValue(),'受控反馈标题');assert.equal(await page.locator('.zi-feedback-preview').isVisible(),true);
  feedbackStatus=429;await page.locator('.zi-feedback-send').click();await feedbackNotice().filter({hasText:'频繁'}).waitFor();
  assert.equal(await page.locator('#zi-feedback-dislike').inputValue(),'正文太窄');
  await page.setViewportSize({width:1440,height:1000});
  if(process.env.SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,'feedback-desktop.png')});
 });
 await check('feedback sends once, uses worker-owned version and clears only after confirmation',async()=>{
  feedbackStatus=200;let release;feedbackDelay=new Promise(resolve=>release=resolve);
  const before=feedbackCalls.length;await page.locator('.zi-feedback-send').click();
  await page.waitForFunction(()=>document.querySelector('.zi-feedback-send').disabled);
  assert.equal(await page.locator('#zi-feedback-title').isDisabled(),true);
  await page.locator('#zi-feedback form').dispatchEvent('submit');
  await page.waitForTimeout(150);assert.equal(feedbackCalls.length,before+1);
  release();feedbackDelay=null;await feedbackNotice().filter({hasText:'反馈已发送'}).waitFor();
  const sent=feedbackCalls.at(-1);assert.deepEqual(Object.keys(sent).sort(),['dislike','screenshot','title','version','wanted']);
  assert.equal(sent.version,'0.2.3');assert.equal(sent.screenshot.type,'image/png');
  assert.equal(await page.locator('#zi-feedback-title').inputValue(),'');assert.equal(await page.locator('.zi-feedback-preview').isVisible(),false);
  if(process.env.FEEDBACK_TEST_BASE){
   const response=await fetch(process.env.FEEDBACK_TEST_BASE+'/__test/outbox');const messages=await response.json();
   assert(messages.some(item=>item.subject.includes('受控反馈标题')&&item.attachments===1));
  }
  await page.getByRole('button',{name:'关闭反馈',exact:true}).click();
 });
 await check('column feedback accepts a text-only suggestion without account or URL data',async()=>{
  await go('https://zhuanlan.zhihu.com/p/123');await openFeedback();
  await page.locator('#zi-feedback-title').fill('纯文字建议');await page.locator('#zi-feedback-wanted').fill('希望允许更宽正文');
  await page.locator('.zi-feedback-send').click();await feedbackNotice().filter({hasText:'反馈已发送'}).waitFor();
  const sent=feedbackCalls.at(-1);assert.equal(sent.screenshot,null);assert.equal(sent.dislike,'');assert.equal(sent.wanted,'希望允许更宽正文');
  if(process.env.FEEDBACK_TEST_BASE){const messages=await (await fetch(process.env.FEEDBACK_TEST_BASE+'/__test/outbox')).json();assert(messages.some(item=>item.subject.includes('纯文字建议')&&item.attachments===0))}
  await page.getByRole('button',{name:'关闭反馈',exact:true}).click();await go('/follow');
 });
 await check('feedback clears on SPA navigation and pause; remains available without native extras',async()=>{
  await openFeedback();await page.locator('#zi-feedback-title').fill('临时草稿');
  await page.evaluate(()=>history.pushState({},'','/settings'));await page.locator('#zi-feedback[open]').waitFor({state:'hidden'});
  await openFeedback();assert.equal(await page.locator('#zi-feedback-title').inputValue(),'');
  await page.locator('#zi-feedback-title').fill('离开清除');
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  await page.locator('#zi-feedback[open]').waitFor({state:'hidden'});
  await openFeedback();assert.equal(await page.locator('#zi-feedback-title').inputValue(),'');
  await page.locator('#zi-feedback-title').fill('暂停清除');await setEnabled(false);await page.locator('#zhihu-intent-ui').waitFor({state:'detached'});
  await setEnabled(true);await active();await openFeedback();assert.equal(await page.locator('#zi-feedback-title').inputValue(),'');
  await page.getByRole('button',{name:'关闭反馈',exact:true}).click();
  await page.evaluate(()=>document.querySelectorAll('.AppHeader-notifications,.AppHeader-messages,.AppHeader-creator,.SearchBar-askButton').forEach(n=>n.remove()));
  await page.waitForFunction(()=>document.documentElement.hasAttribute('data-zi-no-extras'));
  await openFeedback();await page.keyboard.press('Escape');await go('/follow');
 });
 await check('explicit recommendations survive refresh, read and history back',async()=>{
  await side('recommend');await page.waitForURL('**/?zhihu_intent=recommend');await active();assert.equal(await type(),'recommend');
  await page.reload();await active();assert.equal(await page.locator('#organic').isVisible(),true);
  await page.locator('#read').click();await page.waitForURL('**/question/123/answer/456');await active();
  await page.goBack();await active();assert.equal(await type(),'recommend');
 });
 await check('independent home in same or new tab never inherits recommendation permission',async()=>{
  await go('/');assert.equal(await type(),'home');
  const next=await context.newPage();await next.goto('https://www.zhihu.com/');await next.locator('.zi-home-search').waitFor();assert.equal(await next.locator('#organic').isVisible(),false);await next.close();
 });
 await check('custom and native Logo return to the search home',async()=>{
  await go('/follow');await page.locator('.zi-header .zi-logo').click();await page.waitForURL('https://www.zhihu.com/');await active();assert.equal(await type(),'home');
  await go('/follow');await page.locator('.AppHeader-logo').dispatchEvent('click');await page.waitForURL('https://www.zhihu.com/');await active();assert.equal(await type(),'home');
 });
 await check('native recommend links retain explicit intent in a new tab',async()=>{
  await go('/follow');await page.locator('#native-recommend').evaluate(a=>a.target='_blank');const opened=context.waitForEvent('page');await page.locator('#native-recommend').click();
  const next=await opened;await next.waitForURL('**/?zhihu_intent=recommend');await next.locator('#zi-menu').waitFor();assert.equal(await next.locator('#organic').isVisible(),true);await next.close();
 });
 await check('SPA home toggles content without deleting it; canonicalized recommendation stays marked',async()=>{
  await page.evaluate(()=>history.pushState({},'','/'));await page.waitForFunction(()=>document.documentElement.dataset.ziPage==='home');assert.equal(await page.locator('#organic').isVisible(),false);
  await page.evaluate(()=>history.pushState({},'','/follow'));await page.waitForFunction(()=>document.documentElement.dataset.ziPage==='follow');assert.equal(await page.locator('#organic').isVisible(),true);
  await go('/?zhihu_intent=recommend');await page.evaluate(()=>history.replaceState(history.state,'','/'));await page.waitForURL('**/?zhihu_intent=recommend');
 });
 await check('dynamic distraction is hidden without deleting prose or native search suggestions',async()=>{
  await go('/follow');await page.evaluate(()=>{let n=document.createElement('article');n.className='TopstoryItem';n.id='dynamic-ad';n.innerHTML='<div class="AdvertCard">广告</div>';document.querySelector('main').append(n)});
  for(const s of ['#advert','#dynamic-ad','#hot-group','.AppHeader-Tabs','.Topstory-rightContainer'])assert.equal(await page.locator(s).isVisible(),false,s);
  assert.equal(await page.locator('#organic .RichContent-inner').isVisible(),true);assert.equal(await page.locator('#suggest-group').isVisible(),true);
 });
 await check('home search preserves encoded queries and native result filters, read and back',async()=>{
  await go('/');await page.locator('.zi-home-search input[type="search"]').fill('机器学习 & a+b');await page.locator('.zi-home-search button').click();await page.waitForURL('**/search?**');await active();
  assert.equal(new URL(page.url()).searchParams.get('q'),'机器学习 & a+b');assert.equal(await page.locator('#filters').isVisible(),true);
  assert.equal(await page.locator('.zi-compact-search input[type="search"]').inputValue(),'机器学习 & a+b');
  await page.locator('#read').click();await page.waitForURL('**/question/123/answer/456');await active();await page.goBack();await active();assert.equal(await type(),'search');
 });
 await check('reading retains author, prose, comments, actions and native dialog over shell',async()=>{
  await go('/question/123/answer/456');for(const s of ['#article','#author','#vote','#favorite','#comment','#comments'])assert.equal(await page.locator(s).isVisible(),true,s);
  assert.equal(await page.locator('.Question-sideColumn').isVisible(),false);
  await page.locator('#favorite').click();await page.getByRole('dialog').waitFor();await page.getByRole('dialog').getByRole('button',{name:'关闭'}).click();
 });
 await check('collections resolves on explicit click and rechecks current account each time',async()=>{
  assert.equal(meCalls,0);await side('collections');await page.waitForURL('**/people/test-user/collections');await active();assert.equal(await type(),'collections');
  await page.locator('#folder').click();await page.waitForURL('**/collection/123');await active();
  meBody={url_token:'changed-account'};await side('collections');await page.waitForURL('**/people/changed-account/collections');await active();
 });
 await check('column-domain collection jump needs no cross-origin fetch; top search also works',async()=>{
  await go('https://zhuanlan.zhihu.com/p/123');await page.locator('.zi-compact-search input[type="search"]').fill('专栏检索');await page.locator('.zi-compact-search button').click();await page.waitForURL('**/search?**');await active();assert.equal(new URL(page.url()).searchParams.get('q'),'专栏检索');
  await go('https://zhuanlan.zhihu.com/p/123');await side('collections');await page.waitForURL('**/people/changed-account/collections');await active();
 });
 await check('account lookup handles login, blocked and invalid responses without guessing',async()=>{
  for(const [code,body,text] of [[401,{},'请先'],[403,{},'暂时无法'],[200,{url_token:'../bad'},'暂时无法']]){
   meStatus=code;meBody=body;await side('collections');await page.getByRole('status').filter({hasText:text}).waitFor();assert.match(page.url(),/changed-account/);
  }meStatus=200;meBody={url_token:'test-user'};
 });
 await check('desktop sidebar shifts the reading column rather than covering it',async()=>{
  await go('/follow');const before=await page.locator('main').boundingBox();await menu();const after=await page.locator('main').boundingBox();assert(after.x>before.x);assert(after.x>=240);assert(after.x+after.width<=1440);
 });
 await check('narrow drawer overlay, focus trap, Escape and outside close work',async()=>{
  await page.setViewportSize({width:390,height:844});await menu();await page.locator('[data-zi="recommend"]').focus();await page.keyboard.press('Tab');assert.equal(await page.locator('#zi-menu').evaluate(n=>n===document.activeElement),true);
  await page.locator('.zi-backdrop').click({position:{x:350,y:300}});assert.equal(await page.locator('#zi-menu').getAttribute('aria-expanded'),'false');
  const box=await page.locator('.zi-compact-search').boundingBox();assert(box.x>=0&&box.x+box.width<=390);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.setViewportSize({width:1440,height:1000});
 });
 await check('pause fully restores native page, attributes, header controls and original links',async()=>{
  await go('/');await page.locator('.AppHeader-logo').dispatchEvent('contextmenu');
  await setEnabled(false);await page.locator('#zhihu-intent-ui').waitFor({state:'detached'});
  for(const s of ['#organic','#advert','#hot-group','.AppHeader-notifications','.AppHeader-Tabs'])assert.equal(await page.locator(s).isVisible(),true,s);
  assert.equal(await page.locator('.AppHeader-logo').getAttribute('href'),'/');assert.equal(await page.locator('[data-zi-account],[data-zi-extra],[data-zi-home-content],[data-zi-hide]').count(),0);
  await page.reload();assert.equal(await page.locator('#zhihu-intent-ui').count(),0);assert.equal((await worker.evaluate(()=>chrome.storage.local.get('enabled'))).enabled,false);
 });
 await check('popup resumes an open homepage without navigation and updates other tabs',async()=>{
  const next=await context.newPage();await next.goto('https://www.zhihu.com/follow');
  const popup=await context.newPage();await popup.goto(`chrome-extension://${id}/popup.html`);await popup.locator('#enabled:not([disabled])').waitFor();assert.equal(await popup.locator('#enabled').isChecked(),false);await popup.locator('#enabled').check();
  await active();assert.equal(await type(),'home');assert.equal(page.url(),'https://www.zhihu.com/');await next.locator('#zi-menu').waitFor();await next.close();await popup.close();
 });
 await check('pausing blocks in-flight account lookup navigation',async()=>{
  let release;delayedMe=new Promise(resolve=>release=resolve);const before=meCalls;const started=page.waitForRequest('**/api/v4/me');await side('collections');await started;
  assert(meCalls>before);await setEnabled(false);await page.locator('#zhihu-intent-ui').waitFor({state:'detached'});release();delayedMe=null;await page.waitForLoadState('networkidle');assert.equal(new URL(page.url()).pathname,'/');await setEnabled(true);await active();
 });
 await check('SPA body replacement remounts shell and preserves new native content',async()=>{
  await go('/follow');await page.evaluate(()=>document.body.innerHTML='<main><p id="replacement">SPA 原生内容</p></main>');await active();assert.equal(await page.locator('#replacement').isVisible(),true);
 });
 await check('profile collection shell becomes a single column without hiding collection actions',async()=>{
  await go('/people/test-user/collections');
  await page.evaluate(()=>{document.querySelector('main').innerHTML='<section class="ProfileHeader">个人头图</section><div class="Profile-main"><section class="Profile-mainColumn"><nav class="ProfileMain-tabs">动态 回答 收藏</nav><h1>我的收藏</h1><button id="collection-action">管理收藏夹</button></section><aside class="Profile-sideColumn">个人侧栏</aside></div>'});
  assert.equal(await page.locator('.Profile-sideColumn').isVisible(),false);assert.equal(await page.locator('.ProfileHeader').isVisible(),false);assert.equal(await page.locator('#collection-action').isVisible(),true);
  assert.equal(await page.locator('.ProfileMain-tabs').isVisible(),false);
 });
 await check('unknown routes retain native content layout; unknown header keeps account access',async()=>{
  await go('/settings');assert.equal(await type(),'native');assert.equal(await page.locator('.Topstory-rightContainer').isVisible(),true);
  await page.locator('.AppHeader-profile').evaluate(n=>n.className='unknown-account');
  await page.evaluate(()=>document.querySelector('.AppHeader').append(document.createElement('span')));
  await page.waitForFunction(()=>document.documentElement.hasAttribute('data-zi-header-fallback'));
  assert.equal(await page.getByRole('button',{name:'知乎账号',exact:true}).isVisible(),true);
  assert.equal(await page.locator('[data-zi-native-header]').count(),0);
  await setEnabled(false);await page.locator('#zhihu-intent-ui').waitFor({state:'detached'});
  assert.equal(await page.locator('[data-zi-account],[data-zi-extra],[data-zi-native-header]').count(),0);
  await setEnabled(true);await active();
 });
 await check('no page errors or requests outside Zhihu and the fixed feedback endpoint',async()=>{assert.deepEqual(errors,[]);assert(requests.every(x=>x===feedbackURL||['www.zhihu.com','zhuanlan.zhihu.com'].includes(new URL(x).hostname)))});
 if(process.env.SCREENSHOT_DIR){
  const dir=process.env.SCREENSHOT_DIR;await fs.mkdir(dir,{recursive:true});
  for(const [name,url,open] of [['首页-收起','/',false],['首页-展开','/',true],['关注列表','/follow',true],['阅读页','/question/123/answer/456',false]]){
   await go(url);if(open)await menu();
   await page.addStyleTag({content:'.SearchBar-menu { display:none !important; }'});
   await page.evaluate(()=>{const note=document.createElement('div');note.textContent='受控布局预览 · 非真实知乎页面';note.style='position:fixed;bottom:12px;right:18px;font:11px system-ui;color:#aaa;z-index:9999';document.body.append(note)});
   await page.screenshot({path:path.join(dir,name+'.png'),fullPage:false});
  }
 }
 console.log(JSON.stringify({chrome:context.browser().version(),checks:results.length,fixtureOnly:true},null,2));
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await context?.close();if(profile)await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200})});
