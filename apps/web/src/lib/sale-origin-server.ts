import type { SaleOrigin } from "@/generated/prisma";
import { prisma } from "./prisma";
import { ensureReferralCode, resolveReferralCode } from "./referral";
import { attributionCookieName, courseShareUrl, normalizeCode } from "./sale-origin";

type CourseRef = { id: string; slug: string | null; instructorId: string };
type CookieReader = { get(name: string): { value: string } | undefined };

export type ResolvedOrigin = { origin: SaleOrigin; originUserId: string | null };

const FROM_CURSUMI: ResolvedOrigin = { origin: "cursumi", originUserId: null };

/** A quién se le reconoce la venta con ese código; null si no existe o es del propio comprador. */
export async function resolveCode(
  rawCode: string | null | undefined,
  course: CourseRef,
  buyerId: string,
): Promise<{ origin: SaleOrigin; originUserId: string } | null> {
  const code = normalizeCode(rawCode);
  if (!code) return null;
  const owner = await resolveReferralCode(code);
  if (!owner || owner.id === buyerId) return null;
  return {
    origin: owner.id === course.instructorId ? "instructor_link" : "recommendation",
    originUserId: owner.id,
  };
}

/**
 * Origen de una compra a partir de las cookies del alumno. Un código inválido
 * nunca frena el pago: la venta cuenta como de Cursumi.
 */
export async function resolveSaleOrigin(input: {
  cookies: CookieReader;
  course: CourseRef;
  buyerId: string;
}): Promise<ResolvedOrigin> {
  const { cookies, course, buyerId } = input;
  // La ficha abre igual con el slug que con el id, así que se revisan los dos.
  const raw =
    (course.slug ? cookies.get(attributionCookieName(course.slug)) : undefined) ??
    cookies.get(attributionCookieName(course.id));
  return (await resolveCode(raw?.value, course, buyerId)) ?? FROM_CURSUMI;
}

export type InstructorLink = { courseId: string; title: string; url: string; sales: number };

/** Enlaces del instructor a sus cursos publicados de paga, con las ventas que trajo cada uno. */
export async function getInstructorLinks(
  instructorId: string,
): Promise<{ code: string; links: InstructorLink[] }> {
  const [code, courses, sales] = await Promise.all([
    ensureReferralCode(instructorId),
    prisma.course.findMany({
      where: { instructorId, status: "published", price: { gt: 0 } },
      select: { id: true, slug: true, title: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.transaction.groupBy({
      by: ["courseId"],
      where: { status: "completed", origin: "instructor_link", originUserId: instructorId },
      _count: true,
    }),
  ]);
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://cursumi.com";
  return {
    code,
    links: courses.map((c) => ({
      courseId: c.id,
      title: c.title,
      url: courseShareUrl(baseUrl, c, code),
      sales: sales.find((s) => s.courseId === c.id)?._count ?? 0,
    })),
  };
}
