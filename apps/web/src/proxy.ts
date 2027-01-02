import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { esRutaProtegida } from "@/lib/rutas-protegidas";
import { attributionCookieOptions, attributionFromUrl } from "@/lib/sale-origin";

/**
 * Proxy para Next.js 16+ (antes "middleware").
 *
 * Tres responsabilidades:
 *  1. Guarda rápida de auth en el edge (solo comprueba la cookie; el layout valida
 *     la sesión real).
 *  2. Content-Security-Policy estricta basada en un nonce por request: elimina
 *     `'unsafe-inline'` de los scripts. Solo se ejecutan los scripts con el nonce
 *     (Next lo aplica a los suyos al leer la CSP del header del request) y los que
 *     estos carguen vía `'strict-dynamic'`.
 *  3. Recordar 30 días el código de quien compartió un curso (`/courses/x?de=CODIGO`).
 *     Se hace aquí y no en el navegador porque Safari borra a los 7 días las
 *     cookies escritas con JavaScript.
 *
 * Notas CSP:
 *  - `'wasm-unsafe-eval'` en lugar de `'unsafe-eval'`: permite compilar
 *    WebAssembly (lo necesitan reproductores de video como Mux) pero NO
 *    ejecutar texto como código, que es el vector que interesa cerrar. Lo
 *    único que en el bundle usaba `Function(...)` era el polyfill de core-js
 *    para obtener el objeto global, y está al final de una cadena `||`: en
 *    cualquier navegador moderno `globalThis` resuelve antes y no llega a
 *    evaluarse.
 *  - Los hosts (Stripe, Turnstile) son fallback para navegadores CSP2 sin
 *    `'strict-dynamic'`; en CSP3 se ignoran y la confianza se propaga por nonce.
 *  - `style-src` mantiene `'unsafe-inline'` (estilos inline de Next/Tailwind).
 *  - JSON-LD (`application/ld+json`) es un data block: CSP no lo bloquea.
 */
function buildCsp(nonce: string): string {
  const isProd = process.env.NODE_ENV === "production";
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval' blob: https://challenges.cloudflare.com https://js.stripe.com`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' blob: data: https://images.unsplash.com https://res.cloudinary.com https://image.mux.com https://*.googleusercontent.com`,
    `media-src 'self' blob: data: https://stream.mux.com`,
    `worker-src 'self' blob:`,
    `connect-src 'self' blob: https://challenges.cloudflare.com https://api.stripe.com https://api.cloudinary.com *.sentry.io https://storage.googleapis.com https://*.storage.googleapis.com https://*.googleapis.com https://api.mux.com https://upload.mux.com https://*.mux.com`,
    `frame-src 'self' https://challenges.cloudflare.com https://js.stripe.com`,
    `font-src 'self' data:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    ...(isProd ? [`upgrade-insecure-requests`] : []),
  ].join("; ");
}

export async function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce);

  const sessionCookie = getSessionCookie(request);
  const pathname = request.nextUrl.pathname;

  // Rutas que requieren autenticación (cookie presente; el layout valida la
  // sesión real). La comparación respeta los límites de ruta — ver
  // lib/rutas-protegidas.ts.
  if (esRutaProtegida(pathname) && !sessionCookie) {
    const redirect = NextResponse.redirect(new URL("/login", request.url));
    redirect.headers.set("Content-Security-Policy", csp);
    return redirect;
  }

  // NOTA: No redirigimos las rutas públicas (/, /login, /signup…) al dashboard
  // basándonos solo en la existencia de la cookie. Las páginas públicas ya
  // redirigen al dashboard por su cuenta usando la sesión validada (getSessionSafe).

  // El nonce y la CSP van en los headers del REQUEST para que Next aplique el
  // nonce a sus propios scripts durante el render.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);

  const attribution = attributionFromUrl(request.nextUrl);
  if (attribution) {
    response.cookies.set(attribution.cookie, attribution.code, attributionCookieOptions());
  }
  return response;
}

export const config = {
  matcher: [
    /*
     * Todas las rutas excepto API y assets estáticos (la CSP no aplica a JSON/binarios).
     */
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
