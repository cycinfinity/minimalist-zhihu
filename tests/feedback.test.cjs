const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const payload = () => ({title:'标题', dislike:'细节', wanted:'', screenshot:null});
const sender = () => ({id:'test-extension', tab:{id:1}, frameId:0, url:'https://www.zhihu.com/follow'});
function worker(fetchImpl) {
  let listener;
  const calls = [];
  const context = vm.createContext({URL, AbortSignal, console, fetch:async (...args) => {
    calls.push(args); return fetchImpl(...args);
  }, chrome:{runtime:{
    id:'test-extension', getManifest:()=>({version:'0.2.3'}),
    onMessage:{addListener:fn=>listener=fn},
    onInstalled:{addListener(){}}, onStartup:{addListener(){}}
  }, storage:{onChanged:{addListener(){}}}}});
  context.importScripts = file => vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension',file),'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension/background.js'),'utf8'), context);
  return {calls, send:(value=payload(), source=sender())=>new Promise(resolve => listener({type:'zi-feedback',payload:value},source,resolve))};
}
const accepted = () => ({ok:true,json:async()=>({feedback_id:'a'.repeat(32)})});

test('worker sends only to fixed HTTPS endpoint without cookies or referrer, and owns version', async () => {
  const w = worker(accepted);
  assert.equal((await w.send()).ok,true);
  const [url, request] = w.calls[0];
  assert.equal(url,'https://cycweb-bootcamp.cc/forum/api/extension-feedback');
  assert.equal(request.credentials,'omit'); assert.equal(request.redirect,'error');
  assert.equal(request.referrerPolicy,'no-referrer');
  assert.deepEqual(JSON.parse(request.body),{...payload(),version:'0.2.3'});
});

test('worker rejects untrusted source, subframes, arbitrary URL and extra payload fields', async () => {
  const w = worker(accepted);
  for (const source of [
    {...sender(),id:'other'}, {...sender(),tab:undefined}, {...sender(),frameId:1},
    {...sender(),url:'http://www.zhihu.com/'}, {...sender(),url:'https://www.zhihu.com.evil.test/'},
    {...sender(),url:'chrome-extension://test-extension/popup.html'},
  ]) assert.equal((await w.send(payload(),source)).ok,false);
  for (const data of [null,{}, {...payload(),url:'https://evil.test'}, {...payload(),version:'fake'},
    {...payload(),title:'x'.repeat(101)}, {...payload(),title:'x\ninjected'},
    {...payload(),dislike:''}, {...payload(),screenshot:{type:'image/png',data:'!bad'}},
    {...payload(),screenshot:{type:'image/png',data:'A'.repeat(4*1024*1024+4)}},
  ]) assert.equal((await w.send(data)).ok,false);
  assert.equal(w.calls.length,0);
});

test('column domain is allowed and rejected HTTP statuses produce useful messages', async () => {
  const w = worker(accepted);
  assert.equal((await w.send(payload(),{...sender(),url:'https://zhuanlan.zhihu.com/p/123'})).ok,true);
  for (const [status, text] of [[400,'格式'],[413,'过大'],[429,'频繁'],[503,'配置'],[502,'重试']]) {
    const failed = worker(()=>({ok:false,status,json:async()=>({error:{message:'untrusted server text'}})}));
    const result = await failed.send();
    assert.equal(result.ok,false);assert(result.message.includes(text));assert(!result.message.includes('untrusted'));
  }
});

test('network failure and malformed success never report success or retry automatically', async () => {
  for (const fetch of [()=>{throw new TypeError('network')}, ()=>({ok:true,json:async()=>({})}), ()=>({ok:true,json:async()=>{throw Error('bad JSON')}})]) {
    const w = worker(fetch);
    const result = await w.send();
    assert.equal(result.ok,false);assert(result.message.includes('保留'));
    assert.equal(w.calls.length,1);
  }
});
