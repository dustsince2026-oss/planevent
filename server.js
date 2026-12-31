'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),{URL}=require('url');
const PORT=process.env.PORT||3000,PUBLIC_DIR=path.join(__dirname,'public');
const CATEGORIES=['salon','foto','video','banquete','musica','decoracion','pastel','mobiliario','otro'];
const hits=new Map();
function send(res,status,body,type='application/json; charset=utf-8',extra={}){const data=type.startsWith('application/json')?JSON.stringify(body):body;res.writeHead(status,{'Content-Type':type,'Cache-Control':type.startsWith('text/html')||type.startsWith('application/json')?'no-cache':'public, max-age=3600','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin',...extra});res.end(data);}
const clean=(v,max=300)=>typeof v==='string'?v.trim().replace(/\s+/g,' ').slice(0,max):'';
const validPhone=v=>/^[+\d][\d\s()-]{7,24}$/.test(v);
const validEmail=v=>!v||/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
function rateLimited(req,bucket='public',max=8){const ip=bucket+':'+String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'unknown').split(',')[0].trim();const now=Date.now();const arr=(hits.get(ip)||[]).filter(t=>now-t<600000);arr.push(now);hits.set(ip,arr);return arr.length>max;}
function readJson(req){return new Promise((resolve,reject)=>{let d='';req.on('data',c=>{d+=c;if(d.length>32768)req.destroy();});req.on('end',()=>{try{resolve(JSON.parse(d||'{}'));}catch{reject(new Error('JSON inválido'));}});req.on('error',reject);});}
async function sb(method,pathQ,body,prefer='return=minimal'){const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY||'';if(!base||!key)throw new Error('Falta configuración del servidor');const r=await fetch(`${base}/rest/v1/${pathQ}`,{method,headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json',Prefer:prefer},body:body===undefined?undefined:JSON.stringify(body)});if(!r.ok)throw new Error(`Supabase respondió ${r.status}`);const t=await r.text();return t?JSON.parse(t):null;}
const insert=(table,row)=>sb('POST',table,row);
// --- Panel de dueño ---
const SESSION_COOKIE='planevent_session',SESSION_MS=30*24*60*60*1000;
const sha256=v=>crypto.createHash('sha256').update(v).digest('hex');
function hashPassword(password,salt){return crypto.scryptSync(password,salt,64).toString('hex');}
function passwordOk(password,admin){const a=Buffer.from(hashPassword(password,admin.salt),'hex'),b=Buffer.from(admin.password_hash,'hex');return a.length===b.length&&crypto.timingSafeEqual(a,b);}
function cookieValue(req,name){const raw=req.headers.cookie||'';for(const part of raw.split(';')){const i=part.indexOf('=');if(i>0&&part.slice(0,i).trim()===name)return decodeURIComponent(part.slice(i+1).trim());}return '';}
function sessionCookie(req,token,maxAge){const secure=String(req.headers['x-forwarded-proto']||'').includes('https')?'; Secure':'';return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;}
async function createSession(req,res,adminId){const token=crypto.randomBytes(32).toString('base64url');await sb('POST','planevent_sessions',{admin_id:adminId,token_hash:sha256(token),expires_at:new Date(Date.now()+SESSION_MS).toISOString()});return{'Set-Cookie':sessionCookie(req,token,SESSION_MS/1000)};}
async function sessionAdmin(req){const token=cookieValue(req,SESSION_COOKIE);if(!token)return null;const rows=await sb('GET',`planevent_sessions?token_hash=eq.${sha256(token)}&select=admin_id,expires_at&limit=1`);const s=rows&&rows[0];if(!s)return null;if(new Date(s.expires_at).getTime()<=Date.now()){await sb('DELETE',`planevent_sessions?token_hash=eq.${sha256(token)}`).catch(()=>{});return null;}const admins=await sb('GET',`planevent_admins?id=eq.${encodeURIComponent(s.admin_id)}&select=id,email&limit=1`);return(admins&&admins[0])||null;}
async function adminExists(){const rows=await sb('GET','planevent_admins?select=id&limit=1');return !!(rows&&rows.length);}
function validateProvider(b){const row={business_name:clean(b.business_name,120),contact_name:clean(b.contact_name,120),whatsapp:clean(b.whatsapp,30),email:clean(b.email,160).toLowerCase()||null,category:clean(b.category,30),city:clean(b.city,80)||'Ensenada',package_description:clean(b.package_description,1000),price_from_mxn:b.price_from_mxn===''||b.price_from_mxn==null?null:Number(b.price_from_mxn),social_url:clean(b.social_url,300)||null,notes:clean(b.notes,1000)||null,status:'pendiente'};
if(row.business_name.length<2)return{error:'Escribe el nombre de tu negocio.'};
if(row.contact_name.length<2)return{error:'Escribe tu nombre.'};
if(!validPhone(row.whatsapp))return{error:'Revisa tu WhatsApp.'};
if(!validEmail(row.email||''))return{error:'Revisa tu correo.'};
if(!CATEGORIES.includes(row.category))return{error:'Elige una categoría.'};
if(row.package_description.length<10)return{error:'Describe tu paquete o servicio principal.'};
if(row.price_from_mxn!==null&&(!Number.isFinite(row.price_from_mxn)||row.price_from_mxn<0||row.price_from_mxn>10000000))return{error:'Revisa el precio desde.'};
if(row.social_url&&!/^https?:\/\//i.test(row.social_url))return{error:'El enlace debe empezar con http:// o https://'};
return{row};}
function validateLead(b){const row={name:clean(b.name,120),contact:clean(b.contact,160),event_type:clean(b.event_type,80)||null,event_date:clean(b.event_date,20)||null,budget_mxn:b.budget_mxn===''||b.budget_mxn==null?null:Number(b.budget_mxn),notes:clean(b.notes,1000)||null,status:'pendiente'};
if(row.name.length<2)return{error:'Escribe tu nombre.'};
if(!validPhone(row.contact)&&!validEmail(row.contact))return{error:'Deja un WhatsApp o correo válido.'};
if(row.event_date&&!/^\d{4}-\d{2}-\d{2}$/.test(row.event_date))return{error:'Revisa la fecha.'};
if(row.budget_mxn!==null&&(!Number.isFinite(row.budget_mxn)||row.budget_mxn<0||row.budget_mxn>10000000))return{error:'Revisa el presupuesto.'};
return{row};}
async function handle(req,res){const url=new URL(req.url,'http://localhost');try{
if(url.pathname==='/api/health')return send(res,200,{ok:true,service:'planevent'});
if(url.pathname.startsWith('/api/admin/')){
const p=url.pathname;
if(req.method==='GET'&&p==='/api/admin/status'){const[hasAdmin,admin]=await Promise.all([adminExists(),sessionAdmin(req)]);return send(res,200,{ok:true,hasAdmin,authenticated:!!admin,email:admin?admin.email:null});}
if(req.method==='POST'&&(p==='/api/admin/setup'||p==='/api/admin/login')){
if(rateLimited(req,'auth',10))return send(res,429,{ok:false,error:'Demasiados intentos. Espera unos minutos.'});
const body=await readJson(req),email=clean(body.email,160).toLowerCase(),password=typeof body.password==='string'?body.password:'';
if(p==='/api/admin/setup'){
if(await adminExists())return send(res,409,{ok:false,error:'La cuenta de dueño ya existe. Inicia sesión.'});
if(!validEmail(email)||!email)return send(res,400,{ok:false,error:'Escribe un correo válido.'});
if(password.length<8)return send(res,400,{ok:false,error:'La contraseña debe tener al menos 8 caracteres.'});
if(body.confirm!==undefined&&body.confirm!==password)return send(res,400,{ok:false,error:'Las contraseñas no coinciden.'});
const salt=crypto.randomBytes(16).toString('hex');
const created=await sb('POST','planevent_admins',{email,password_hash:hashPassword(password,salt),salt},'return=representation');
const headers=await createSession(req,res,created[0].id);
return send(res,201,{ok:true,email},'application/json; charset=utf-8',headers);}
const rows=await sb('GET',`planevent_admins?email=eq.${encodeURIComponent(email)}&select=id,email,password_hash,salt&limit=1`);
const admin=rows&&rows[0];
if(!admin||!passwordOk(password,admin))return send(res,401,{ok:false,error:'Correo o contraseña incorrectos.'});
const headers=await createSession(req,res,admin.id);
return send(res,200,{ok:true,email:admin.email},'application/json; charset=utf-8',headers);}
if(req.method==='POST'&&p==='/api/admin/logout'){const token=cookieValue(req,SESSION_COOKIE);if(token)await sb('DELETE',`planevent_sessions?token_hash=eq.${sha256(token)}`).catch(()=>{});return send(res,200,{ok:true},'application/json; charset=utf-8',{'Set-Cookie':sessionCookie(req,'',0)});}
const admin=await sessionAdmin(req);
if(!admin)return send(res,401,{ok:false,error:'Inicia sesión para continuar.'});
if(req.method==='GET'&&p==='/api/admin/providers'){const rows=await sb('GET','planevent_providers?select=*&order=created_at.desc&limit=500');return send(res,200,{ok:true,providers:rows||[]});}
if(req.method==='GET'&&p==='/api/admin/leads'){const rows=await sb('GET','planevent_leads?select=*&order=created_at.desc&limit=500');return send(res,200,{ok:true,leads:rows||[]});}
const m=p.match(/^\/api\/admin\/providers\/([^/]+)\/status$/);
if(req.method==='PATCH'&&m){const body=await readJson(req),status=clean(body.status,20);
if(!['aprobado','rechazado','pendiente'].includes(status))return send(res,400,{ok:false,error:'Estado no válido.'});
const rows=await sb('PATCH',`planevent_providers?id=eq.${encodeURIComponent(decodeURIComponent(m[1]))}`,{status},'return=representation');
if(!rows||!rows.length)return send(res,404,{ok:false,error:'Proveedor no encontrado.'});
return send(res,200,{ok:true,provider:rows[0]});}
return send(res,404,{ok:false,error:'No encontrado'});}
if(req.method==='POST'&&(url.pathname==='/api/providers'||url.pathname==='/api/leads')){
if(rateLimited(req))return send(res,429,{ok:false,error:'Demasiados intentos. Espera unos minutos.'});
const body=await readJson(req);if(clean(body.website))return send(res,200,{ok:true});
const v=url.pathname==='/api/providers'?validateProvider(body):validateLead(body);
if(v.error)return send(res,400,{ok:false,error:v.error});
await insert(url.pathname==='/api/providers'?'planevent_providers':'planevent_leads',v.row);
return send(res,201,{ok:true});}
if(req.method!=='GET'&&req.method!=='HEAD')return send(res,405,{ok:false,error:'Método no permitido'});
const rel=url.pathname==='/'?'index.html':url.pathname==='/panel'?'panel.html':url.pathname.replace(/^\//,'');
const file=path.normalize(path.join(PUBLIC_DIR,rel));
if(!file.startsWith(PUBLIC_DIR)||!fs.existsSync(file)||fs.statSync(file).isDirectory())return send(res,404,{ok:false,error:'No encontrado'});
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.ico':'image/x-icon'};
return send(res,200,fs.readFileSync(file),types[path.extname(file)]||'application/octet-stream');
}catch(e){console.error(e.message);return send(res,500,{ok:false,error:url.pathname.startsWith('/api/admin/')?'Error del servidor. Inténtalo de nuevo.':'No pudimos guardar tu registro. Inténtalo de nuevo.'});}}
http.createServer(handle).listen(PORT,()=>console.log(`Planevent en http://localhost:${PORT}`));
module.exports=handle;
module.exports.handle=handle;
module.exports.validateProvider=validateProvider;
module.exports.validateLead=validateLead;
module.exports.CATEGORIES=CATEGORIES;
