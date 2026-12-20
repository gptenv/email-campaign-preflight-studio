import {parseDocument} from 'htmlparser2';
import {getElementsByTagName, textContent} from 'domutils';

const tokens = /\{\{[^{}\n]{1,100}\}\}|\*\|[^|\n]{1,100}\|\*|\$\{[^{}\n]{1,100}\}/g;
const unique = xs => [...new Set(xs)];
const string = (v, label, limit=96000) => {
  if(typeof v!=='string'||new TextEncoder().encode(v).length>limit)throw Error(label+' must be a string within '+limit+' bytes');
  return v;
};
const elements=(doc,name)=>getElementsByTagName(name,doc.children,true);
const webUrl=s=>{try{const u=new URL(s);return ['https:','http:'].includes(u.protocol)?u:null}catch{return null}};
const isUnsubscribe=s=>/unsubscribe|opt[-_]?out|preferences/i.test(s);
const canonical=u=>{const c=new URL(u);c.hash='';for(const k of [...c.searchParams.keys()])if(/^utm_/i.test(k))c.searchParams.delete(k);c.searchParams.sort();return c.toString()};
export function inspect(c){
  if(!c||typeof c!=='object'||Array.isArray(c))throw Error('Campaign must be an object');
  const html=string(c.html,'html'),plain=string(c.text??'','text'),subject=string(c.subject??'','subject',1000);
  const name=string(c.name??'campaign','name',200);
  const doc=parseDocument(html),issues=[],links=[],assets=[];
  const add=(code,severity,detail)=>issues.push({code,severity,detail});
  if(!subject.trim())add('missing_subject','warning','Subject is empty');
  if(!plain.trim())add('missing_plaintext','warning','Plain text alternative is empty');
  const unresolved=unique((html+'\n'+plain+'\n'+subject).match(tokens)||[]);
  for(const t of unresolved)add('unresolved_variable','error',t);
  for(const a of elements(doc,'a')){
    const href=a.attribs?.href?.trim()??'',label=textContent(a).trim().slice(0,160),u=webUrl(href);
    if(!href||href==='#'){add('empty_link','error',label||'Unlabelled link');continue}
    if(!u){if(!/^(mailto:|tel:|#)/i.test(href))add('invalid_link','error',href.slice(0,200));continue}
    const unsubscribe=isUnsubscribe(href+' '+label);
    if(u.protocol==='http:')add('insecure_link','warning',href);
    if(!label&&!elements(a,'img').length)add('empty_link_label','warning',href);
    const utm=Object.fromEntries([...u.searchParams].filter(([k])=>/^utm_/i.test(k)));
    for(const k of unique([...u.searchParams.keys()]))if(u.searchParams.getAll(k).length>1)add('duplicate_query_parameter','warning',k+' on '+href);
    if(!unsubscribe){
      const required=c.requiredUtm??['utm_source','utm_medium','utm_campaign'];
      if(!Array.isArray(required)||required.length>20||required.some(k=>typeof k!=='string'||!/^utm_[a-z_]+$/.test(k)))throw Error('requiredUtm must contain up to 20 UTM names');
      for(const k of required)if(!u.searchParams.get(k))add('missing_utm','warning',k+' on '+href);
      if(plain&&!plain.includes(href))add('link_absent_from_text','info',href);
    }
    links.push({href,label,unsubscribe,canonical:canonical(u),utm});
  }
  if(!links.some(l=>l.unsubscribe))add('unsubscribe_not_identified','warning','No recognizable unsubscribe link in supplied HTML');
  for(const img of elements(doc,'img')){
    const a=img.attribs??{},src=a.src??'';
    if(!('alt' in a))add('missing_alt','warning',src||'Image without source');
    if(!src)add('missing_image_source','error','Image without src');
    if(/^http:/i.test(src))add('insecure_image','warning',src);
    assets.push({src,alt:a.alt??null});
  }
  for(const tag of ['script','form','iframe'])if(elements(doc,tag).length)add('email_client_support','warning',tag+' element present');
  return {name,subject,summary:{links:links.length,images:assets.length,errors:issues.filter(i=>i.severity==='error').length,warnings:issues.filter(i=>i.severity==='warning').length},issues,links,assets,unresolved};
}
export function compare(campaigns){
  if(!Array.isArray(campaigns)||campaigns.length<2||campaigns.length>20)throw Error('Provide 2 to 20 campaigns');
  const reports=campaigns.map(inspect),base=reports[0];
  const key=l=>l.canonical;
  const baseline=new Set(base.links.filter(l=>!l.unsubscribe).map(key));
  const differences=reports.slice(1).map(r=>{
    const current=new Set(r.links.filter(l=>!l.unsubscribe).map(key));
    const trackingChanges=[];
    for(const l of r.links.filter(l=>!l.unsubscribe)){
      const b=base.links.find(x=>key(x)===key(l));
      if(b&&JSON.stringify(Object.entries(b.utm).sort())!==JSON.stringify(Object.entries(l.utm).sort()))trackingChanges.push({destination:key(l),before:b.utm,after:l.utm});
    }
    return {name:r.name,missing:[...baseline].filter(x=>!current.has(x)),added:[...current].filter(x=>!baseline.has(x)),trackingChanges};
  });
  return {baseline:base.name,differences};
}
export function planUtm(c,params){
  if(!params||typeof params!=='object'||Array.isArray(params))throw Error('params must be an object');
  const entries=Object.entries(params);
  if(entries.length>10||entries.some(([k,v])=>!/^utm_[a-z_]+$/.test(k)||typeof v!=='string'||v.length>200))throw Error('Invalid UTM parameters');
  return inspect(c).links.filter(l=>!l.unsubscribe).map(l=>{
    const u=new URL(l.href);
    for(const [k,v] of entries)if(!u.searchParams.has(k))u.searchParams.set(k,v);
    return {original:l.href,suggested:u.toString()};
  });
}
export function report(input,max=20){
  if(!input||!Array.isArray(input.campaigns)||input.campaigns.length<1||input.campaigns.length>max)throw Error('Provide 1 to '+max+' campaigns');
  const reports=input.campaigns.map(inspect);
  return {campaigns:reports,comparison:reports.length>1?compare(input.campaigns):null,limitations:['Checks supplied content only.','No live URL, deliverability, legal compliance or client rendering verification.']};
}
