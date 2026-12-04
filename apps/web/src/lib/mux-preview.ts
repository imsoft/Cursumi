import { prisma } from "@/lib/prisma";
import { getMuxPlaybackId } from "@/lib/video-url";

/**
 * ¿Puede este instructor ver la vista previa de este video?
 *
 * Los videos firmados no se reproducen sin token, y un token no se puede dar a
 * quien solo conoce el id: bastaría ser instructor para ver videos ajenos.
 *
 * 1. Si Mux sabe quién lo subió (`passthrough.userId`), manda eso. Cubre el
 *    asistente de curso nuevo, donde la lección aún no existe en la base.
 * 2. Si no (videos anteriores a ese campo), se mira en qué lecciones está: vale
 *    solo si TODAS son de cursos suyos. Con "alguna" bastaría pegar la URL de
 *    otro en un curso propio.
 */
const API = "https://api.mux.com/video/v1";

async function muxGet<T>(ruta: string): Promise<T | null> {
  const id = process.env.MUX_TOKEN_ID;
  const secret = process.env.MUX_TOKEN_SECRET;
  if (!id || !secret) return null;
  const res = await fetch(`${API}${ruta}`, {
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}` },
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Mux ${ruta}: ${res.status}`);
  return (await res.json()) as T;
}

/** Quién subió el video según Mux; null si el video es anterior a ese dato. */
async function quienLoSubio(playbackId: string): Promise<string | null> {
  const ref = await muxGet<{ data: { object?: { type: string; id: string } } }>(
    `/playback-ids/${playbackId}`,
  );
  if (ref?.data.object?.type !== "asset") return null;
  const asset = await muxGet<{ data: { passthrough?: string } }>(`/assets/${ref.data.object.id}`);
  try {
    const datos = JSON.parse(asset?.data.passthrough ?? "{}") as { userId?: unknown } | null;
    return typeof datos?.userId === "string" ? datos.userId : null;
  } catch {
    return null;
  }
}

export async function puedeVerVistaPrevia(playbackId: string, userId: string): Promise<boolean> {
  const autor = await quienLoSubio(playbackId);
  if (autor) return autor === userId;

  const candidatas = await prisma.lesson.findMany({
    where: { videoUrl: { contains: playbackId } },
    select: { videoUrl: true, section: { select: { course: { select: { instructorId: true } } } } },
  });
  const lecciones = candidatas.filter(
    (l) => l.videoUrl && getMuxPlaybackId(l.videoUrl) === playbackId,
  );
  return (
    lecciones.length > 0 && lecciones.every((l) => l.section.course.instructorId === userId)
  );
}
