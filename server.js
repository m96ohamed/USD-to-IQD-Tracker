'use strict';
const express=require('express');
const {rates,latest}=require('./lib/api');
const app=express();
app.all('/api/rates',rates);
app.all('/api/latest-iqd-rate',latest);
app.get('/',(_req,res)=>res.send('IQD rate API v2. Try /api/rates'));
if(require.main===module)app.listen(process.env.PORT||3000,()=>console.log('IQD rate API listening'));
module.exports=app;
