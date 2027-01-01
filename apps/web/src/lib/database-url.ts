/**
 * Conexión a Postgres. Funciones puras: las usan el runtime (`prisma.ts`) y el
 * CLI de Prisma (`prisma.config.ts`). Sirven igual con Supabase que con Neon.
 */

/** Conexiones por instancia: el pooler de Supabase reparte pocas entre todas. */
const MAX_CONEXIONES = 5;

const SSL_PARAMS = ["sslmode", "sslrootcert", "uselibpqcompat"];

/**
 * Supabase firma su certificado con una CA propia, que Node no conoce. Con
 * `DATABASE_CA_CERT` (el PEM que se baja en Database Settings) se valida el
 * servidor contra ella. Los parámetros SSL de la URL se quitan porque `pg` les
 * da prioridad sobre la opción `ssl`.
 */
export function poolConfig(connectionString: string, caCert?: string) {
  const base = { max: MAX_CONEXIONES, connectionTimeoutMillis: 10_000 };
  const ca = caCert?.trim().replace(/\\n/g, "\n");
  if (!ca) return { ...base, connectionString };

  const url = new URL(connectionString);
  for (const param of SSL_PARAMS) url.searchParams.delete(param);
  return { ...base, connectionString: url.toString(), ssl: { ca } };
}

/**
 * URL para `prisma migrate`, que necesita una sesión completa y no funciona con
 * un pooler en modo transacción.
 *
 * - `DIRECT_URL` manda si existe.
 * - Supabase: mismo host del pooler en el puerto 5432 (modo sesión). El host
 *   directo `db.<ref>.supabase.co` solo tiene IPv6 y Vercel no lo alcanza.
 * - Neon: `DATABASE_URL_UNPOOLED`, o la misma URL sin `-pooler`.
 *
 * Supabase se revisa antes que `DATABASE_URL_UNPOOLED`: si esa variable de la
 * integración de Neon se queda en Vercel, las migraciones irían a la base vieja.
 */
export function migrationUrl(
  env: Record<string, string | undefined>,
): string | undefined {
  if (env.DIRECT_URL) return env.DIRECT_URL;
  const runtime = env.DATABASE_URL;

  if (runtime?.includes(".pooler.supabase.com")) {
    const url = new URL(runtime);
    url.port = "5432";
    url.searchParams.delete("pgbouncer");
    return url.toString();
  }

  return env.DATABASE_URL_UNPOOLED || runtime?.replace("-pooler.", ".");
}
