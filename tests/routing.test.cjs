const {test}=require('node:test');
const assert=require('node:assert/strict');
const R=require('../extension/routing.js');
for(const [path,type] of [
 ['/', 'home'],['/?utm_source=test','home'],['/index','home'],['/?zhihu_intent=other','home'],
 ['/?zhihu_intent=recommend','recommend'],['/follow','follow'],['/search?q=test','search'],
 ['/people/me/collections','collections'],['/collection/123','collections'],
 ['/question/123','reading'],['/question/123/answer/456','reading'],
 ['/signin','native'],['/creator','native'],['/settings','native'],['/people/author','native'],['/hot','native']
]) test(`${path} → ${type}`,()=>assert.equal(R.pageType('https://www.zhihu.com'+path),type));
test('column article is reading',()=>assert.equal(R.pageType('https://zhuanlan.zhihu.com/p/123'),'reading'));
test('column editor remains native',()=>assert.equal(R.pageType('https://zhuanlan.zhihu.com/write'),'native'));
test('entry state tolerates URL canonicalization',()=>assert.equal(R.pageType(R.HOME+'/',{[R.STATE]:true}),'recommend'));
test('entry state never changes another route',()=>assert.equal(R.pageType(R.HOME+'/follow',{[R.STATE]:true}),'follow'));
test('new home has no permission from other entries',()=>assert.equal(R.pageType(R.HOME+'/',{}),'home'));
