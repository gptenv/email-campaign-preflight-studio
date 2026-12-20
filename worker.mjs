import {Hono} from 'hono';
import {HTTPFacilitatorClient} from '@x402/core/server';
import {paymentMiddleware,x402ResourceServer} from '@x402/hono';
import {ExactEvmScheme} from '@x402/evm/exact/server';
import {inspect,compare,planUtm,report} from './core.mjs';
const wallet='0x8CDcbCAC0453b1e94aFf0DDB552d409fea6b7F9F';
const json=(v,status=200)=>Response.json(v,{status,headers:{'cache-control':'no-store'}});
const server=new x402ResourceServer(new HTTPFacilitatorClient({url:'https://facilitator.payai.network'})).register('eip155:8453',new ExactEvmScheme());
const paid=new Hono();
paid.onError(()=>json({error:'Payment service unavailable'},503));
paid.use('/v1/campaign-report',paymentMiddleware({'POST /v1/campaign-report':{accepts:{scheme:'exact',network:'eip155:8453',price:'$3.00',payTo:wallet},description:'Email campaign preflight report',mimeType:'application/json'}},server));
paid.post('/v1/campaign-report',c=>c.json(report(c.env.input)));

const str={type:'string'},obj=(properties,required=[])=>({type:'object',properties,required});
const campaign=obj({name:str,subject:str,html:str,text:str,requiredUtm:{type:'array',items:str}},['html']);
const campaigns={type:'array',items:campaign,maxItems:20};
const tools=[
 ['inspect_campaign','Inspect supplied email HTML, text, links, assets and variables.',obj({campaign},['campaign'])],
 ['audit_links','Return link and tracking issues for a campaign.',obj({campaign},['campaign'])],
 ['check_personalization','Find unresolved personalization tokens.',obj({campaign},['campaign'])],
 ['audit_assets','Review image alt text and source warnings.',obj({campaign},['campaign'])],
 ['compare_variants','Compare up to two supplied variants on the free tier.',obj({campaigns},['campaigns'])],
 ['plan_utm','Suggest missing UTM parameters without changing existing values.',obj({campaign,params:{type:'object',additionalProperties:str}},['campaign','params'])],
 ['preview_report','Generate a free report for up to two campaigns.',obj({campaigns},['campaigns'])],
 ['purchase_options','Describe paid batch reports and payment methods.',obj({})]
].map(([name,description,inputSchema])=>({name,description,inputSchema}));
const options=origin=>({priceUsd:3,report:origin+'/v1/campaign-report',checkout:origin+'/v1/checkout',network:'eip155:8453',asset:'USDC',payTo:wallet,manual:{bitcoin:'bc1q7x4n86m5u8lkekzlqjwqnx2fdjdzm0elgwuud5',evm:wallet,interac:'jeremy@jeremycarter.ca',paypal:'jeremy@jeremycarter.ca'},manualTerms:'Arrange delivery manually.'});

function call(name,a,origin){
 if(name==='purchase_options')return options(origin);
 switch(name){
 case 'inspect_campaign':return inspect(a.campaign);
 case 'audit_links':{const r=inspect(a.campaign);return {links:r.links,issues:r.issues.filter(i=>/link|utm|query|unsubscribe/.test(i.code))}}
 case 'check_personalization':return {unresolved:inspect(a.campaign).unresolved};
 case 'audit_assets':{const r=inspect(a.campaign);return {assets:r.assets,issues:r.issues.filter(i=>/image|alt|client_support/.test(i.code))}}
 case 'compare_variants':if(!Array.isArray(a.campaigns)||a.campaigns.length>2)throw Error('Free tools support up to two campaigns');return compare(a.campaigns);
 case 'plan_utm':return planUtm(a.campaign,a.params);
 case 'preview_report':return report(a,2);
 default:throw Error('Unknown tool');
 }}
async function mcp(m,origin){
 if(!m||m.jsonrpc!=='2.0'||typeof m.method!=='string')return json({jsonrpc:'2.0',id:m?.id??null,error:{code:-32600,message:'Invalid request'}});
 if(m.id===undefined)return new Response(null,{status:202});
 const reply=result=>json({jsonrpc:'2.0',id:m.id,result});
 if(m.method==='initialize')return reply({protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'email-campaign-preflight-studio',version:'1.0.0'}});
 if(m.method==='ping')return reply({});
 if(m.method==='tools/list')return reply({tools});
 if(m.method==='tools/call')try{return reply({content:[{type:'text',text:JSON.stringify(await call(m.params?.name,m.params?.arguments||{},origin))}]})}catch(e){return reply({isError:true,content:[{type:'text',text:e.message}]})}
 return json({jsonrpc:'2.0',id:m.id,error:{code:-32601,message:'Method not found'}});
}
async function body(req){const reader=req.body?.getReader();if(!reader)throw Error('Body required');let n=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>262144){await reader.cancel();throw Error('Body exceeds 256 KiB')}parts.push(value)}const b=new Uint8Array(n);let i=0;for(const p of parts){b.set(p,i);i+=p.length}return JSON.parse(new TextDecoder().decode(b))}
async function hash(v){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))),b=>b.toString(16).padStart(2,'0')).join('')}
function quote(u){const q={x402Version:2,error:'Payment required',resource:{url:u.origin+u.pathname,description:'Email campaign preflight report',mimeType:'application/json'},accepts:[{scheme:'exact',network:'eip155:8453',amount:'3000000',asset:'0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',payTo:wallet,maxTimeoutSeconds:300,extra:{name:'USD Coin',version:'2'}}]};return Response.json(q,{status:402,headers:{'payment-required':btoa(JSON.stringify(q)),'cache-control':'no-store'}})}
async function stripe(path,input,req,env,origin){
 if(!env.STUDIO_STRIPE_SECRET_KEY)return json({error:'Stripe checkout not configured'},503);
 report(input);const fingerprint=await hash(input),headers={authorization:'Bearer '+env.STUDIO_STRIPE_SECRET_KEY};
 if(path==='/v1/checkout'){const body=new URLSearchParams({mode:'payment',success_url:origin+'/payments?session_id={CHECKOUT_SESSION_ID}',cancel_url:origin+'/payments','line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':'300','line_items[0][price_data][product_data][name]':'Email campaign preflight report','line_items[0][quantity]':'1','metadata[product]':'email-campaign-preflight-studio','metadata[request_hash]':fingerprint});
 const r=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers,body});const s=await r.json();return r.ok&&s.url?json({checkoutUrl:s.url,sessionId:s.id}):json({error:'Checkout failed'},502)}
 const id=req.headers.get('stripe-checkout-session');if(!/^cs_[A-Za-z0-9_]+$/.test(id||''))return json({error:'Session required'},400);
 const r=await fetch('https://api.stripe.com/v1/checkout/sessions/'+encodeURIComponent(id),{headers}),s=await r.json();
 if(!r.ok||s.payment_status!=='paid'||s.amount_total!==300||s.currency!=='usd'||s.metadata?.product!=='email-campaign-preflight-studio'||s.metadata?.request_hash!==fingerprint)return json({error:'Payment does not match request'},402);
 return json(report(input));
}

const sample={campaigns:[{name:'Launch EN',subject:'Introducing the collection',html:'<h1>New collection</h1><a href="https://example.com/shop?utm_source=newsletter&amp;utm_medium=email&amp;utm_campaign=launch">Shop</a><img src="https://example.com/banner.png" alt="Collection"><a href="https://example.com/unsubscribe">Unsubscribe</a>',text:'Shop https://example.com/shop?utm_source=newsletter&utm_medium=email&utm_campaign=launch'}]};
const page=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Email Campaign Preflight Studio</title><style>body{font:16px system-ui;background:#12192a;color:#f2f5ff;margin:0}main{max-width:900px;margin:auto;padding:32px}h1{font-size:clamp(34px,6vw,60px);letter-spacing:-.05em}p{line-height:1.6;color:#c1d1e4}textarea,pre{box-sizing:border-box;width:100%;background:#202c42;color:inherit;border:1px solid #48607c;padding:16px;border-radius:10px;overflow:auto}button{background:#b1baff;border:0;border-radius:8px;padding:12px 18px;font:inherit;cursor:pointer}a{color:#b1baff}</style><main><p>EMAIL CAMPAIGN PREFLIGHT STUDIO</p><h1>Review campaign variants before launch</h1><p>Inspect supplied HTML and text for broken markup signals, tracking gaps and unresolved variables. Free previews support two campaigns.</p><textarea id="input" rows="20">${JSON.stringify(sample,null,2)}</textarea><p><button id="run">Run preview</button></p><pre id="out">Ready.</pre><p><a href="/payments">Payment and MCP options</a></p></main><script>document.querySelector('#run').onclick=async()=>{const o=document.querySelector('#out');try{const r=await fetch('/v1/preview',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(JSON.parse(document.querySelector('#input').value))});o.textContent=JSON.stringify(await r.json(),null,2)}catch(e){o.textContent=e.message}};</script></html>`;
export default {async fetch(req,env={}){const u=new URL(req.url),p=u.pathname;
 if(p==='/'&&req.method==='GET')return new Response(page,{headers:{'content-type':'text/html; charset=utf-8'}});
 if(p==='/payments'&&req.method==='GET')return json(options(u.origin));
 if(req.method!=='POST'||!['/mcp','/v1/preview','/v1/campaign-report','/v1/checkout','/v1/stripe-report'].includes(p))return json({error:'Not found'},404);
 let input;try{input=await body(req)}catch(e){return json({error:e.message},400)}
 try{if(p==='/mcp')return await mcp(input,u.origin);
 if(p==='/v1/preview')return json(report(input,2));
 if(p==='/v1/checkout'||p==='/v1/stripe-report')return await stripe(p,input,req,env,u.origin);
 report(input);if(!req.headers.has('payment-signature'))return quote(u);
 const r=await paid.fetch(req,{input});if(r.status===402&&r.headers.has('payment-required')){const h=new Headers(r.headers);h.set('content-type','application/json');return new Response(atob(h.get('payment-required')),{status:402,headers:h})}return r;
 }catch(e){return json({error:e.message},400)}
}};
