'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000,PUBLIC=path.join(__dirname,'public');
const SB_URL=(process.env.SUPABASE_URL||'').replace(/\/$/,''),SB_KEY=process.env.SUPABASE_SERVICE_ROLE_KEY||'';
const SECRET=process.env.SESSION_SECRET||SB_KEY||'planevent-local-dev-secret';
const OWNER_EMAIL=(process.env.OWNER_EMAIL||'').toLowerCase();
const CATEGORIES=['salon','foto','video','banquete','dj','musica','decoracion','pastel','mobiliario','animacion','otro'];
const uid=()=>crypto.randomUUID();
const now=()=>new Date().toISOString();
const clean=(s,n=300)=>String(s||'').trim().slice(0,n);
const money=n=>Math.round(Number(n)||0);
function hashPassword(p){const salt=crypto.randomBytes(16).toString('hex');return salt+':'+crypto.scryptSync(p,salt,64).toString('hex');}
function checkPassword(p,stored){const [salt,h]=String(stored||'').split(':');if(!salt||!h)return false;const x=crypto.scryptSync(p,salt,64);return crypto.timingSafeEqual(x,Buffer.from(h,'hex'));}
function token(user){const body=Buffer.from(JSON.stringify({id:user.id,exp:Date.now()+30*864e5})).toString('base64url');return body+'.'+crypto.createHmac('sha256',SECRET).update(body).digest('base64url');}
function tokenUserId(req){const t=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'');const [body,sig]=t.split('.');if(!body||!sig)return null;const ok=crypto.createHmac('sha256',SECRET).update(body).digest('base64url');if(sig.length!==ok.length||!crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(ok)))return null;try{const d=JSON.parse(Buffer.from(body,'base64url'));return d.exp>Date.now()?d.id:null;}catch{return null;}}

// Data layer: Supabase PostgREST with service_role in production; local JSON only for development/tests.
const localFile=path.join(__dirname,'data','db.json');
function localDb(){try{return JSON.parse(fs.readFileSync(localFile,'utf8'));}catch{return{users:[],providers:[],packages:[],blocked_dates:[],requests:[],request_items:[]};}}
function saveLocal(db){fs.mkdirSync(path.dirname(localFile),{recursive:true});fs.writeFileSync(localFile,JSON.stringify(db,null,2));}
async function sb(method,table,query='',body){
  const r=await fetch(`${SB_URL}/rest/v1/${table}${query}`,{method,headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY,'Content-Type':'application/json',Prefer:'return=representation'},body:body?JSON.stringify(body):undefined});
  const text=await r.text();let data;try{data=text?JSON.parse(text):null;}catch{data=text;}
  if(!r.ok)throw new Error('Supabase '+r.status+': '+String(text).slice(0,200));
  return data;
}
const store={
  async all(table){if(SB_URL&&SB_KEY)return sb('GET',table,'?select=*&order=created_at.asc');return localDb()[table]||[];},
  async insert(table,row){if(SB_URL&&SB_KEY)return (await sb('POST',table,'',row))[0];const db=localDb();db[table].push(row);saveLocal(db);return row;},
  async update(table,id,patch){if(SB_URL&&SB_KEY)return (await sb('PATCH',table,'?id=eq.'+encodeURIComponent(id),patch))[0];const db=localDb();const r=db[table].find(x=>x.id===id);if(r)Object.assign(r,patch);saveLocal(db);return r;},
  async remove(table,id){if(SB_URL&&SB_KEY)return sb('DELETE',table,'?id=eq.'+encodeURIComponent(id));const db=localDb();db[table]=db[table].filter(x=>x.id!==id);saveLocal(db);}
};
const pubUser=u=>u?{id:u.id,name:u.name,email:u.email,whatsapp:u.whatsapp,role:u.role,isOwner:!!OWNER_EMAIL&&u.email===OWNER_EMAIL}:null;
async function currentUser(req){const id=tokenUserId(req);if(!id)return null;return (await store.all('users')).find(u=>u.id===id)||null;}
function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
const err=(status,message)=>Object.assign(new Error(message),{status});
function requireUser(u){if(!u)throw err(401,'Inicia sesión para continuar.');}
function requireRole(u,role){requireUser(u);if(u.role!==role&&!(OWNER_EMAIL&&u.email===OWNER_EMAIL))throw err(403,'Esta acción es para cuentas de '+role+'.');}

async function publicCatalog(){
  const [providers,packages,blocked]=await Promise.all([store.all('providers'),store.all('packages'),store.all('blocked_dates')]);
  const approved=providers.filter(p=>p.status==='approved');
  const ids=new Set(approved.map(p=>p.id));
  return{providers:approved,packages:packages.filter(p=>p.active&&ids.has(p.provider_id)),blockedDates:blocked.filter(b=>ids.has(b.provider_id))};
}
function combinations(catalog,{budget,date,guests,categories}){
  const blocked=new Set(catalog.blockedDates.filter(b=>b.date===date).map(b=>b.provider_id));
  const byCat=categories.map(cat=>catalog.packages.filter(p=>p.category===cat&&!blocked.has(p.provider_id)&&(!p.max_guests||p.max_guests>=guests)).sort((a,b)=>a.price-b.price).slice(0,12));
  if(byCat.some(x=>!x.length))return[];
  let combos=[[]];
  for(const options of byCat){const next=[];for(const c of combos)for(const p of options){const total=c.reduce((s,x)=>s+x.price,0)+p.price;if(total<=budget)next.push([...c,p]);}combos=next.slice(0,5000);if(!combos.length)break;}
  return combos.map(items=>({items,total:items.reduce((s,p)=>s+p.price,0)}))
    .sort((a,b)=>b.total-a.total).filter((c,i,a)=>i===0||c.items.map(x=>x.id).join()!==a[i-1].items.map(x=>x.id).join()).slice(0,12);
}
async function requestView(request){
  const [items,packages,providers,users]=await Promise.all([store.all('request_items'),store.all('packages'),store.all('providers'),store.all('users')]);
  const mine=items.filter(i=>i.request_id===request.id).map(i=>({...i,package:packages.find(p=>p.id===i.package_id)||null,provider:providers.find(p=>p.id===i.provider_id)||null}));
  const client=users.find(u=>u.id===request.client_id);
  return{...request,client:client?{name:client.name,whatsapp:client.whatsapp}:null,items:mine};
}

async function api(req,res,route,body){
  const user=await currentUser(req);
  if(route==='health')return send(res,200,{ok:true,service:'planevent',database:SB_URL&&SB_KEY?'supabase':'local'});
  if(route==='catalog')return send(res,200,{ok:true,...await publicCatalog(),categories:CATEGORIES});
  if(route==='auth-register'){
    const name=clean(body.name,120),email=clean(body.email,160).toLowerCase(),whatsapp=clean(body.whatsapp,30),role=body.role==='provider'?'provider':'client',password=String(body.password||'');
    if(name.length<2||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||password.length<8)throw err(400,'Escribe nombre, correo válido y contraseña de al menos 8 caracteres.');
    const users=await store.all('users');if(users.some(u=>u.email===email))throw err(409,'Ese correo ya tiene cuenta. Inicia sesión.');
    const u=await store.insert('users',{id:uid(),name,email,whatsapp,role,password_hash:hashPassword(password),created_at:now()});
    return send(res,201,{ok:true,token:token(u),user:pubUser(u)});
  }
  if(route==='auth-login'){
    const email=clean(body.email,160).toLowerCase();const u=(await store.all('users')).find(x=>x.email===email);
    if(!u||!checkPassword(String(body.password||''),u.password_hash))throw err(401,'Correo o contraseña incorrectos.');
    return send(res,200,{ok:true,token:token(u),user:pubUser(u)});
  }
  if(route==='auth-status')return send(res,200,{ok:true,user:pubUser(user)});
  if(route==='provider-me'){
    requireRole(user,'provider');const providers=await store.all('providers');let p=providers.find(x=>x.user_id===user.id)||null;
    if(req.method==='POST'){
      const data={business_name:clean(body.businessName,140),category:CATEGORIES.includes(body.category)?body.category:'otro',description:clean(body.description,1200),city:clean(body.city,100)||'Ensenada',whatsapp:clean(body.whatsapp,30)||user.whatsapp,updated_at:now()};
      if(data.business_name.length<2)throw err(400,'Escribe el nombre de tu negocio.');
      p=p?await store.update('providers',p.id,data):await store.insert('providers',{id:uid(),user_id:user.id,status:'pending',created_at:now(),...data});
    }
    const [packages,blocked]=p?await Promise.all([store.all('packages'),store.all('blocked_dates')]):[[],[]];
    return send(res,200,{ok:true,provider:p,packages:packages.filter(x=>p&&x.provider_id===p.id),blockedDates:blocked.filter(x=>p&&x.provider_id===p.id)});
  }
  if(route==='package-save'){
    requireRole(user,'provider');const providers=await store.all('providers');const provider=providers.find(x=>x.user_id===user.id);if(!provider)throw err(400,'Primero guarda tu negocio.');
    const data={provider_id:provider.id,title:clean(body.title,160),category:CATEGORIES.includes(body.category)?body.category:provider.category,description:clean(body.description,1600),price:money(body.price),max_guests:body.maxGuests?Math.max(1,money(body.maxGuests)):null,active:body.active!==false,updated_at:now()};
    if(data.title.length<3||data.price<=0)throw err(400,'El paquete necesita nombre y precio cerrado mayor a cero.');
    let pkg;
    if(body.id){const old=(await store.all('packages')).find(x=>x.id===body.id&&x.provider_id===provider.id);if(!old)throw err(404,'Paquete no encontrado.');pkg=await store.update('packages',old.id,data);}
    else pkg=await store.insert('packages',{id:uid(),created_at:now(),...data});
    return send(res,200,{ok:true,package:pkg});
  }
  if(route==='package-delete'){
    requireRole(user,'provider');const provider=(await store.all('providers')).find(x=>x.user_id===user.id);const pkg=(await store.all('packages')).find(x=>x.id===body.id&&provider&&x.provider_id===provider.id);if(!pkg)throw err(404,'Paquete no encontrado.');await store.remove('packages',pkg.id);return send(res,200,{ok:true});
  }
  if(route==='blocked-date'){
    requireRole(user,'provider');const provider=(await store.all('providers')).find(x=>x.user_id===user.id);if(!provider)throw err(400,'Primero guarda tu negocio.');
    if(body.removeId){const b=(await store.all('blocked_dates')).find(x=>x.id===body.removeId&&x.provider_id===provider.id);if(b)await store.remove('blocked_dates',b.id);return send(res,200,{ok:true});}
    const date=clean(body.date,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw err(400,'Elige una fecha válida.');
    const existing=(await store.all('blocked_dates')).find(x=>x.provider_id===provider.id&&x.date===date);
    return send(res,200,{ok:true,blockedDate:existing||await store.insert('blocked_dates',{id:uid(),provider_id:provider.id,date,created_at:now()})});
  }
  if(route==='search'){
    const budget=money(body.budget),guests=Math.max(1,money(body.guests)||1),date=clean(body.date,10);
    const categories=Array.isArray(body.categories)?body.categories.filter(c=>CATEGORIES.includes(c)):[];
    if(budget<=0||!date||!categories.length)throw err(400,'Pon presupuesto, fecha y al menos un servicio.');
    const catalog=await publicCatalog();
    return send(res,200,{ok:true,combinations:combinations(catalog,{budget,date,guests,categories}),providerCount:catalog.providers.length});
  }
  if(route==='request-create'){
    requireRole(user,'client');
    const budget=money(body.budget),guests=Math.max(1,money(body.guests)||1),date=clean(body.date,10),eventType=clean(body.eventType,80),packageIds=Array.isArray(body.packageIds)?body.packageIds:[];
    if(!date||!packageIds.length)throw err(400,'Elige fecha y una combinación.');
    const catalog=await publicCatalog();const blocked=new Set(catalog.blockedDates.filter(b=>b.date===date).map(b=>b.provider_id));
    const selected=packageIds.map(id=>catalog.packages.find(p=>p.id===id));
    if(selected.some(p=>!p||blocked.has(p.provider_id)||(p.max_guests&&p.max_guests<guests)))throw err(409,'Una opción ya no está disponible para esa fecha o invitados. Busca otra combinación.');
    const total=selected.reduce((s,p)=>s+p.price,0);if(total>budget)throw err(400,'La combinación pasa tu presupuesto.');
    const request=await store.insert('requests',{id:uid(),client_id:user.id,event_type:eventType,event_date:date,guests,budget,total,commission:Math.round(total*.10),deposit_amount:Math.round(total*.30),status:'awaiting_providers',deposit_status:'not_available',created_at:now(),updated_at:now()});
    for(const p of selected)await store.insert('request_items',{id:uid(),request_id:request.id,provider_id:p.provider_id,package_id:p.id,price:p.price,status:'pending',created_at:now(),updated_at:now()});
    return send(res,201,{ok:true,request:await requestView(request)});
  }
  if(route==='my-requests'){
    requireUser(user);const requests=await store.all('requests');let mine=[];
    if(user.role==='client'||(OWNER_EMAIL&&user.email===OWNER_EMAIL))mine=requests.filter(r=>r.client_id===user.id);
    if(user.role==='provider'){const provider=(await store.all('providers')).find(p=>p.user_id===user.id);const items=await store.all('request_items');const ids=new Set(items.filter(i=>provider&&i.provider_id===provider.id).map(i=>i.request_id));mine=requests.filter(r=>ids.has(r.id));}
    const views=[];for(const r of mine.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))))views.push(await requestView(r));
    return send(res,200,{ok:true,requests:views});
  }
  if(route==='request-item-respond'){
    requireRole(user,'provider');const provider=(await store.all('providers')).find(p=>p.user_id===user.id);
    const item=(await store.all('request_items')).find(i=>i.id===body.itemId&&provider&&i.provider_id===provider.id);if(!item)throw err(404,'Solicitud no encontrada.');
    const status=body.accept?'confirmed':'rejected';await store.update('request_items',item.id,{status,updated_at:now()});
    const items=(await store.all('request_items')).filter(i=>i.request_id===item.request_id);
    const next=items.some(i=>i.status==='rejected')?'provider_rejected':items.every(i=>i.status==='confirmed')?'ready_for_deposit':'awaiting_providers';
    await store.update('requests',item.request_id,{status:next,deposit_status:next==='ready_for_deposit'?'available':'not_available',updated_at:now()});
    return send(res,200,{ok:true,status:next});
  }
  if(route==='deposit-simulate'){
    requireRole(user,'client');const request=(await store.all('requests')).find(r=>r.id===body.requestId&&r.client_id===user.id);if(!request)throw err(404,'Solicitud no encontrada.');
    if(request.status!=='ready_for_deposit')throw err(409,'El anticipo se habilita solo cuando todos los proveedores confirman la fecha.');
    const updated=await store.update('requests',request.id,{status:'deposit_simulated_paid',deposit_status:'simulated_paid',updated_at:now()});
    return send(res,200,{ok:true,request:await requestView(updated),note:'Anticipo simulado/manual. Clip se conecta al final; no se hizo ningún cargo.'});
  }
  if(route==='admin-providers'){
    requireUser(user);if(!OWNER_EMAIL||user.email!==OWNER_EMAIL)throw err(403,'Solo el dueño puede aprobar proveedores.');
    if(req.method==='POST'&&body.providerId)await store.update('providers',body.providerId,{status:body.approve?'approved':'rejected',updated_at:now()});
    return send(res,200,{ok:true,providers:await store.all('providers')});
  }
  throw err(404,'Ruta no encontrada.');
}
function readBody(req){return new Promise((resolve,reject)=>{let raw='';req.on('data',c=>{raw+=c;if(raw.length>1e6)req.destroy();});req.on('end',()=>{try{resolve(raw?JSON.parse(raw):{});}catch{reject(err(400,'Datos inválidos.'));}});req.on('error',reject);});}
async function handleRequest(req,res){
  try{
    const url=new URL(req.url,'http://localhost');
    if(url.pathname.startsWith('/api/')){const body=req.method==='POST'?await readBody(req):{};return await api(req,res,url.pathname.slice(5),body);}
    const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
    const full=path.join(PUBLIC,file);
    if(!full.startsWith(PUBLIC)||!fs.existsSync(full)||fs.statSync(full).isDirectory()){res.writeHead(404);return res.end('No encontrado');}
    const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'}[path.extname(full)]||'application/octet-stream';
    res.writeHead(200,{'Content-Type':mime,'Cache-Control':file==='index.html'?'no-cache':'public, max-age=3600'});fs.createReadStream(full).pipe(res);
  }catch(e){send(res,e.status||500,{ok:false,error:e.message||'Error del servidor.'});}
}
if(require.main===module)http.createServer(handleRequest).listen(PORT,()=>console.log('Planevent en http://localhost:'+PORT));
module.exports={handleRequest,combinations};
