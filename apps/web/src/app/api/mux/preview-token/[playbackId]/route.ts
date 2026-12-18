import { NextRequest, NextResponse } from "next/server";
import { ApiError, handleApiError, requireRole, requireSession } from "@/lib/api-helpers";
import { infoVideoMux, puedeVerVistaPrevia } from "@/lib/mux-preview";
import { createMuxPlaybackToken, muxSigningConfigurado } from "@/lib/mux-token";
import { checkRateLimitAsync } from "@/lib/rate-limit";

const SIN_CACHE = { headers: { "Cache-Control": "private, no-store" } };

/**
 * Token para que el instructor vea su propio video en el editor, junto con el
 * estado del video en Mux. Mientras `estado` sea `preparing` no se da token: el
 * reproductor espera y vuelve a preguntar (ver MuxPreviewPlayer).
 */
export async function GET(_req: NextRequest, context: { params: Promise<{ playbackId: string }> }) {
  try {
    const { playbackId } = await context.params;
    const session = await requireSession();
    const rol = await requireRole(session.user.id, ["instructor", "admin"]);

    if (!/^[A-Za-z0-9]+$/.test(playbackId)) throw new ApiError(400, "Video inválido");

    // Holgado: la vista previa pregunta cada pocos segundos mientras Mux procesa.
    const limitado = await checkRateLimitAsync({
      key: `mux-preview-token:${session.user.id}`,
      limit: 600,
      windowSecs: 3600,
    });
    if (limitado) return limitado;

    const info = await infoVideoMux(playbackId);

    if (rol !== "admin" && muxSigningConfigurado()) {
      if (!(await puedeVerVistaPrevia(playbackId, session.user.id, info))) {
        throw new ApiError(403, "No puedes ver este video");
      }
    }

    if (info.estado === "preparing" || info.estado === "errored") {
      return NextResponse.json({ token: null, estado: info.estado }, SIN_CACHE);
    }

    // Sin llaves de firma los videos son públicos: no hace falta token.
    if (!muxSigningConfigurado()) {
      return NextResponse.json({ token: null, estado: info.estado }, SIN_CACHE);
    }

    const token = createMuxPlaybackToken(playbackId);
    if (!token) throw new Error("No se pudo firmar el token de vista previa");

    return NextResponse.json({ token, estado: info.estado }, SIN_CACHE);
  } catch (error) {
    return handleApiError(error);
  }
}
