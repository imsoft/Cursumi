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
  // Mux contesta 400 ("Failed to parse ID") a un id que no existe, no 404.
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Mux ${ruta}: ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Estado del video en Mux. Recién subido está en `preparing` durante segundos o
 * minutos según su duración: si el reproductor se monta antes, Mux contesta
 * "Video is not currently available" aunque el video esté bien.
 * `desconocido` = no se pudo consultar (sin llaves de API o id que no existe).
 */
export type EstadoVideo = "preparing" | "ready" | "errored" | "desconocido";

export type InfoVideo = { autor: string | null; estado: EstadoVideo };

/** Quién subió el video y en qué estado está, con una sola vuelta a Mux. */
export async function infoVideoMux(playbackId: string): Promise<InfoVideo> {
  const ref = await muxGet<{ data: { object?: { type: string; id: string } } }>(
    `/playback-ids/${playbackId}`,
  );
  if (ref?.data.object?.type !== "asset") return { autor: null, estado: "desconocido" };

  const asset = await muxGet<{ data: { passthrough?: string; status?: string } }>(
    `/assets/${ref.data.object.id}`,
  );
  const status = asset?.data.status;
  const estado: EstadoVideo =
    status === "ready" || status === "preparing" || status === "errored" ? status : "desconocido";

  let autor: string | null = null;
  try {
    const datos = JSON.parse(asset?.data.passthrough ?? "{}") as { userId?: unknown } | null;
    if (typeof datos?.userId === "string") autor = datos.userId;
  } catch {
    // passthrough que no es JSON: video anterior, sin autor registrado.
  }
  return { autor, estado };
}

/** `info` evita repetir la consulta a Mux cuando el llamador ya la hizo. */
export async function puedeVerVistaPrevia(
  playbackId: string,
  userId: string,
  info?: InfoVideo,
): Promise<boolean> {
  const { autor } = info ?? (await infoVideoMux(playbackId));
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
