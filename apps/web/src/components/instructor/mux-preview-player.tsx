"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";

const MuxPlayer = dynamic(() => import("@mux/mux-player-react"), { ssr: false });

type Estado =
  | { id: string; token: string | null; error?: undefined }
  | { id: string; error: string };

/**
 * Vista previa del video en el editor del instructor. Los videos son firmados,
 * así que el reproductor no se monta hasta tener el token: sin él Mux responde
 * 403 y el reproductor muestra "Invalid playback URL".
 */
export function MuxPreviewPlayer({ playbackId }: { playbackId: string }) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/mux/preview-token/${playbackId}`, { signal: abort.signal });
        const datos = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(datos.error ?? "No se pudo cargar la vista previa");
        setEstado({ id: playbackId, token: datos.token ?? null });
      } catch (err) {
        if (abort.signal.aborted) return;
        setEstado({
          id: playbackId,
          error: err instanceof Error ? err.message : "No se pudo cargar la vista previa",
        });
      }
    })();
    return () => abort.abort();
  }, [playbackId, intento]);

  // El estado de un video anterior (tras "Reemplazar video") no sirve para este.
  const actual = estado?.id === playbackId ? estado : null;

  if (!actual) {
    return (
      <div className="flex h-full w-full items-center justify-center" role="status">
        <p className="text-sm text-white/70">Cargando vista previa…</p>
      </div>
    );
  }

  if (actual.error !== undefined) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-4 text-center">
        <p className="text-sm text-white/80" role="alert">{actual.error}</p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            setEstado(null);
            setIntento((n) => n + 1);
          }}
        >
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <MuxPlayer
      key={playbackId}
      playbackId={playbackId}
      {...(actual.token ? { tokens: { playback: actual.token } } : {})}
      streamType="on-demand"
      className="h-full w-full"
    />
  );
}
