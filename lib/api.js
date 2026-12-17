'use strict';
const {ACTIVE_CHANNELS,CITIES,getChannelRate}=require('./scraper');
const {aggregate}=require('./aggregate');
async function getRates(){return aggregate(await Promise.all(ACTIVE_CHANNELS.map(getChannelRate)));}
function cors(req,res){
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Access-Control-Allow-Methods','GET, OPTIONS');
  res.setHeader('Cache-Control','no-store');
  if(req.method==='OPTIONS'){res.status(204).end();return true;}
  if(req.method!=='GET'){res.setHeader('Allow','GET, OPTIONS');res.status(405).json({success:false,error:'Method not allowed'});return true;}
  return false;
}
async function rates(req,res){if(cors(req,res))return;try{res.status(200).json(await getRates());}catch{res.status(503).json({success:false,error:'Rate collection unavailable'});}}
async function latest(req,res){
  if(cors(req,res))return;
  let city=new URL(req.url,'http://localhost').searchParams.get('city')||'baghdad';city=city.toLowerCase();
  if(!CITIES.some(c=>c.id===city))return res.status(400).json({success:false,city,error:'Unknown city'});
  try{
    const data=await getRates(),detail=data.cityDetails[city];
    if(detail.status!=='live')return res.status(502).json({success:false,city,...detail,error:'No validated fresh rate'});
    return res.status(200).json({success:true,city,id:'consensus:'+city,label:'Market consensus',ratePerUsd:detail.rate,ratePer100Usd:Math.round(detail.rate*100),cityRates:data.cityAverages,cities:Object.keys(data.cityAverages),stale:false,fetchedAt:data.fetchedAt,...detail});
  }catch{res.status(503).json({success:false,city,error:'Rate collection unavailable'});}
}
module.exports={rates,latest,getRates};
