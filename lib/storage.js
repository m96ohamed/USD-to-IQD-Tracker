'use strict';
// Optional durable store. No credentials are required for in-memory operation.
// Supabase credentials must be server-only; use a dedicated backend secret.
const fs=require('node:fs/promises'),path=require('node:path');
const dir=process.env.RATE_CACHE_DIR;
const base=process.env.RATE_SUPABASE_URL;
const key=process.env.RATE_SUPABASE_SERVICE_KEY;
const endpoint=()=>base.replace(/\/$/,'')+'/rest/v1/fx_tracker_snapshots';
const headers=()=>({apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'});
async function readSnapshot(id){
  try {
    if(base&&key){
      const r=await fetch(endpoint()+'?source_id=eq.'+encodeURIComponent(id)+'&select=snapshot',{headers:headers(),signal:AbortSignal.timeout(2000)});
      if(!r.ok)throw Error('Storage read failed');return (await r.json())[0]?.snapshot;
    }
    if(dir)return JSON.parse(await fs.readFile(path.join(dir,id+'.json'),'utf8'));
  }catch(e){console.warn('Rate snapshot unavailable:',id);}
  return null;
}
async function writeSnapshot(id,snapshot){
  try {
    if(base&&key){
      const r=await fetch(endpoint(),{method:'POST',headers:{...headers(),Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({source_id:id,snapshot}),signal:AbortSignal.timeout(2000)});
      if(!r.ok)throw Error('Storage write failed');
    }else if(dir){
      await fs.mkdir(dir,{recursive:true});
      const target=path.join(dir,id+'.json'),tmp=target+'.'+process.pid+'.'+Date.now()+'.tmp';
      await fs.writeFile(tmp,JSON.stringify(snapshot),{mode:0o600});await fs.rename(tmp,target);
    }
  }catch(e){console.warn('Rate snapshot write failed:',id);}
}
module.exports={readSnapshot,writeSnapshot};
