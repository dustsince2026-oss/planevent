'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),{URL}=require('url');
const PORT=process.env.PORT||3000,PUBLIC_DIR=path.join(__dirname,'public');
const CATEGORIES=['salon','foto','video','banquete','musica','decoracion','pastel','mobiliario','otro'];
const hits=new Map();
function send(res,status,body,type='application/json; charset=utf-8'){const data=type.startsWith('application/json')?JSON.stringify(body):body;res.writeHead(status,{'Content-Type':type,'Cache-Control':type.startsWith('text/html')?'no-cache':'public, max-age=3600','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'});res.end(data);}
const clean=(v,max=300)=>typeof v==='string'?v.trim().replace(/\s+/g,' ').slice(0,max):'';
const validPhone=v=>/^[+\d][\d\s()-]{7,24}$/.test(v);
const validEmail=v=>!v||/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
function rateLimited(req){const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'unknown').split(',')[0].trim();const now=Date.now();const arr=(hits.get(ip)||[]).filter(t=>now-t<600000);arr.push(now);hits.set(ip,arr);return arr.length>8;}
function readJson(req){return new Promise((resolve,reject)=>{let d='';req.on('data',c=>{d+=c;if(d.length>32768)req.destroy();});req.on('end',()=>{try{resolve(JSON.parse(d||'{}'));}catch{reject(new Error('JSON inválido'));}});req.on('error',reject);});}
async function insert(table,row){const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY||'';if(!base||!key)throw new Error('Falta configuración del servidor');const r=await fetch(`${base}/rest/v1/${table}`,{method:'POST',headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json',Prefer:'return=minimal'},body:JSON.stringify(row)});if(!r.ok)throw new Error(`Supabase respondió ${r.status}`);}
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
if(req.method==='POST'&&(url.pathname==='/api/providers'||url.pathname==='/api/leads')){
if(rateLimited(req))return send(res,429,{ok:false,error:'Demasiados intentos. Espera unos minutos.'});
const body=await readJson(req);if(clean(body.website))return send(res,200,{ok:true});
const v=url.pathname==='/api/providers'?validateProvider(body):validateLead(body);
if(v.error)return send(res,400,{ok:false,error:v.error});
await insert(url.pathname==='/api/providers'?'planevent_providers':'planevent_leads',v.row);
return send(res,201,{ok:true});}
if(req.method!=='GET'&&req.method!=='HEAD')return send(res,405,{ok:false,error:'Método no permitido'});
const rel=url.pathname==='/'?'index.html':url.pathname.replace(/^\//,'');
const file=path.normalize(path.join(PUBLIC_DIR,rel));
if(!file.startsWith(PUBLIC_DIR)||!fs.existsSync(file)||fs.statSync(file).isDirectory())return send(res,404,{ok:false,error:'No encontrado'});
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.ico':'image/x-icon'};
return send(res,200,fs.readFileSync(file),types[path.extname(file)]||'application/octet-stream');
}catch(e){console.error(e.message);return send(res,500,{ok:false,error:'No pudimos guardar tu registro. Inténtalo de nuevo.'});}}
http.createServer(handle).listen(PORT,()=>console.log(`Planevent en http://localhost:${PORT}`));
module.exports=handle;
module.exports.handle=handle;
module.exports.validateProvider=validateProvider;
module.exports.validateLead=validateLead;
module.exports.CATEGORIES=CATEGORIES;
