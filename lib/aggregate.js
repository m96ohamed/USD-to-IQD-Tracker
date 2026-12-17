'use strict';
const {CITIES,OFFICIAL_RATE_IQD}=require('./scraper');
const round=n=>Math.round(n*100)/100;
function median(a){const s=[...a].sort((a,b)=>a-b),i=Math.floor(s.length/2);return s.length%2?s[i]:(s[i-1]+s[i])/2;}
function aggregate(channels){
  const marketRates=[],regionalRates=[],cityDetails={},cityAverages={};
  const lastKnown={}, sourceHealth=[];
  for(const ch of channels){
    sourceHealth.push({id:ch.id,label:ch.label,status:ch.success?'live':ch.warning?'degraded':ch.observations?.length?'no_fresh_city_quote':'unavailable',warning:ch.warning||ch.error,fetchedAt:ch.fetchedAt});
    for(const o of ch.observations||[]){
      if(!Number.isFinite(o.rate)||o.rate<1000||o.rate>3000)continue;
      const r={id:ch.id+':'+(o.city||o.region),channelId:ch.id,label:ch.label,city:o.city,ratePerUsd:o.rate,ratePer100Usd:Math.round(o.rate*100),
        buyPerUsd:o.buy,sellPerUsd:o.sell,quoteKind:o.kind,sourceGroup:o.sourceGroup,scope:o.scope,region:o.region,observedAt:o.observedAt,fetchedAt:o.fetchedAt,sourceUrl:o.sourceUrl,postId:o.postId,
        status:o.status,success:o.status==='live'&&!ch.warning,stale:o.status==='stale'||!!ch.warning,warning:ch.warning};
      if(o.scope==='regional'){regionalRates.push(r);continue;}
      if(!CITIES.some(c=>c.id===r.city))continue;
      if(r.stale&&['live','stale'].includes(o.status)&&o.observedAt&&(!lastKnown[r.city]||Date.parse(o.observedAt)>Date.parse(lastKnown[r.city].observedAt)))lastKnown[r.city]={...r,success:false,status:'stale'};
      marketRates.push(r);
    }
    if(!(ch.observations||[]).length)marketRates.push({id:ch.id,label:ch.label,success:false,error:ch.error||ch.warning,city:null});
  }
  for(const city of CITIES.map(c=>c.id)){
    const candidates=marketRates.filter(r=>r.city===city&&r.success).sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt));
    // One vote per configured source group; retain others for diagnostics only.
    const groups=new Set(),unique=[];
    for(const r of candidates){const g=r.sourceGroup||r.channelId;if(groups.has(g)){r.success=false;r.status='duplicate';}else{groups.add(g);unique.push(r);}}
    let accepted=[];
    if(unique.length){
      const center=median(unique.map(r=>r.ratePerUsd));
      accepted=unique.filter(r=>Math.abs(r.ratePerUsd-center)/center<=0.015);
      // No arbitrary winner when 2 sources disagree, or minority cluster.
      if(accepted.length<=unique.length/2)accepted=[];
      for(const r of unique)if(!accepted.includes(r)){r.status=accepted.length?'outlier':'conflict';r.success=false;}
    }
    if(!accepted.length){cityDetails[city]={status:unique.length?'conflict':lastKnown[city]?'stale':'unavailable',rate:null,confidence:'none',sourceCount:0,lastKnown:lastKnown[city]||null};continue;}
    const rate=round(median(accepted.map(r=>r.ratePerUsd)));
    const both=accepted.filter(r=>r.buyPerUsd!=null&&r.sellPerUsd!=null);
    cityAverages[city]=rate;
    cityDetails[city]={status:'live',rate,confidence:accepted.length>=3?'high':accepted.length===2?'medium':'low',sourceCount:accepted.length,
      buy:both.length?round(median(both.map(r=>r.buyPerUsd))):null,sell:both.length?round(median(both.map(r=>r.sellPerUsd))):null,
      observedAt:accepted.map(r=>r.observedAt).sort()[0],sources:accepted.map(r=>r.channelId)};
  }
  const available=Object.keys(cityAverages);
  return {success:available.length>0,status:available.length===CITIES.length?'live':available.length?'partial':'unavailable',fetchedAt:new Date().toISOString(),
    officialRate:{label:'البنك المركزي العراقي (Central Bank)',ratePerUsd:OFFICIAL_RATE_IQD,status:'configured',observedAt:null,sourceUrl:'https://cbi.iq/news/view/3355',note:'CBI sell rate to banks; configurable, not a live feed'},
    marketRates,cityAverages,cityDetails,regionalRates,sourceHealth,unavailableCities:CITIES.map(c=>c.id).filter(c=>!available.includes(c)),cities:CITIES,averageMarketRate:cityAverages.baghdad??null};
}
module.exports={aggregate,median};
