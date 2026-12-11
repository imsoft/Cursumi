"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { SocialIcon } from "@/components/social-icon";
import { SOCIAL_LINK_DEFAULTS, type SocialLink } from "@/lib/social-links-config";

const footerNav = [
  { label: "Cursos", href: "/courses" },
  { label: "Cómo funciona", href: "/how-it-works" },
  { label: "Precios", href: "/pricing" },
  { label: "Para instructores", href: "/instructors" },
  { label: "Para empresas", href: "/business" },
  { label: "Contacto", href: "/contact" },
];

const legalNav = [
  { label: "Privacidad", href: "/privacy" },
  { label: "Términos de uso", href: "/terms" },
  { label: "Cookies", href: "/cookies" },
  { label: "Reembolsos", href: "/refunds" },
  { label: "Para instructores", href: "/instructor-terms" },
  { label: "Propiedad intelectual", href: "/copyright" },
  { label: "Uso de IA", href: "/ai" },
];

export const Footer = () => {
  const [socialLinks, setSocialLinks] = useState<SocialLink[]>([]);

  useEffect(() => {
    fetch("/api/social-links")
      .then((r) => r.json())
      .then((data: SocialLink[]) => {
        if (Array.isArray(data) && data.length > 0) {
          setSocialLinks(data);
        } else {
          setSocialLinks(SOCIAL_LINK_DEFAULTS.filter((l) => l.visible));
        }
      })
      .catch(() => {
        setSocialLinks(SOCIAL_LINK_DEFAULTS.filter((l) => l.visible));
      });
  }, []);

  return (
    <footer className="border-t border-border bg-background/80">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-3">
          <Link href="/" className="inline-block">
            <Image
              src="/logos/cursumi.svg"
              alt="Cursumi"
              width={160}
              height={48}
              className="h-10 w-auto"
            />
          </Link>
          <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
            Cursos en video y eventos en vivo con instructores validados y soporte
            completo para conectar talento con oportunidades reales.
          </p>
          {/* Social icons row */}
          {socialLinks.length > 0 && (
            <div className="flex items-center gap-3 pt-1">
              {socialLinks.map((link) => (
                <a
                  key={link.key}
                  href={link.url}
                  target={link.key === "email" ? undefined : "_blank"}
                  rel={link.key === "email" ? undefined : "noopener noreferrer"}
                  className="text-muted-foreground transition-colors hover:text-foreground"
                  aria-label={link.label}
                >
                  <SocialIcon platform={link.key} className="h-5 w-5" />
                </a>
              ))}
            </div>
          )}
          <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">
            &copy; {new Date().getFullYear()} Cursumi
          </p>
        </div>
        <div className="grid grid-cols-2 gap-6 text-sm text-muted-foreground sm:grid-cols-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">
              Navegación
            </p>
            <ul className="mt-3 space-y-2">
              {footerNav.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    className="transition hover:text-foreground"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">
              Legal
            </p>
            <ul className="mt-3 space-y-2">
              {legalNav.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    className="transition hover:text-foreground"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">
              Redes
            </p>
            <ul className="mt-3 space-y-2">
              {socialLinks.map((link) => (
                <li key={link.key}>
                  <a
                    href={link.url}
                    target={link.key === "email" ? undefined : "_blank"}
                    rel={link.key === "email" ? undefined : "noopener noreferrer"}
                    className="flex items-center gap-2 transition hover:text-foreground"
                  >
                    <SocialIcon platform={link.key} className="h-3.5 w-3.5" />
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 pb-6 text-xs text-muted-foreground/60">
        Desarrollado por{" "}
        <a
          href="https://www.imsoft.io/es"
          target="_blank"
          rel="noopener"
          className="underline-offset-4 transition hover:text-foreground hover:underline"
        >
          imSoft
        </a>
      </div>
    </footer>
  );
};
