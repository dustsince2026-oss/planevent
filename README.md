# Planevent

Plataforma real (vacía al inicio) para armar fiestas por presupuesto en Ensenada.

## Arquitectura
- Vercel preset **Node**, entrypoint raíz `server.js` (sin rewrite a `/server.js`, para no romper `/api/*`).
- Supabase proyecto `planevent`; ejecutar `schema.sql` completo (tablas + RLS + GRANTs a `service_role`).
- Sin dependencias npm. En producción todo pasa por `server.js` con `SUPABASE_SERVICE_ROLE_KEY`; la llave nunca va al navegador.

## Variables en Vercel
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SESSION_SECRET` (valor largo aleatorio)
- `OWNER_EMAIL` (correo con el que Orlan crea su cuenta; ese correo puede aprobar proveedores)

## Flujo
1. Proveedor crea cuenta, registra negocio, paquetes de precio cerrado y fechas bloqueadas.
2. Dueño aprueba proveedor; antes de eso no aparece públicamente.
3. Cliente pone presupuesto, fecha, invitados y servicios; recibe combinaciones dentro del presupuesto.
4. Cliente solicita; cada proveedor confirma/rechaza la fecha.
5. Anticipo (30% calculado) solo se habilita cuando todos confirman. Por ahora es simulado/manual, sin cargo. Comisión Planevent simulada: 10%.
6. Clip se conecta al final, cuando Orlan lo autorice.

## Local
`npm test` usa `data/db.json` temporal y lo borra. `npm run dev` abre en puerto 3000 sin Supabase solo para desarrollo.

## Dominio
`planevent.com.mx` en Cloudflare sin migrar nameservers: agregar en Vercel el dominio y crear en Cloudflare los registros que Vercel indique (normalmente A `@` y CNAME `www`), verificando en vivo `/` y `/api/health`.
