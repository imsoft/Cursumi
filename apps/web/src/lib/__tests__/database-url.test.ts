import { describe, expect, it } from "vitest";
import { migrationUrl, poolConfig } from "../database-url";

const SUPABASE =
  "postgresql://postgres.ref:p%40ss@aws-0-us-east-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require";
const NEON = "postgresql://u:p@ep-x-pooler.us-east-1.aws.neon.tech/db?sslmode=require";

describe("migrationUrl", () => {
  it("respeta DIRECT_URL", () => {
    expect(migrationUrl({ DIRECT_URL: "postgresql://d", DATABASE_URL: SUPABASE })).toBe("postgresql://d");
  });

  it("en Supabase usa el modo sesión (5432) y conserva la contraseña", () => {
    expect(migrationUrl({ DATABASE_URL: SUPABASE })).toBe(
      "postgresql://postgres.ref:p%40ss@aws-0-us-east-1.pooler.supabase.com:5432/postgres?sslmode=require",
    );
  });

  it("en Supabase ignora la variable que deja la integración de Neon", () => {
    const url = migrationUrl({ DATABASE_URL: SUPABASE, DATABASE_URL_UNPOOLED: NEON });
    expect(url).toContain("supabase.com:5432");
  });

  it("en Neon quita el pooler", () => {
    expect(migrationUrl({ DATABASE_URL: NEON })).toBe(NEON.replace("-pooler", ""));
  });

  it("sin variables devuelve undefined", () => {
    expect(migrationUrl({})).toBeUndefined();
  });
});

describe("poolConfig", () => {
  it("sin CA deja la URL intacta", () => {
    const config = poolConfig(NEON);
    expect(config.connectionString).toBe(NEON);
    expect(config).not.toHaveProperty("ssl");
  });

  it("con CA valida el certificado y quita los parámetros SSL de la URL", () => {
    const config = poolConfig(SUPABASE, "-----BEGIN-----\\nabc\\n-----END-----");
    expect(config.connectionString).not.toContain("sslmode");
    expect(config).toHaveProperty("ssl", { ca: "-----BEGIN-----\nabc\n-----END-----" });
  });
});
