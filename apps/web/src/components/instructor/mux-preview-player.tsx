"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";

const MuxPlayer = dynamic(() => import("@mux/mux-player-react"), { ssr: false });

type EstadoMux = "preparing" | "ready" | "errored" | "desconocido";

type Estado =
  | { tipo: "cargando" }
  | { tipo: "procesando" }
  | { tipo: "listo"; token: string | null }
  | { tipo: "fallo-mux" }
  | { tipo: "error"; mensaje: string };

/** Pausa entre consultas mientras Mux procesa: rápida al principio, luego más espaciada. */
function pausaMs(intento: number): number {
  return intento < 12 ? 5_000 : 10_000;
}

/** Tras este tiempo se deja de preguntar sola y se ofrece reintentar a mano. */
const ESPERA_MAXIMA_MS = 20 * 60 * 1000;

/**
 * Vista previa del video en el editor del instructor.
 *
 * Dos cosas tienen que estar antes de montar el reproductor:
 * - El token: los videos son firmados y sin él Mux responde 403.
 * - Que Mux haya terminado de procesar el video. Recién subido está en
 *   `preparing`, y si el reproductor se monta antes muestra "Video is not
 *   currently available" aunque el video esté bien. Aquí se espera en silencio
 *   y se monta solo cuando está listo, sin que el instructor recargue.
 */
export function MuxPreviewPlayer({ playbackId }: { playbackId: string }) {
  const [estado, setEstado] = useState<{ id: string; valor: Estado } | null>(null);
  const [ronda, setRonda] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const inicio = Date.now();
    const poner = (valor: Estado) => {
      if (!abort.signal.aborted) setEstado({ id: playbackId, valor });
    };

    const consultar = async (intento: number) => {
      try {
        const res = await fetch(`/api/mux/preview-token/${playbackId}`, { signal: abort.signal });
        const datos = (await res.json().catch(() => ({}))) as {
          token?: string | null;
          estado?: EstadoMux;
          error?: string;
        };
        if (!res.ok) throw new Error(datos.error ?? "No se pudo cargar la vista previa");

        if (datos.estado === "errored") return poner({ tipo: "fallo-mux" });

        if (datos.estado === "preparing") {
          if (Date.now() - inicio > ESPERA_MAXIMA_MS) {
            return poner({
              tipo: "error",
              mensaje: "El video sigue procesándose. Vuelve a intentar en unos minutos.",
            });
          }
          poner({ tipo: "procesando" });
          timer = setTimeout(() => consultar(intento + 1), pausaMs(intento));
          return;
        }

        poner({ tipo: "listo", token: datos.token ?? null });
      } catch (err) {
        if (abort.signal.aborted) return;
        poner({
          tipo: "error",
          mensaje: err instanceof Error ? err.message : "No se pudo cargar la vista previa",
        });
      }
    };

    consultar(0);
    return () => {
      abort.abort();
      if (timer) clearTimeout(timer);
    };
  }, [playbackId, ronda]);

  // El estado de un video anterior (tras "Reemplazar video") no sirve para este.
  const actual = estado?.id === playbackId ? estado.valor : { tipo: "cargando" as const };
  const reintentar = () => {
    setEstado(null);
    setRonda((n) => n + 1);
  };

  if (actual.tipo === "cargando") {
    return <Aviso texto="Cargando vista previa…" />;
  }

  if (actual.tipo === "procesando") {
    return (
      <Aviso
        texto="Procesando el video…"
        detalle="Mux está preparándolo para reproducirse. Según la duración puede tardar unos minutos; se mostrará aquí solo, no necesitas recargar."
        pulso
      />
    );
  }

  if (actual.tipo === "fallo-mux") {
    return (
      <Aviso
        texto="No se pudo procesar este video."
        detalle="Usa «Reemplazar video» para subirlo de nuevo. Si vuelve a pasar, prueba exportarlo como MP4."
        alerta
      />
    );
  }

  if (actual.tipo === "error") {
    return (
      <Aviso texto={actual.mensaje} alerta>
        <Button type="button" variant="secondary" size="sm" onClick={reintentar}>
          Reintentar
        </Button>
      </Aviso>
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

function Aviso({
  texto,
  detalle,
  alerta,
  pulso,
  children,
}: {
  texto: string;
  detalle?: string;
  alerta?: boolean;
  pulso?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center"
      role={alerta ? "alert" : "status"}
    >
      {pulso && <span className="mb-1 h-2.5 w-2.5 animate-pulse rounded-full bg-white/70" aria-hidden />}
      <p className="text-sm font-medium text-white/85">{texto}</p>
      {detalle && <p className="max-w-sm text-xs text-white/60">{detalle}</p>}
      {children && <div className="mt-1">{children}</div>}
    </div>
  );
}
