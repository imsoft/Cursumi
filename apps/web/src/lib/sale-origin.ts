/**
 * Origen de una venta: cómo llegó el alumno al curso.
 *
 * Quien comparte un curso usa `/courses/mi-curso?de=CODIGO` (el código es su
 * `referralCode`). Al abrirlo, el proxy guarda el código en una cookie de ESE
 * curso durante 30 días; volver a abrirlo reinicia el plazo y otro enlace del
 * mismo curso lo reemplaza, así que cuenta el último. Escribir el código antes
 * de pagar hace exactamente lo mismo (`/api/sale-code`).
 *
 * Helpers puros, sin Prisma: se usan en el proxy y en componentes de cliente.
 */
import type { SaleOrigin } from "@/generated/prisma";

export const ATTRIBUTION_PARAM = "de";
export const ATTRIBUTION_DAYS = 30;

const CODE_PATTERN = /^[A-Z0-9]{8}$/;
const COURSE_KEY_PATTERN = /^[A-Za-z0-9-]{1,200}$/;

/** El código en mayúsculas y sin espacios, o null si no tiene forma de código. */
export function normalizeCode(raw: string | null | undefined): string | null {
  const code = raw?.trim().toUpperCase() ?? "";
  return CODE_PATTERN.test(code) ? code : null;
}

/** Una cookie por curso: el enlace vale solo para el curso que se compartió. */
export function attributionCookieName(courseKey: string): string {
  return `cursumi_de_${courseKey}`;
}

export function attributionCookieOptions() {
  return {
    path: "/",
    maxAge: ATTRIBUTION_DAYS * 24 * 60 * 60,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
  };
}

/** Cookie que hay que guardar si la URL es la ficha de un curso con un código válido. */
export function attributionFromUrl(
  url: Pick<URL, "pathname" | "searchParams">,
): { cookie: string; code: string } | null {
  const courseKey = url.pathname.match(/^\/courses\/([^/]+)\/?$/)?.[1];
  const code = normalizeCode(url.searchParams.get(ATTRIBUTION_PARAM));
  if (!courseKey || !COURSE_KEY_PATTERN.test(courseKey) || !code) return null;
  return { cookie: attributionCookieName(courseKey), code };
}

export function courseShareUrl(
  baseUrl: string,
  course: { id: string; slug: string | null },
  code: string,
): string {
  return `${baseUrl.replace(/\/$/, "")}/courses/${course.slug ?? course.id}?${ATTRIBUTION_PARAM}=${code}`;
}

/** Texto para mostrar. Las ventas anteriores a este registro no tienen origen. */
export function saleOriginLabel(
  origin: SaleOrigin | null | undefined,
  audience: "instructor" | "admin",
): string {
  if (origin === "instructor_link") return audience === "instructor" ? "Tu enlace" : "Enlace del instructor";
  if (origin === "recommendation") return "Recomendación";
  if (origin === "cursumi") return "Cursumi";
  return "Sin registro";
}
