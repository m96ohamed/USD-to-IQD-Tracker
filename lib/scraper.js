'use strict';
const { readSnapshot, writeSnapshot } = require('./storage');
const CHANNELS = [
  { id: 'dollariraqi', label: 'بورصة الكفاح والحارثية (@dollariraqi)', url: 'https://t.me/s/dollariraqi' },
  { id: 'dollar_price', label: 'سعر الدولار اليوم (@dollar_price)', url: 'https://t.me/s/dollar_price' },
  {
    id: 'azura_gold',
    label: 'ئازورا گۆڵد - هەولێر (@azura_gold)',
    url: 'https://t.me/s/azura_gold',
    cities: ['erbil', 'sulaymaniyah', 'duhok'],
    region: 'kurdistan'
  },
  {
    id: 'kukh_alomlat',
    label: 'شركة القصر للصرافة (@Kukh_alomlat)',
    url: 'https://t.me/s/Kukh_alomlat',
    format: 'buySell',
    side: 'mid',
    cities: ['baghdad'],
    defaultCities: ['baghdad']
  },
  {
    id: 'iqborsa',
    label: 'بورصة العراق (@iqborsa)',
    url: 'https://t.me/s/iqborsa',
    cities: ['baghdad'],
    defaultCities: ['baghdad']
  },
  {
    id: 'nrxidolar',
    label: 'نرخی دۆلار (@nrxidolar)',
    url: 'https://t.me/s/nrxidolar',
    cities: ['erbil', 'sulaymaniyah', 'duhok'],
    region: 'kurdistan'
  },
  {
    id: 'pmcgroup',
    label: 'PMC نرخی دۆلار (@PMCgroup)',
    url: 'https://t.me/s/PMCgroup',
    cities: ['erbil', 'sulaymaniyah', 'duhok'],
    region: 'kurdistan'
  },
  {
    id: 'bazari_dolaraka',
    label: 'بازاڕی دۆلارەکە (@bazari_dolaraka)',
    url: 'https://t.me/s/bazari_dolaraka',
    cities: ['erbil', 'sulaymaniyah', 'duhok'],
    region: 'kurdistan'
  },
  {
    id: 'pashagoldd',
    label: 'Pasha Gold - نرخی دراوەکان (@pashagoldd)',
    url: 'https://t.me/s/pashagoldd',
    cities: ['erbil', 'sulaymaniyah', 'duhok'],
    region: 'kurdistan'
  },
  {
    id: 'khaki_shaqlawa',
    label: 'خاكي شقلاوة - أربيل (khakishaqlawa.com)',
    url: 'https://khakishaqlawa.com/',
    type: 'exchange',
    city: 'erbil',
    side: 'mid',
    unit: 100
  }

  ,
  {
    id: 'tekan',
    label: 'صرافة تيكان - أربيل (tekanexchange.net)',
    url: 'https://tekanexchange.net/api/rates',
    type: 'json',
    city: 'erbil',
    side: 'mid',
    listPath: '',
    match: { field: 'currencyCode', value: 'USD' },
    buyField: 'buyRate',
    sellField: 'sellRate',
    updatedAtField: 'updatedAt',
    maxAgeDays: 1,
    unit: 1,
    enabled: false
  },
  { id: 'shafaq', label: 'Shafaq News (market survey)', type: 'shafaq',
    cities: ['baghdad','erbil'], url: 'https://www.shafaq.com/en/Economy' },
  { id: 'dinarlive_erbil', label: 'DinarLive (Erbil)', type: 'dinarlive',
    city: 'erbil', url: 'https://dinarlive.com/api/v2/get-price?id=5&location=erbil',
    unit: 100, sourceGroup: 'dinarlive', timestampOffset: process.env.DINARLIVE_TIMESTAMP_OFFSET || '+03:00' }
];


const ACTIVE_CHANNELS = CHANNELS.filter(c => c.enabled !== false);
const configuredOfficial = Number(process.env.OFFICIAL_RATE_IQD || 1510);
const OFFICIAL_RATE_IQD = Number.isFinite(configuredOfficial)&&configuredOfficial>0?configuredOfficial:1510;
const CACHE_MS = 5 * 60 * 1000;
const FRESH_MS = Math.max(1, Math.min(24, Number(process.env.RATE_FRESH_HOURS)||4))*3600000;
const LAST_KNOWN_MS = 48 * 60 * 60 * 1000;
const CITIES = [
  { id: 'baghdad',      label: 'بغداد',      aliases: ['بغداد'] },
  // Kurdish spellings sit alongside the Arabic ones; normalizeArabic() is
  // applied to aliases as well as to post text, so both forms converge.
  { id: 'erbil',        label: 'أربيل',      aliases: ['اربيل', 'اربل', 'هولير', 'هەولێر', 'ھەولێر'] },
  { id: 'sulaymaniyah', label: 'السليمانية', aliases: ['السليمانيه', 'سليمانيه', 'سليماني', 'سلێمانی', 'سلێمانی', 'سليماني'] },
  { id: 'duhok',        label: 'دهوك',       aliases: ['دهوك', 'دهك', 'دهۆک', 'دھۆک'] },
  { id: 'mosul',        label: 'الموصل',     aliases: ['الموصل', 'موصل', 'نينوى'] },
  { id: 'basra',        label: 'البصرة',     aliases: ['البصره', 'بصره'] },
  { id: 'kirkuk',       label: 'كركوك',      aliases: ['كركوك'] },
  { id: 'najaf',        label: 'النجف',      aliases: ['النجف', 'نجف'] },
  { id: 'karbala',      label: 'كربلاء',     aliases: ['كربلاء', 'كربلا'] },
  { id: 'anbar',        label: 'الأنبار',    aliases: ['الانبار', 'انبار', 'الرمادي', 'رمادي'] },
  { id: 'diyala',       label: 'ديالى',      aliases: ['ديالى', 'بعقوبة', 'بعقوبه'] },
  { id: 'babil',        label: 'بابل',       aliases: ['بابل', 'الحلة', 'الحله'] }
];

/**
 * Normalises Arabic text so alias matching doesn't need to account for every
 * spelling: strips diacritics/tatweel, unifies أإآ→ا, ى→ي, ة→ه, and converts
 * Arabic-Indic digits (٠-٩ and ۰-۹) to ASCII so the number regex works on
 * posts that use them.
 */
function normalizeArabic(text) {
  return text
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '') // diacritics
    .replace(/\u0640/g, '')                                          // tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    // Kurdish (Sorani) letters — Kurdistan channels write هەولێر / سلێمانی /
    // دھۆک with characters that don't exist in Arabic. Aliases are normalised
    // through this same function, so both sides land on the same form and the
    // Arabic and Kurdish spellings of a city match each other.
    .replace(/ک/g, 'ك')
    .replace(/[یێ]/g, 'ي')
    .replace(/ۆ/g, 'و')
    .replace(/ە/g, 'ه')
    .replace(/ھ/g, 'ه')
    .replace(/ڵ/g, 'ل')
    .replace(/ڕ/g, 'ر')
    .replace(/پ/g, 'ب')
    .replace(/[ڤﭬ]/g, 'ف')
    .replace(/گ/g, 'ك')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}


const norm = s => normalizeArabic(String(s ?? '')).toLowerCase()
  .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
  .replace(/\u066c/g, ',').replace(/\u066b/g, '.');
const EXCLUDED = ['ذهب','زێڕ','زير','عيار','عەیار','اونصة','ئۆنسە','مليون','ملیۆن','مليار','ملیار','billion','million','المركزي','رسمي','فەرمی','ناوەندی','كندي','استرالي','اردني','يورو','تركي','درهم','ريال','جنيه','gold','official','central bank','yesterday','أمس','دوێنێ','السابق','previous','حوالة','remittance'].map(norm);
const USD = /دولار|usd|dollar|\$|🇺🇸/i;
const DATE = /(?<!\d)(?:\d{1,2}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*\d{2,4}|\d{4}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*\d{1,2})(?!\d)/g;
function looksLikeDateLine(s) { return norm(s).match(DATE) !== null; }
function excluded(s) { return EXCLUDED.some(w=>norm(s).includes(w)); }
function toRatePerUsd(raw, unit) {
  const s=norm(raw).trim();
  if (!/^\d+(?:[.,]\d+)*$/.test(s)) return null;
  let n, inferred=unit;
  if (/^\d{1,3}(?:[,.]\d{3})+$/.test(s)) n=Number(s.replace(/[,.]/g,''));
  else if (/^\d+[.,]\d{1,2}$/.test(s)) n=Number(s.replace(',','.'));
  else if (/^\d+$/.test(s)) n=Number(s);
  else return null;
  if (!inferred) inferred = n>=100000 && n<=300000 ? 100 : 1;
  const rate=n/inferred;
  return Number.isFinite(rate) && rate>=1000 && rate<=3000 ? Math.round(rate*100)/100 : null;
}
function values(s, unit) {
  // Full number tokens, not substrings of phone numbers or dates.
  return [...norm(s).replace(DATE,' ').matchAll(/(?<![\p{L}\d.,])\d+(?:[.,]\d+)*(?![\d.,])/gu)]
    .filter(m=>!/^20\d{2}$/.test(m[0]) || unit===1)
    .map(m=>toRatePerUsd(m[0],unit)).filter(v=>v!==null);
}
function quote(rate, extra={}) { return {rate, buy:null, sell:null, kind:'unknown', ...extra}; }
function pair(buy,sell) {
  if (buy==null || sell==null || buy>sell || (sell-buy)/buy>0.05) return null;
  return quote(Math.round((buy+sell)*50)/100,{buy,sell,kind:'mid'});
}
function quoteLine(line, unit) {
  if(excluded(line)) return null;
  const ns=values(line,unit);
  if (!ns.length) return null;
  const l=norm(line);
  const buy=l.search(/شراء|مطلوب|buy/), sell=l.search(/بيع|معروض|sell/);
  if (buy>=0 && sell>=0 && ns.length===2) return buy<sell?pair(ns[0],ns[1]):pair(ns[1],ns[0]);
  if (ns.length===2 && /\|/.test(l)) return pair(ns[0],ns[1]);
  if (ns.length!==1) return null;
  return quote(ns[0],buy>=0?{buy:ns[0],kind:'buy'}:sell>=0?{sell:ns[0],kind:'sell'}:{});
}
function cityHits(line) {
  const t=norm(line), matches=[];
  for(const c of CITIES) for(const alias of new Set(c.aliases.map(norm))) {
    let start=0, at;
    while((at=t.indexOf(alias,start))!==-1) {
      const end=at+alias.length;
      if(!/\p{L}/u.test(t[at-1]||'')&&!/\p{L}/u.test(t[end]||''))matches.push({city:c.id,at,end});
      start=end;
    }
  }
  return matches.sort((a,b)=>a.at-b.at||b.end-a.end).filter((m,i,a)=>!a.slice(0,i).some(x=>x.at<=m.at&&x.end>=m.end));
}
function cityQuotes(raw, allowed) {
  const lines=norm(raw).split(/\r?\n/).map(l=>l.trim());
  const out={};
  // Require either a USD-labelled board or a strict city + price row.
  const board=lines.some(l=>USD.test(l)&&!excluded(l));
  for(let i=0;i<lines.length;i++) {
    if(excluded(lines[i]))continue;
    const hits=cityHits(lines[i]);
    for(let j=0;j<hits.length;j++) {
      const h=hits[j];
      if(allowed&&!allowed.includes(h.city))continue;
      const before=lines[i].slice(j?hits[j-1].end:0,h.at);
      if(excluded(before))continue;
      let segment=lines[i].slice(h.end,hits[j+1]?.at??lines[i].length).trim();
      if (/^[\s:–—-]*(?:بورصه|بورسه|الصيرفات)?[\s:–—-]*$/.test(segment)) segment='';
      if(!segment && i+1<lines.length && !cityHits(lines[i+1]).length)segment=lines[i+1];
      // Reject narrative after city unless clearly a quotation.
      if (!board && /\p{L}/u.test(segment.replace(/دينار|iqd|دولار|usd|بيع|شراء|سعر|نرخ|بورصه|بورسه|اليوم|امرو/g,'')))continue;
      if (excluded(segment))continue;
      if (!USD.test(segment) && /\p{L}/u.test(segment.replace(/دينار|iqd|بيع|شراء|مطلوب|معروض|سعر|نرخ|اليوم|امرو|الصيرفات|بورصه|بورسه/g,'')))continue;
      const q=quoteLine(segment);
      if(q && !out[h.city])out[h.city]=q;
    }
  }
  return out;
}
function extractCityRates(raw, allowed) {return Object.fromEntries(Object.entries(cityQuotes(raw,allowed)).map(([c,q])=>[c,q.rate]));}
function mentionsExcludedCity(raw,allowed){return !!allowed&&cityHits(raw).some(h=>!allowed.includes(h.city));}
function labeledQuote(raw) {
  const lines=norm(raw).split(/\r?\n/);
  for(let i=0;i<lines.length;i++){
    if(!USD.test(lines[i])||excluded(lines[i])||looksLikeDateLine(lines[i]))continue;
    const l=lines[i];
    const label=/سعر|نرخ|rate/.test(l);
    const equation=/(?:100\s*(?:\$|دولار)|(?:\$|دولار)\s*100)\s*[:=•-]/.test(l);
    if(!label&&!equation)continue;
    if(/\p{L}/u.test(l.replace(/سعر|نرخي|نرخ|rate|الدولار|دولار|usd|dollar|دينار|iqd|اليوم|امرو|بيع|شراء|بهرامبهر|العراقي|عيراقي/g,'')))continue;
    let q=quoteLine(l);
    if(!q && lines[i+1] && !cityHits(lines[i+1]).length && !looksLikeDateLine(lines[i+1]))q=quoteLine(lines[i+1]);
    if(q)return q;
  }
  return null;
}
function extractLabeledRate(raw){return labeledQuote(raw)?.rate??null;}
function buySellQuote(raw) {
  const lines=norm(raw).split(/\r?\n/).map(l=>l.trim());
  let start=lines.findIndex(l=>USD.test(l)&&!excluded(l));
  if(start<0)return null;
  let buy=null,sell=null;
  for(let i=start;i<Math.min(lines.length,start+8);i++){
    let l=lines[i];
    if(i>start&&(/🇪🇺|🇹🇷|🇬🇧|🇯🇴|🇦🇪|🇸🇦|🇨🇦|🇦🇺|🇰🇼|€|£/.test(l)||excluded(l)))break;
    if(!/شراء|بيع|buy|sell/.test(l)||looksLikeDateLine(l))continue;
    let q=quoteLine(l);
    if(!q&&!values(l).length) {
      const next=lines.slice(i+1,i+3).find(Boolean);
      if(next&&!/شراء|بيع|buy|sell/.test(next)&&!looksLikeDateLine(next)&&!excluded(next))q=quoteLine(l+' '+next);
    }
    if(q?.buy!=null)buy=q.buy;
    if(q?.sell!=null)sell=q.sell;
  }
  return buy!=null&&sell!=null?pair(buy,sell):buy!=null?quote(buy,{buy,kind:'buy'}):sell!=null?quote(sell,{sell,kind:'sell'}):null;
}
function extractBuySellRate(raw,side='mid'){const q=buySellQuote(raw);return q?(side==='buy'?q.buy:side==='sell'?q.sell:q.rate):null;}
function decode(s){return s.replace(/&(?:amp|quot|apos|lt|gt|nbsp|#\d+|#x[\da-f]+);/gi,m=>{
  const named={'&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>','&nbsp;':' '};
  if(named[m])return named[m]; const n=m.startsWith('&#x')?parseInt(m.slice(3,-1),16):Number(m.slice(2,-1));
  return Number.isInteger(n)&&n>=0&&n<=0x10ffff?String.fromCodePoint(n):m;
});}
function attr(tag,key){return decode(tag.match(new RegExp('(?:^|\\s)'+key+'\\s*=\\s*["\']([^"\']*)["\']','i'))?.[1]||'');}
function plain(html){return decode(html.replace(/<br\s*\/?\s*>/gi,'\n').replace(/<\/(?:div|p|li|tr)>/gi,'\n').replace(/<[^>]+>/g,''));}
function extractMessages(html) {
  // Segment at each message's data-post marker; scope text/time to that post.
  const starts=[...html.matchAll(/<div\b[^>]*\bdata-post\s*=\s*["'][^"']+["'][^>]*>/gi)];
  return starts.map((m,i)=>{
    const block=html.slice(m.index,starts[i+1]?.index??html.length);
    const open=[...block.matchAll(/<div\b[^>]*>/gi)].find(x=>attr(x[0],'class').split(/\s+/).includes('tgme_widget_message_text'));
    if(!open)return null;
    const body=block.slice(open.index+open[0].length);
    let depth=1,end=body.length;
    for(const t of body.matchAll(/<\/?div\b[^>]*>/gi)){depth+=t[0][1]==='/'?-1:1;if(!depth){end=t.index;break;}}
    const time=block.match(/<time\b[^>]*>/i)?.[0]||'';
    const id=attr(m[0],'data-post');
    return {id,text:plain(body.slice(0,end)),observedAt:attr(time,'datetime'),url:'https://t.me/'+id};
  }).filter(Boolean);
}
function timestamp(value,offset) {
  if(typeof value!=='string'||!value.trim())return null;
  let s=value.trim();
  if(/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d$/.test(s)){
    if(!offset)return null;s=s.replace(' ','T')+offset;
  }
  if(!/(?:Z|[+-]\d\d:\d\d)$/i.test(s))return null;
  const ms=Date.parse(s);return Number.isFinite(ms)?new Date(ms).toISOString():null;
}
function ageStatus(observedAt,now=Date.now(),freshMs=FRESH_MS) {
  const age=now-Date.parse(observedAt||'');
  if(!Number.isFinite(age)||age< -5*60*1000)return 'unknown';
  if(age<=freshMs)return 'live';
  return age<=LAST_KNOWN_MS?'stale':'expired';
}
function observation(channel,city,q,observedAt,extra={}) {
  return {...q,city,observedAt,sourceId:channel.id,sourceGroup:channel.sourceGroup||channel.id,scope:'city',...extra};
}
async function fetchSource(url,options={}) {
  for(let attempt=0;attempt<2;attempt++){
    try {
      const response=await fetch(url,{...options,signal:AbortSignal.timeout(4500)});
      if(!response.ok){const e=new Error('HTTP '+response.status);e.retry=response.status>=500;throw e;}
      return response;
    }catch(e){if(attempt||e.retry===false||/^HTTP 4/.test(e.message))throw e;}
  }
}
function parseExchangeBoard(html,channel){
  html=html.replace(/<!--[\s\S]*?-->/g,'');
  const rows=[...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m=>plain(m[1].replace(/<\/td>/gi,' ')));
  for(const r of rows){
    if(!/\bIQD\b|دينار/.test(norm(r).replace(/iqd/g,'IQD'))||excluded(r))continue;
    const ns=values(r,channel.unit||100);
    const q=ns.length===2?pair(ns[0],ns[1]):ns.length===1?quote(ns[0]):null;
    if(q)return q;
  }return null;
}
function atPath(obj,path){return path?path.split('.').reduce((a,k)=>a?.[k],obj):obj;}
async function scrapeJsonSource(channel){
  const body=await (await fetchSource(channel.url,{headers:{Accept:'application/json'}})).json();
  const list=atPath(body,channel.listPath);
  if(!Array.isArray(list))throw Error('Invalid rate array');
  const m=channel.match||{field:'code',value:'USD'};
  const row=list.find(r=>String(r?.[m.field]||'').toUpperCase()===m.value.toUpperCase());
  if(!row)throw Error('USD row missing');
  const buy=toRatePerUsd(row[channel.buyField],channel.unit),sell=toRatePerUsd(row[channel.sellField],channel.unit);
  const q=buy!=null&&sell!=null?pair(buy,sell):buy!=null?quote(buy,{buy,kind:'buy'}):sell!=null?quote(sell,{sell,kind:'sell'}):null;
  const stamp=timestamp(row[channel.updatedAtField],channel.timestampOffset);
  if(!q||!stamp||ageStatus(stamp)==='unknown'||Date.now()-Date.parse(stamp)>(channel.maxAgeDays||1)*86400000)throw Error('Invalid or outdated USD observation');
  return [observation(channel,channel.city,q,stamp)];
}
function parseDinarLive(body,channel){
  const q=toRatePerUsd(body?.value,100),stamp=timestamp(body?.created_at,channel.timestampOffset);
  if(q===null||!stamp)throw Error('Invalid DinarLive quote');
  return observation(channel,channel.city,quote(q),stamp,{sourceUrl:channel.url});
}
function fromPosts(channel,posts) {
  const result={};
  for(const post of [...posts].sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt))){
    const stamp=timestamp(post.observedAt);
    if(!stamp||['expired','unknown'].includes(ageStatus(stamp)))continue;
    let found=channel.format==='buySell'?{}:cityQuotes(post.text,channel.cities);
    if(!Object.keys(found).length&&!mentionsExcludedCity(post.text,channel.cities)){
      const q=channel.format==='buySell'?buySellQuote(post.text):labeledQuote(post.text);
      const cities=channel.defaultCities||[];
      if(q) {
        if(channel.region){result['region:'+channel.region]??=observation(channel,null,q,stamp,{scope:'regional',region:channel.region,sourceUrl:post.url,postId:post.id});}
        else for(const c of cities)found[c]=q;
      }
    }
    for(const [c,q] of Object.entries(found))result[c]??=observation(channel,c,q,stamp,{sourceUrl:post.url,postId:post.id});
  }
  return Object.values(result);
}
async function scrapeFacebookPage(channel){
  const token=process.env[channel.tokenEnv||'FB_PAGE_TOKEN'];if(!token)throw Error('Missing Facebook token');
  const url='https://graph.facebook.com/'+(channel.graphVersion||'v21.0')+'/'+encodeURIComponent(channel.pageId)+'/posts?fields=message,created_time,id&limit=15';
  const data=await(await fetchSource(url,{headers:{Authorization:'Bearer '+token}})).json();
  return fromPosts(channel,(data.data||[]).filter(p=>p.message).map(p=>({id:p.id,text:p.message,observedAt:p.created_time})));
}

// Source-specific English news adapter. Never interpret unrelated price mentions
// or the previous session's comparison as the current buy/sell quotation.
function parseShafaq(html,channel,url){
  const dateTag=[...html.matchAll(/<meta\b[^>]*>/gi)].find(m=>attr(m[0],'property')==='date');
  const stamp=timestamp(dateTag?attr(dateTag[0],'content'):'');
  if(!stamp)throw Error('Shafaq publication date missing');
  const paragraphs=[...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m=>plain(m[1]).replace(/\s+/g,' ').trim());
  const text=paragraphs.join(' ');
  // Require the market context and explicit $100 denominator.
  if(!/market survey/i.test(text)||!/(?:per\s+(?:\$?100(?:\s+dollars)?)|100\s+dollars)/i.test(text))throw Error('Shafaq market context missing');
  const num='([0-9]{3},[0-9]{3})';
  const out=[];
  for(const p of paragraphs){
    const bag=p.match(new RegExp('(?:Baghdad|Iraqi capital)[^.!?]{0,160}?(?:sold the dollar at|sold at)\\s*'+num+'\\s*dinars?[^.!?]{0,60}?(?:bought it at|bought at)\\s*'+num,'i'));
    const erb=p.match(new RegExp('(?:in Erbil)[^.!?]{0,100}?(?:selling(?: and buying)? prices? (?:stood at|was|were)|selling price stood at)\\s*'+num+'(?:\\s*dinars(?:\\s*per\\s*\\$?100)?)?[^.!?]{0,75}?(?:buying prices?(?: at| was| stood at)?|and)\\s*'+num,'i'));
    for(const [city,m] of [['baghdad',bag],['erbil',erb]])if(m&&!out.some(o=>o.city===city)){
      const q=pair(toRatePerUsd(m[2],100),toRatePerUsd(m[1],100));
      if(q)out.push(observation(channel,city,q,stamp,{sourceUrl:url}));
    }
  }
  if(!out.length)throw Error('Shafaq quote format not recognized');
  return out;
}
async function scrapeShafaq(channel){
  const html=await(await fetchSource(channel.url)).text();
  const urls=[...new Set([...html.matchAll(/href=["'](\/en\/Economy\/[^"'?#]+)["']/gi)].map(m=>m[1]))]
    .filter(u=>/(?:dollar|usd-iqd).*?(?:baghdad|erbil)/i.test(u)).slice(0,3);
  if(!urls.length)throw Error('No Shafaq market article found');
  const results=await Promise.allSettled(urls.map(async p=>{
    const url=new URL(p,channel.url).href;
    return parseShafaq(await(await fetchSource(url)).text(),channel,url);
  }));
  const found=results.flatMap(r=>r.status==='fulfilled'?r.value:[]).sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt));
  const out={};for(const o of found)out[o.city]??=o;
  return Object.values(out);
}

async function scrape(channel){
  if(channel.type==='shafaq')return scrapeShafaq(channel);
  if(channel.type==='facebook')return scrapeFacebookPage(channel);
  if(channel.type==='json')return scrapeJsonSource(channel);
  const response=await fetchSource(channel.url,{headers:{'User-Agent':'IQD-Tracker/2.0',Accept:channel.type==='dinarlive'?'application/json':'text/html'}});
  if(channel.type==='dinarlive')return [parseDinarLive(await response.json(),channel)];
  if(channel.type==='exchange'){
    const q=parseExchangeBoard(await response.text(),channel);
    if(!q)throw Error('USD/IQD row not found');
    // HTML board lacks a verified publication time: never call it live.
    return [observation(channel,channel.city,q,null,{sourceUrl:channel.url})];
  }
  return fromPosts(channel,extractMessages(await response.text()));
}
const cache=new Map(),pending=new Map(),failures=new Map();
function formatChannel(channel,entry,warning){
  const observations=entry.observations.map(o=>({...o,status:ageStatus(o.observedAt),fetchedAt:entry.fetchedAt}));
  const live=observations.filter(o=>o.scope==='city'&&o.status==='live'&&!warning);
  const cityRates=Object.fromEntries(live.map(o=>[o.city,o.rate]));
  return {id:channel.id,label:channel.label,success:live.length>0,stale:!!warning||observations.some(o=>o.status==='stale'),warning,
    observations,cityRates,cities:Object.keys(cityRates),ratePerUsd:cityRates.baghdad??null,ratePer100Usd:cityRates.baghdad?Math.round(cityRates.baghdad*100):null,fetchedAt:entry.fetchedAt};
}
async function getChannelRate(channel){
  let entry=cache.get(channel.id);
  if(entry&&Date.now()-Date.parse(entry.fetchedAt)<CACHE_MS)return formatChannel(channel,entry);
  if(pending.has(channel.id))return pending.get(channel.id);
  const job=(async()=>{
    try{
      if(failures.get(channel.id)>Date.now()){
        entry=entry||await readSnapshot(channel.id);
        return entry?formatChannel(channel,entry,'Retry cooldown'):{id:channel.id,label:channel.label,success:false,error:'Retry cooldown',observations:[],cityRates:{}};
      }
      const observations=await scrape(channel);
      if(!observations.length)throw Error('No recent valid observation');
      entry={observations,fetchedAt:new Date().toISOString()};
      cache.set(channel.id,entry);await writeSnapshot(channel.id,entry);failures.delete(channel.id);
      return formatChannel(channel,entry);
    }catch(e){
      failures.set(channel.id,Date.now()+CACHE_MS);
      entry=entry||await readSnapshot(channel.id);
      if(entry)return formatChannel(channel,entry,e.message);
      return {id:channel.id,label:channel.label,success:false,error:e.message,observations:[],cityRates:{}};
    }finally{pending.delete(channel.id);}
  })();pending.set(channel.id,job);return job;
}
module.exports={parseShafaq,CHANNELS,ACTIVE_CHANNELS,CITIES,OFFICIAL_RATE_IQD,getChannelRate,extractCityRates,extractLabeledRate,extractBuySellRate,looksLikeDateLine,mentionsExcludedCity,normalizeArabic,toRatePerUsd,parseExchangeBoard,scrapeJsonSource,scrapeFacebookPage,atPath,extractMessages,fromPosts,parseDinarLive,ageStatus,cityQuotes,pair};
