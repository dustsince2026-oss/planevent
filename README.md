# Planevent

Fiestas por presupuesto en Ensenada. **V1 (30 dic 2026): página «en desarrollo» para registrar proveedores primero.** Clientes todavía no; solo lista de aviso. Sin pagos.

## Arquitectura
- Vercel preset **Node**, entrypoint raíz `server.js`. `vercel.json` solo con el rewrite de TallerYa, sin bloque `functions` (rompe el build si no hay funciones en `api/`). Nunca rewrite a `/server.js`: reemplaza la ruta y `/api/*` deja de llegar (lección Registro del Taller).
- Supabase proyecto **Onlyclick2**, tablas aparte `planevent_providers` y `planevent_leads` (status default `pendiente`). Ejecutar `supabase/schema.sql` completo en SQL Editor: tablas + RLS + GRANTs a `service_role` (sin GRANT da `permission denied` aunque RLS esté bien).
- Sin dependencias npm. Todo pasa por `server.js` con la llave `service_role`; la llave nunca va al navegador, a archivos ni a commits.
- Anti-spam: honeypot + rate limit simple por IP (8 envíos / 10 min, en memoria por instancia).
- Modelo futuro de contratos: independientes cliente–cada proveedor; Planevent es intermediario. La página no promete otra cosa.

## Variables en Vercel (Production)
- `SUPABASE_URL` (URL del proyecto Onlyclick2)
- `SUPABASE_SERVICE_ROLE_KEY` (llave service_role de Onlyclick2)

Copiarlas desde el dashboard de Supabase directo a Vercel; no pegarlas en chat ni en archivos.

## Despliegue
1. Repo GitHub `dustsince2026-oss/planevent` con estos archivos (sin `legacy-2026-12-21/` si se quiere repo limpio; es el prototipo anterior).
2. Supabase Onlyclick2 → SQL Editor → ejecutar `supabase/schema.sql`.
3. Vercel → proyecto nuevo desde el repo, preset **Node**. Build debe decir «Using server.js as the root entrypoint» y crear 1 función `/index`.
4. Vercel → Settings → Environment Variables: las dos de arriba. Redeploy.
5. Vercel → Domains: agregar `planevent.com.mx` y `www.planevent.com.mx`; crear en Cloudflare los registros DNS que Vercel pida. No tocar DNS de onlyclick.com.mx.
6. Verificación en vivo obligatoria: `curl -I https://planevent.com.mx` = 200; `curl https://planevent.com.mx/api/health` = `{"ok":true,...}`; registro de prueba «PRUEBA CODY BORRAR» en proveedor y cliente, confirmar filas en Supabase y borrarlas.

## Local
`npm test` corre smoke test con stub de Supabase (home, health, registro proveedor/cliente, validación, honeypot). `npm run dev` abre en puerto 3000; sin variables de Supabase la página carga pero los registros responden error 500 controlado.

## Pendiente después de v1
- Panel de aprobación de proveedores (por ahora los registros se revisan en Supabase).
- Catálogo/paquetes, contratos digitales por proveedor, pagos con Clip.
