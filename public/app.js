const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const labels={salon:'Salón',foto:'Fotografía',video:'Video',banquete:'Banquete',dj:'DJ',musica:'Música en vivo',decoracion:'Decoración',pastel:'Pastel',mobiliario:'Mobiliario',animacion:'Animación',otro:'Otro'};
let me=null,catalog={providers:[],packages:[],blockedDates:[]},lastSearch=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mxn=n=>'$'+Number(n||0).toLocaleString('es-MX')+' MXN';
async function api(path,body){const r=await fetch(path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(localStorage.planeventToken?{Authorization:'Bearer '+localStorage.planeventToken}:{})},body:body?JSON.stringify(body):undefined});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Algo salió mal.');return d;}
function view(name){$$('.view').forEach(v=>v.classList.toggle('hidden',v.id!=='view-'+name));if(name==='providers')renderProviders();if(name==='requests')loadRequests();if(name==='account')renderAccount();window.scrollTo(0,0);}
$$('nav button').forEach(b=>b.onclick=()=>view(b.dataset.view));
async function init(){
 $('#categoryChecks').innerHTML=Object.entries(labels).map(([k,v])=>`<label><input type="checkbox" value="${k}" ${['salon','foto','banquete','dj'].includes(k)?'checked':''}>${v}</label>`).join('');
 $('#date').min=new Date().toISOString().slice(0,10);
 try{catalog=await api('/api/catalog');me=(await api('/api/auth-status')).user;}catch(e){$('#searchMsg').textContent=e.message;}
 $('#accountBtn').textContent=me?me.name.split(' ')[0]:'Entrar';
 if(!catalog.providers.length)$('#searchMsg').textContent='Estamos registrando los primeros proveedores reales de Ensenada. Todavía no hay paquetes publicados.';
}
function providerName(id){return catalog.providers.find(p=>p.id===id)?.business_name||'Proveedor';}
$('#searchForm').onsubmit=async e=>{e.preventDefault();const categories=$$('#categoryChecks input:checked').map(x=>x.value);
 lastSearch={budget:+$('#budget').value,date:$('#date').value,guests:+$('#guests').value,eventType:$('#eventType').value,categories};
 $('#results').innerHTML='<p class="muted">Armando combinaciones…</p>';
 try{const d=await api('/api/search',lastSearch);
  if(!d.combinations.length){$('#results').innerHTML=`<div class="card"><h2>Todavía no hay una combinación completa</h2><p>${d.providerCount?'Prueba subir el presupuesto, cambiar la fecha o quitar un servicio.':'Aún no hay proveedores aprobados publicados; no te mostramos negocios inventados.'}</p></div>`;return;}
  $('#results').innerHTML='<h2>Combinaciones dentro de tu presupuesto</h2>'+d.combinations.map((c,i)=>`<article class="combo"><span class="badge">Opción ${i+1}</span><div class="price">${mxn(c.total)}</div><p class="muted">Te quedan ${mxn(lastSearch.budget-c.total)} de tu presupuesto.</p><ul class="items">${c.items.map(p=>`<li><b>${labels[p.category]}:</b> ${esc(providerName(p.provider_id))} — ${esc(p.title)} · ${mxn(p.price)}</li>`).join('')}</ul><button class="primary" onclick="requestCombo(${i})">Solicitar esta combinación</button></article>`).join('');
  window._combos=d.combinations;
 }catch(err){$('#results').innerHTML='<p class="msg">'+esc(err.message)+'</p>';}
};
window.requestCombo=async i=>{if(!me){alert('Crea tu cuenta de cliente para enviar la solicitud.');view('account');return;}
 if(me.role!=='client'){alert('Entra con una cuenta de cliente para solicitar.');return;}
 try{await api('/api/request-create',{...lastSearch,packageIds:window._combos[i].items.map(p=>p.id)});alert('Solicitud enviada. Cada proveedor debe confirmar la fecha antes del anticipo.');view('requests');}catch(e){alert(e.message);}};
function renderProviders(){const box=$('#providerList');if(!catalog.providers.length){box.innerHTML='<div class="card"><h2>Primeros proveedores en registro</h2><p>Todavía no hay negocios aprobados publicados. ¿Tienes un salón o servicio para fiestas? Crea tu cuenta de proveedor y registra tus paquetes de precio cerrado.</p><button class="primary" onclick="view(\'account\')">Registrar mi negocio</button></div>';return;}
 box.innerHTML=catalog.providers.map(p=>`<article class="provider"><span class="badge">${labels[p.category]||p.category}</span><h2>${esc(p.business_name)}</h2><p>${esc(p.description)}</p><p class="muted">${esc(p.city)}</p>${catalog.packages.filter(x=>x.provider_id===p.id).map(x=>`<p><b>${esc(x.title)}</b> · ${mxn(x.price)}<br><span class="muted">${esc(x.description)}</span></p>`).join('')}</article>`).join('');}
async function loadRequests(){const box=$('#requestList');if(!me){box.innerHTML='<div class="card">Entra a tu cuenta para ver tus solicitudes.</div>';return;}
 try{const d=await api('/api/my-requests');if(!d.requests.length){box.innerHTML='<div class="card">Todavía no tienes solicitudes.</div>';return;}
 box.innerHTML=d.requests.map(r=>`<article class="request"><span class="badge">${esc(r.status)}</span><h2>${esc(r.event_type)} · ${esc(r.event_date)}</h2><p>${r.guests} invitados · Total <b>${mxn(r.total)}</b> · Comisión Planevent 10%: ${mxn(r.commission)}</p><ul class="items">${r.items.map(i=>`<li><b>${esc(i.provider?.business_name||'Proveedor')}</b> — ${esc(i.package?.title||'Paquete')} · ${mxn(i.price)} · ${esc(i.status)} ${me.role==='provider'&&i.status==='pending'?`<span class="actions"><button onclick="respond('${i.id}',true)">Confirmar fecha</button><button onclick="respond('${i.id}',false)">No puedo</button></span>`:''}</li>`).join('')}</ul>
 ${me.role==='client'&&r.status==='ready_for_deposit'?`<p>Todos confirmaron. Anticipo calculado: <b>${mxn(r.deposit_amount)}</b>.</p><button class="primary" onclick="simulateDeposit('${r.id}')">Registrar anticipo simulado/manual</button><p class="muted">Clip se conecta al final; este botón no hace ningún cargo.</p>`:''}
 ${r.status==='deposit_simulated_paid'?'<p><b>Anticipo simulado/manual registrado.</b> No se hizo cargo real.</p>':''}</article>`).join('');
 }catch(e){box.innerHTML='<p class="msg">'+esc(e.message)+'</p>';}}
window.respond=async(itemId,accept)=>{try{await api('/api/request-item-respond',{itemId,accept});loadRequests();}catch(e){alert(e.message);}};
window.simulateDeposit=async requestId=>{try{const d=await api('/api/deposit-simulate',{requestId});alert(d.note);loadRequests();}catch(e){alert(e.message);}};
function renderAccount(){const box=$('#accountBox'),pbox=$('#providerBox'),abox=$('#adminBox');pbox.innerHTML='';abox.innerHTML='';
 if(!me){box.innerHTML=`<form id="authForm" class="card"><h2>Entrar o crear cuenta</h2><label>Nombre<input id="aName" autocomplete="name"></label><label>Correo<input id="aEmail" type="email" required autocomplete="email"></label><label>WhatsApp<input id="aWhats" autocomplete="tel"></label><label>Contraseña<input id="aPass" type="password" required minlength="8" autocomplete="current-password"></label><label>Quiero entrar como<select id="aRole"><option value="client">Cliente</option><option value="provider">Proveedor</option></select></label><div class="actions"><button class="primary" type="submit">Crear cuenta</button><button type="button" id="loginBtn">Ya tengo cuenta, entrar</button></div><p id="aMsg" class="msg"></p></form>`;
  const vals=()=>({name:$('#aName').value,email:$('#aEmail').value,whatsapp:$('#aWhats').value,password:$('#aPass').value,role:$('#aRole').value});
  $('#authForm').onsubmit=async e=>{e.preventDefault();try{const d=await api('/api/auth-register',vals());localStorage.planeventToken=d.token;me=d.user;await init();renderAccount();}catch(err){$('#aMsg').textContent=err.message;}};
  $('#loginBtn').onclick=async()=>{try{const d=await api('/api/auth-login',vals());localStorage.planeventToken=d.token;me=d.user;await init();renderAccount();}catch(err){$('#aMsg').textContent=err.message;}};
  return;}
 box.innerHTML=`<div class="card"><h2>${esc(me.name)}</h2><p>${esc(me.email)} · ${me.role==='provider'?'Proveedor':'Cliente'}${me.isOwner?' · Dueño':''}</p><button onclick="logout()">Cerrar sesión</button></div>`;
 if(me.role==='provider')loadProviderPanel();
 if(me.isOwner)loadAdmin();
}
window.logout=()=>{localStorage.removeItem('planeventToken');me=null;init();renderAccount();};
async function loadProviderPanel(){const box=$('#providerBox');try{const d=await api('/api/provider-me');const p=d.provider||{};
 box.innerHTML=`<form id="providerForm" class="card"><h2>Mi negocio</h2>${p.status?`<p>Estado: <b>${esc(p.status)}</b>${p.status==='pending'?' — Planevent debe aprobarlo antes de publicarlo.':''}</p>`:''}
 <label>Nombre del negocio<input id="pName" required value="${esc(p.business_name||'')}"></label><label>Categoría principal<select id="pCat">${Object.entries(labels).map(([k,v])=>`<option value="${k}" ${p.category===k?'selected':''}>${v}</option>`).join('')}</select></label>
 <label>Descripción<textarea id="pDesc" rows="4">${esc(p.description||'')}</textarea></label><div class="grid"><label>Ciudad<input id="pCity" value="${esc(p.city||'Ensenada')}"></label><label>WhatsApp<input id="pWhats" value="${esc(p.whatsapp||me.whatsapp||'')}"></label></div><button class="primary">Guardar negocio</button></form>
 <form id="packageForm" class="card"><h2>Nuevo paquete de precio cerrado</h2><label>Nombre<input id="pkTitle" required placeholder="Ej. Salón para 150 personas, 6 horas"></label><label>Categoría<select id="pkCat">${Object.entries(labels).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label><label>Qué incluye<textarea id="pkDesc" rows="4"></textarea></label><div class="grid"><label>Precio cerrado MXN<input id="pkPrice" type="number" min="1" required></label><label>Máximo de invitados (opcional)<input id="pkGuests" type="number" min="1"></label></div><button class="primary">Publicar paquete</button></form>
 <div class="card"><h2>Mis paquetes</h2>${d.packages.length?d.packages.map(x=>`<p><b>${esc(x.title)}</b> · ${mxn(x.price)} <button onclick="deletePackage('${x.id}')">Eliminar</button></p>`).join(''):'<p class="muted">Todavía no tienes paquetes.</p>'}</div>
 <form id="blockedForm" class="card"><h2>Fechas bloqueadas</h2><label>Fecha no disponible<input id="bDate" type="date" required></label><button class="primary">Bloquear fecha</button><p>${d.blockedDates.map(b=>`${esc(b.date)} <button type="button" onclick="unblock('${b.id}')">Quitar</button>`).join('<br>')}</p></form>`;
 $('#providerForm').onsubmit=async e=>{e.preventDefault();await api('/api/provider-me',{businessName:$('#pName').value,category:$('#pCat').value,description:$('#pDesc').value,city:$('#pCity').value,whatsapp:$('#pWhats').value});alert('Negocio guardado.');loadProviderPanel();};
 $('#packageForm').onsubmit=async e=>{e.preventDefault();await api('/api/package-save',{title:$('#pkTitle').value,category:$('#pkCat').value,description:$('#pkDesc').value,price:+$('#pkPrice').value,maxGuests:$('#pkGuests').value||null});loadProviderPanel();};
 $('#blockedForm').onsubmit=async e=>{e.preventDefault();await api('/api/blocked-date',{date:$('#bDate').value});loadProviderPanel();};
 }catch(e){box.innerHTML='<p class="msg">'+esc(e.message)+'</p>';}}
window.deletePackage=async id=>{await api('/api/package-delete',{id});loadProviderPanel();};
window.unblock=async removeId=>{await api('/api/blocked-date',{removeId});loadProviderPanel();};
async function loadAdmin(){try{const d=await api('/api/admin-providers');$('#adminBox').innerHTML='<div class="card"><h2>Aprobar proveedores</h2>'+(d.providers.length?d.providers.map(p=>`<p><b>${esc(p.business_name)}</b> · ${labels[p.category]||p.category} · ${esc(p.status)} <button onclick="approveProvider('${p.id}',true)">Aprobar</button> <button onclick="approveProvider('${p.id}',false)">Rechazar</button></p>`).join(''):'<p class="muted">Sin proveedores registrados.</p>')+'</div>';}catch{}}
window.approveProvider=async(providerId,approve)=>{await api('/api/admin-providers',{providerId,approve});catalog=await api('/api/catalog');loadAdmin();};
init();
