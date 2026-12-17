const {ACTIVE_CHANNELS,getChannelRate}=require('../lib/scraper');
(async()=>{
  const results=await Promise.all(ACTIVE_CHANNELS.map(getChannelRate));
  console.log(JSON.stringify(results.map(r=>({id:r.id,success:r.success,error:r.error||r.warning,observations:r.observations})),null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
