import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect,compare,planUtm,report} from './core.mjs';
import worker from './worker.mjs';
const c={name:'EN',subject:'Hello',html:'<a href="https://example.com/shop?utm_source=email&amp;utm_medium=email&amp;utm_campaign=launch">Shop</a><img src="https://example.com/a.png" alt="Product"><a href="https://example.com/unsubscribe">Unsubscribe</a>',text:'https://example.com/shop?utm_source=email&utm_medium=email&utm_campaign=launch'};
test('inspect supplied markup and tracking',()=>{
 const r=inspect(c);assert.equal(r.summary.errors,0);assert.equal(r.summary.warnings,0);assert.equal(r.links.length,2);assert.equal(r.assets[0].alt,'Product');
});
test('detect unresolved tokens and unsafe links',()=>{
 const r=inspect({html:'<a href="javascript:alert(1)">{{first}}</a><img src="http://example.com/a">',subject:'Hi *|NAME|*'});
 for(const code of ['unresolved_variable','invalid_link','missing_alt','insecure_image','unsubscribe_not_identified'])assert.ok(r.issues.some(i=>i.code===code),code);
});
test('compare destinations and tracking',()=>{
 const b={...c,name:'FR',html:c.html.replace('utm_campaign=launch','utm_campaign=fr').replace('example.com/a.png','example.com/b.png')};
 const r=compare([c,b]);assert.equal(r.differences[0].trackingChanges.length,1);assert.deepEqual(r.differences[0].missing,[]);
 assert.equal(compare([c,{...c,html:'<a href="https://example.com/other">Other</a>'}]).differences[0].missing.length,1);
});
test('UTM suggestions preserve existing values and exclude unsubscribe',()=>{
 const r=planUtm(c,{utm_campaign:'other',utm_content:'hero'});assert.equal(r.length,1);assert.match(r[0].suggested,/utm_campaign=launch/);assert.match(r[0].suggested,/utm_content=hero/);
});
test('bound free reports and reject malformed input',()=>{
 assert.throws(()=>report({campaigns:[c,c,c]},2));assert.throws(()=>inspect({html:42}));assert.throws(()=>planUtm(c,{bad:'x'}));
});
const request=(path,data,headers={})=>worker.fetch(new Request('https://example.test'+path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(data)}),{});
test('MCP discovery and tool invocation',async()=>{
 let r=await request('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'});assert.equal((await r.json()).result.tools.length,8);
 r=await request('/mcp',{jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'inspect_campaign',arguments:{campaign:c}}});
 assert.equal(JSON.parse((await r.json()).result.content[0].text).summary.errors,0);
});
test('preview, payment challenge and unconfigured checkout',async()=>{
 let r=await request('/v1/preview',{campaigns:[c]});assert.equal(r.status,200);
 r=await request('/v1/campaign-report',{campaigns:[c]});assert.equal(r.status,402);assert.ok(r.headers.get('payment-required'));
 r=await request('/v1/checkout',{campaigns:[c]});assert.equal(r.status,503);
});
