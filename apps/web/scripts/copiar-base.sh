#!/usr/bin/env bash
# Copia la base completa (esquema public) de un Postgres a otro VACÍO y compara
# el número de filas de cada tabla. No modifica el origen.
#
#   ORIGEN_URL=... DESTINO_URL=... scripts/copiar-base.sh respaldo.dump
#
# Usa conexiones directas o en modo sesión (puerto 5432), nunca el pooler en
# modo transacción. pg_dump debe ser de la versión del origen o más nueva.
set -euo pipefail

: "${ORIGEN_URL:?Falta ORIGEN_URL}" "${DESTINO_URL:?Falta DESTINO_URL}"
archivo="${1:?Falta el archivo de respaldo}"
umask 077 # el respaldo trae datos personales
trabajo="$(mktemp -d)"
trap 'rm -rf "$trabajo"' EXIT

tablas=$(psql "$DESTINO_URL" -XAtc "select count(*) from pg_tables where schemaname = 'public'")
if [ "$tablas" != "0" ]; then
  echo "El destino ya tiene $tablas tablas en public. No se copió nada." >&2
  exit 1
fi

contar() {
  psql "$1" -XAt -v ON_ERROR_STOP=1 <<'SQL'
select format('select %L || '' '' || count(*) from public.%I;', tablename, tablename)
from pg_tables where schemaname = 'public' order by tablename \gexec
SQL
}

pg_dump "$ORIGEN_URL" --format=custom --schema=public --no-owner --no-acl --file="$archivo"
# Supabase ya trae el esquema public; crearlo de nuevo daría error.
pg_restore --list "$archivo" | grep -vE ' (SCHEMA|COMMENT) - (public|SCHEMA public) ' > "$trabajo/lista"
pg_restore --dbname="$DESTINO_URL" --use-list="$trabajo/lista" --no-owner --no-acl \
  --single-transaction --exit-on-error "$archivo"

# Supabase da permisos a estos roles sobre las tablas nuevas de public, y con
# eso su API pública podría leerlas. Cursumi solo entra con su propio usuario.
psql "$DESTINO_URL" -Xq -v ON_ERROR_STOP=1 <<'SQL'
do $$
declare rol text;
begin
  for rol in select rolname from pg_roles where rolname in ('anon', 'authenticated') loop
    execute format('revoke all on all tables in schema public from %I', rol);
    execute format('revoke all on all sequences in schema public from %I', rol);
    execute format('revoke all on all functions in schema public from %I', rol);
    execute format('alter default privileges in schema public revoke all on tables from %I', rol);
    execute format('alter default privileges in schema public revoke all on sequences from %I', rol);
    execute format('alter default privileges in schema public revoke all on functions from %I', rol);
  end loop;
end $$;
analyze;
SQL

contar "$ORIGEN_URL" > "$trabajo/origen"
contar "$DESTINO_URL" > "$trabajo/destino"
if diff "$trabajo/origen" "$trabajo/destino"; then
  echo "Copia completa: $(wc -l < "$trabajo/destino" | tr -d ' ') tablas con las mismas filas."
else
  echo "Hay tablas con distinto número de filas (arriba). No cambies el sitio todavía." >&2
  exit 1
fi
