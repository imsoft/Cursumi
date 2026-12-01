import { NextRequest, NextResponse } from "next/server";
import { ApiError, handleApiError, requireRole, requireSession } from "@/lib/api-helpers";
import { puedeVerVistaPrevia } from "@/lib/mux-preview";
import { createMuxPlaybackToken, muxSigningConfigurado } from "@/lib/mux-token";
import { checkRateLimitAsync } from "@/lib/rate-limit";

/** Token para que el instructor vea su propio video en el editor. */
export async function GET(_req: NextRequest, context: { params: Promise<{ playbackId: string }> }) {
  try {
    const { playbackId } = await context.params;
    const session = await requireSession();
    const rol = await requireRole(session.user.id, ["instructor", "admin"]);

    if (!/^[A-Za-z0-9]+$/.test(playbackId)) throw new ApiError(400, "Video inválido");

    const limitado = await checkRateLimitAsync({
      key: `mux-preview-token:${session.user.id}`,
      limit: 300,
      windowSecs: 3600,
    });
    if (limitado) return limitado;

    // Sin llaves de firma los videos son públicos: no hace falta token.
    if (!muxSigningConfigurado()) return NextResponse.json({ token: null });

    if (rol !== "admin" && !(await puedeVerVistaPrevia(playbackId, session.user.id))) {
      throw new ApiError(403, "No puedes ver este video");
    }

    const token = createMuxPlaybackToken(playbackId);
    if (!token) throw new Error("No se pudo firmar el token de vista previa");

    return NextResponse.json({ token }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
