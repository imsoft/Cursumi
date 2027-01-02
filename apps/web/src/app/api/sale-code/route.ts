import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError, requireSession } from "@/lib/api-helpers";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { attributionCookieName, attributionCookieOptions, normalizeCode } from "@/lib/sale-origin";
import { resolveCode } from "@/lib/sale-origin-server";

const bodySchema = z.object({ courseId: z.string().min(1), code: z.string().min(1).max(50) });

/**
 * El alumno escribe el código de quien le recomendó el curso. Equivale a abrir
 * su enlace: guarda la misma cookie y el checkout la lee. Sirve cuando abrió el
 * enlace en otro navegador (por ejemplo, dentro de Instagram).
 */
export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    const limited = await checkRateLimitAsync({
      key: `sale-code:${session.user.id}`,
      limit: 20,
      windowSecs: 3600,
    });
    if (limited) return limited;

    const { courseId, code } = bodySchema.parse(await req.json());
    const course = await prisma.course.findUnique({
      where: { id: courseId, status: "published" },
      select: { id: true, slug: true, instructorId: true, instructor: { select: { name: true } } },
    });
    if (!course) return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 });

    const match = await resolveCode(code, course, session.user.id);
    if (!match) {
      return NextResponse.json({ error: "Ese código no es válido para esta compra" }, { status: 422 });
    }

    // Solo se dice el nombre del instructor, que ya es público en la ficha.
    const res = NextResponse.json({
      instructorName: match.origin === "instructor_link" ? course.instructor.name : null,
    });
    res.cookies.set(
      attributionCookieName(course.slug ?? course.id),
      normalizeCode(code)!,
      attributionCookieOptions(),
    );
    return res;
  } catch (error) {
    return handleApiError(error);
  }
}
