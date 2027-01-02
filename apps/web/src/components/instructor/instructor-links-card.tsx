"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { contar } from "@/lib/plural";
import type { InstructorLink } from "@/lib/sale-origin-server";

export function InstructorLinksCard({ code, links }: { code: string; links: InstructorLink[] }) {
  const [copied, setCopied] = useState<string | null>(null);

  if (links.length === 0) return null;

  const copy = async (link: InstructorLink) => {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(link.courseId);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // Sin permiso para copiar: el enlace está a la vista y se puede seleccionar.
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tus enlaces</CardTitle>
        <p className="text-sm text-muted-foreground">
          Comparte el enlace de cada curso. Si alguien lo abre y compra ese curso en los siguientes 30
          días, la venta queda registrada como tuya. Tu enlace y tu código no vencen.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {links.map((link) => (
          <div
            key={link.courseId}
            className="flex flex-col gap-3 rounded-lg border border-border p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="font-semibold text-foreground">{link.title}</p>
              <p className="break-all text-xs text-muted-foreground">{link.url}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {contar(link.sales, "venta", "ventas")} por este enlace
              </p>
            </div>
            <Button
              size="sm"
              className="shrink-0"
              onClick={() => copy(link)}
              aria-label={`Copiar enlace de ${link.title}`}
            >
              {copied === link.courseId ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
              {copied === link.courseId ? "Copiado" : "Copiar enlace"}
            </Button>
          </div>
        ))}
        <p className="text-sm text-muted-foreground">
          Tu código es <strong className="font-mono text-foreground">{code}</strong>. Si tu alumno cambia
          de teléfono o navegador, puede escribirlo antes de pagar y la venta también cuenta como tuya.
        </p>
      </CardContent>
    </Card>
  );
}
