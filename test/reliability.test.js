'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const s=require('../lib/scraper'),{aggregate}=require('../lib/aggregate');
const now=()=>new Date().toISOString();
const date=offset=>new Date(Date.now()+offset*3600000).toISOString();
const obs=(id,rate,extra={})=>({sourceId:id,sourceGroup:id,city:'erbil',scope:'city',rate,observedAt:now(),status:'live',...extra});
const channel=(id,rate,extra={})=>({id,label:id,success:true,observations:[obs(id,rate,extra)]});
test('preserves decimal USD quotation and explicit units',()=>{
  for(const [input,unit,expected] of [['1541.25',1,1541.25],['154,100',100,1541],['154.100',100,1541],['١٥٤٬١٠٠',100,1541],['1,541',1,1541],['1541000',undefined,null],['07504861391',undefined,null],['1541.25',undefined,1541.25]])assert.equal(s.toRatePerUsd(input,unit),expected,input);
});
test('explicit cities with Arabic and Kurdish aliases',()=>assert.deepEqual(s.extractCityRates('سعر الدولار\nبغداد 154,100\nهەولێر 154,500\nدهۆک\n154,600'),{baghdad:1541,erbil:1545,duhok:1546}));
test('out-of-scope city still establishes boundary',()=>assert.deepEqual(s.extractCityRates('هەولێر ... بغداد 154,100',['erbil']),{}));
test('currency board city and next-line number',()=>assert.deepEqual(s.extractCityRates('سعر الدولار\nبغداد - بورصة\n167,550'),{baghdad:1675.5}));
test('per-dollar decimal bid/ask pair',()=>assert.equal(s.extractCityRates('سعر الدولار\nدهوك\n1558.50 | 1559.00').duhok,1558.75));
test('ignores older comparison and news/gold/official text',()=>{
  for(const msg of ['بغداد سعر الذهب 154,100','بغداد المركزي 132000','بغداد 12-09-2026','بغداد 07504861391','بغداد 155 مليون دولار','بغداد أمس 154,100'])assert.deepEqual(s.extractCityRates(msg),{},msg);
  assert.equal(s.extractLabeledRate('$1500 for a phone'),null);
  assert.equal(s.extractLabeledRate('سعر الدولار\n12-09-2026'),null);
});
test('bare regional and Kurdish label quotes',()=>{
  assert.equal(s.extractLabeledRate('$100 = 154,150'),1541.5);
  assert.equal(s.extractLabeledRate('نرخی دۆلار ••• 154.000 دینار'),1540);
});
test('buy sell order and spread',()=>{
  assert.equal(s.extractBuySellRate('$$🇺🇸\nالبيع 155,000 الشراء 154,500'),1547.5);
  assert.equal(s.extractBuySellRate('$$🇺🇸\n\nالبيع 154,750\nالشراء 154,500'),1546.25);
  assert.equal(s.pair(1700,1600),null);
});
test('Telegram message timestamps and nested text are scoped to each post',()=>{
 const html='<div class="tgme_widget_message" data-post="test/1"><div class="tgme_widget_message_text"><div>بغداد</div><b>154,100</b></div><time datetime="2026-12-17T07:00:00Z"></time></div><div class="tgme_widget_message" data-post="test/2"><div class="tgme_widget_message_text">دهوك<br>154,200</div><time datetime="2026-12-17T08:00:00Z"></time></div>';
 const p=s.extractMessages(html);assert.equal(p.length,2);assert.equal(p[0].observedAt,'2026-12-17T07:00:00Z');assert.equal(p[1].id,'test/2');assert.match(p[0].text,/154,100/);
});
test('rejects expired and future posts; regional fallback is not city data',()=>{
 const ch={id:'reg',cities:['erbil','duhok'],region:'kurdistan'};
 const p=s.fromPosts(ch,[{text:'$100=154,100',observedAt:date(-100)},{text:'$100=154,500',observedAt:date(10)},{text:'$100=154,300',observedAt:now()}]);
 assert.equal(p.length,1);assert.equal(p[0].scope,'regional');assert.equal(p[0].city,null);assert.equal(p[0].rate,1543);
});
test('freshness differentiates live, stale, expired and unknown',()=>{
 assert.equal(s.ageStatus(now()),'live');assert.equal(s.ageStatus(date(-25)),'stale');assert.equal(s.ageStatus(date(-72)),'expired');assert.equal(s.ageStatus(date(5)),'unknown');assert.equal(s.ageStatus(null),'unknown');
});
test('median excludes an outlier and leaves old API names intact',()=>{
 const a=aggregate([channel('a',1540),channel('b',1542),channel('c',1800)]);
 assert.equal(a.cityAverages.erbil,1541);assert.equal(a.marketRates.find(r=>r.channelId==='c').success,false);assert.equal(a.cityDetails.erbil.sourceCount,2);assert.equal(a.averageMarketRate,null);
});
test('disagreement between two sources fails safely',()=>assert.equal(aggregate([channel('a',1540),channel('b',1800)]).cityDetails.erbil.status,'conflict'));
test('stale or cached errors and regional observations cannot vote',()=>{
 const a=aggregate([channel('a',1540,{status:'stale',observedAt:date(-25)}),channel('b',1542,{scope:'regional',city:null,region:'kurdistan'}),{...channel('c',1541),warning:'timeout'}]);
 assert.equal(a.success,false);assert.equal(a.cityAverages.erbil,undefined);assert.equal(a.regionalRates.length,1);assert.equal(a.cityDetails.erbil.status,'stale');
});
test('one source group gets one vote',()=>{
 const a=aggregate([channel('a',1540,{sourceGroup:'same'}),channel('b',1542,{sourceGroup:'same'}),channel('c',1541)]);
 assert.equal(a.cityDetails.erbil.sourceCount,2);assert.equal(a.marketRates.filter(r=>r.status==='duplicate').length,1);
});
test('DinarLive keeps source timestamp and rejects missing timestamp',()=>{
 const ch={id:'dinarlive_erbil',city:'erbil',timestampOffset:'+03:00'};
 assert.equal(s.parseDinarLive({value:168200,created_at:'2026-12-17 08:00:05'},ch).observedAt,'2026-12-17T05:00:05.000Z');
 assert.throws(()=>s.parseDinarLive({value:168200},ch));
});
test('Shafaq current quotes, no previous comparisons',()=>{
 const html='<meta property="date" content="2026-12-17T07:58:52+00:00"><p>Market survey prices per 100 dollars.</p><p>In the Iraqi capital, exchange shops sold the dollar at 168,500 dinars and bought it at 167,500 dinars, while in Erbil, selling prices stood at 168,100 dinars and buying prices at 168,000 dinars.</p>';
 const a=s.parseShafaq(html,{id:'shafaq'},'https://shafaq.com/');
 assert.deepEqual(a.map(o=>[o.city,o.rate]),[['baghdad',1680],['erbil',1680.5]]);
 assert.throws(()=>s.parseShafaq(html.replace(/<meta[^>]*>/,''),{id:'shafaq'},'https://shafaq.com/'));
});
test('HTML exchange board does not invent a timestamp',()=>{
 assert.deepEqual(s.parseExchangeBoard('<table><tr><td>IQD</td><td>168,025</td><td>168,075</td></tr></table>',{unit:100}),{rate:1680.5,buy:1680.25,sell:1680.75,kind:'mid'});
});
test('empty collection still has legacy fields and reports unavailable',()=>{
 const a=aggregate([]);assert.equal(a.success,false);assert.equal(a.status,'unavailable');assert.equal(a.unavailableCities.length,12);assert.equal(a.officialRate.ratePerUsd,1510);
});
function mockRes(){return {headers:{},code:null,body:null,setHeader(k,v){this.headers[k]=v},status(c){this.code=c;return this},json(b){this.body=b;return this},end(){return this}};}
test('legacy endpoint validates request methods and city IDs',async()=>{
 const {latest,rates}=require('../lib/api');
 const a=mockRes();await latest({method:'GET',url:'/api/latest-iqd-rate?city=constructor'},a);assert.equal(a.code,400);
 const b=mockRes();await rates({method:'POST',url:'/api/rates'},b);assert.equal(b.code,405);
 const c=mockRes();await rates({method:'OPTIONS',url:'/api/rates'},c);assert.equal(c.code,204);
});
test('concurrent requests share one source fetch',async(t)=>{
 const ch={id:'test_cache',type:'dinarlive',city:'erbil',timestampOffset:'+03:00',url:'https://example.invalid'};
 const realFetch=global.fetch;
 let calls=0;
 t.mock.method(global,'fetch',async()=>{calls++;return {ok:true,json:async()=>({value:154200,created_at:now()})};});
 const [a,b]=await Promise.all([s.getChannelRate(ch),s.getChannelRate(ch)]);
 assert.equal(a.success,true);assert.equal(b.success,true);assert.equal(calls,1);
 t.mock.restoreAll();assert.equal(global.fetch,realFetch);
});
