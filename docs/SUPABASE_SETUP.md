# Base de datos: Supabase

Cursumi usa Supabase solo como Postgres: Prisma se conecta por el pooler. No se usan su Auth, Storage ni Data API.

## Variables

| Variable | Valor |
|---|---|
| `DATABASE_URL` | Transaction pooler, puerto **6543**, con `?pgbouncer=true&sslmode=require` |
| `DATABASE_CA_CERT` | Certificado de Database Settings > SSL. Sin él, la app no se conecta (`self-signed certificate`) |
| `DIRECT_URL` | Opcional. Sin ella, las migraciones usan el mismo host en el puerto 5432 |

El host directo `db.<ref>.supabase.co` solo tiene IPv6 y Vercel no lo alcanza.

## Al crear el proyecto

1. Región East US (North Virginia), `us-east-1`: la misma que tenía Neon.
2. Apagar la **Data API** (API Settings). Las tablas no tienen RLS y no deben quedar expuestas.
3. Bajar el certificado SSL.

## Cambio desde Neon

Requisitos: Neon activo, proyecto de Supabase vacío y `pg_dump` 17 o más nuevo.

1. **Ensayo.** Copiar con `apps/web/scripts/copiar-base.sh`, poner las variables nuevas solo en *Preview* de Vercel y probar ahí: catálogo, ficha e iniciar sesión. Probar una compra solo si *Preview* usa llaves de prueba de Stripe; con las reales cobraría de verdad.

   `ORIGEN_URL` sale de la `DATABASE_URL` de *Production* en Vercel, sin `-pooler`: así se copia la base que usa el sitio y no otra de las que hay en Neon.
2. **Vaciar el destino** del ensayo (`drop schema public cascade; create schema public;`).
3. **Congelar Neon:** `alter database <base> set default_transaction_read_only = on;` y reiniciar el compute. Así nadie compra ni se registra en la base vieja durante el cambio. Stripe reintenta los avisos que fallen.
4. **Copiar** otra vez y revisar que el script diga "Copia completa".
5. **Cambiar** las variables en *Production* de Vercel, quitar las que haya dejado la integración de Neon y publicar.
6. **Revisar** `/api/categories`, una ficha, inicio de sesión y los avisos de Stripe pendientes.

**Volver atrás:** quitar el modo de solo lectura en Neon, regresar las variables anteriores y publicar. Lo que se haya guardado en Supabase mientras tanto habría que pasarlo a mano.

Neon se conserva sin tocar al menos dos semanas después del cambio.

## Respaldos

El plan gratuito de Supabase no incluye respaldos y pausa los proyectos tras una semana sin actividad.
