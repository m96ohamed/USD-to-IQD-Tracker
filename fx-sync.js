// Optional example client. Tabooga's existing /api/rates integration remains supported.
const RATE_API_URL='https://YOUR_BACKEND_URL/api/latest-iqd-rate';
async function syncLocalMarketRateDetails(city='baghdad'){
  const manual=Number(localStorage.getItem('manual_iqd_rate'));
  if(Number.isFinite(manual)&&manual>0)return {rate:manual,status:'manual',city};
  const key='usd_to_iqd_rate:'+city;
  try{
    const res=await fetch(RATE_API_URL+'?city='+encodeURIComponent(city),{signal:AbortSignal.timeout(12000)});
    const data=await res.json();
    if(res.ok&&data.success&&data.status==='live'&&Number.isFinite(data.ratePerUsd)&&data.ratePerUsd>0){
      const result={rate:data.ratePerUsd,status:'live',city,observedAt:data.observedAt};
      localStorage.setItem(key,JSON.stringify(result));return result;
    }
  }catch(e){console.warn('Market rate sync failed');}
  try{
    const saved=JSON.parse(localStorage.getItem(key));
    if(saved&&Number.isFinite(saved.rate)&&Date.now()-Date.parse(saved.observedAt)<48*3600000)return {...saved,status:'stale'};
  }catch{}
  return {rate:null,status:'unavailable',city};
}

// Legacy numeric return; null means no usable market quote.
async function syncLocalMarketRate(city='baghdad'){return (await syncLocalMarketRateDetails(city)).rate;}
