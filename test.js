'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert');
process.env.OWNER_EMAIL='owner@test.local';process.env.SESSION_SECRET='test-secret';
const db=path.join(__dirname,'data','db.json');try{fs.unlinkSync(db);}catch{}
const {handleRequest}=require('./server');
const server=require('http').createServer(handleRequest);
(async()=>{await new Promise(r=>server.listen(0,r));const base='http://127.0.0.1:'+server.address().port;
 async function call(route,body,token){const r=await fetch(base+'/api/'+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});const d=await r.json();if(!r.ok)throw new Error(route+': '+d.error);return d;}
 const owner=await call('auth-register',{name:'Owner',email:'owner@test.local',password:'password123',role:'client'});
 const prov=await call('auth-register',{name:'Prov',email:'prov@test.local',password:'password123',role:'provider'});
 const client=await call('auth-register',{name:'Client',email:'client@test.local',password:'password123',role:'client'});
 const p=await call('provider-me',{businessName:'Salón Prueba',category:'salon',description:'Solo prueba local',city:'Ensenada',whatsapp:'6460000000'},prov.token);
 let catalog=await call('catalog');assert.equal(catalog.providers.length,0,'pending provider must not publish');
 await call('admin-providers',{providerId:p.provider.id,approve:true},owner.token);
 const pkg=await call('package-save',{title:'Salón 100 personas',category:'salon',description:'6 horas',price:20000,maxGuests:120},prov.token);
 await call('blocked-date',{date:'2027-01-02'},prov.token);
 let search=await call('search',{budget:25000,date:'2027-01-02',guests:100,categories:['salon']});assert.equal(search.combinations.length,0);
 search=await call('search',{budget:25000,date:'2027-01-03',guests:100,categories:['salon']});assert.equal(search.combinations.length,1);
 const req=await call('request-create',{budget:25000,date:'2027-01-03',guests:100,eventType:'Boda',packageIds:[pkg.package.id]},client.token);
 assert.equal(req.request.commission,2000);assert.equal(req.request.deposit_amount,6000);
 await assert.rejects(()=>call('deposit-simulate',{requestId:req.request.id},client.token));
 await call('request-item-respond',{itemId:req.request.items[0].id,accept:true},prov.token);
 const paid=await call('deposit-simulate',{requestId:req.request.id},client.token);
 assert.equal(paid.request.status,'deposit_simulated_paid');
 console.log('Planevent tests OK');server.close();try{fs.unlinkSync(db);}catch{}
})().catch(e=>{console.error(e);server.close();process.exit(1);});
