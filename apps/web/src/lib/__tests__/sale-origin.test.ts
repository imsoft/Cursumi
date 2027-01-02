import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Origen de cada venta: el enlace `?de=CODIGO` guarda una cookie por curso y el
 * checkout la convierte en origen + dueño del código. La comisión NO cambia.
 */

const USERS: Record<string, string> = { INSTRUC1: "inst-1", AMIGO222: "amigo-1", ALUMNO33: "alumno-1" };
const COURSE = {
  id: "curso-1", slug: "mi-curso", instructorId: "inst-1", title: "Curso", price: 180, imageUrl: null,
  instructor: { name: "Ana", instructorProfile: null },
};

const db = vi.hoisted(() => ({
  pending: null as Record<string, unknown> | null,
  created: [] as Record<string, unknown>[],
  updated: [] as Record<string, unknown>[],
}));
const stripeSessions = vi.hoisted(() => ({
  create: vi.fn(async () => ({ id: "cs_nueva", url: "https://stripe.test/nueva" })),
  retrieve: vi.fn(async () => ({ status: "open", url: "https://stripe.test/abierta" })),
  expire: vi.fn(async () => ({})),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async ({ where }: { where: { referralCode?: string } }) => {
        const id = where.referralCode ? USERS[where.referralCode] : undefined;
        return id ? { id, name: "Nombre privado", referralCode: where.referralCode } : null;
      }),
    },
    course: { findUnique: vi.fn(async () => COURSE) },
    enrollment: { findUnique: vi.fn(async () => null) },
    siteSetting: { findUnique: vi.fn(async () => null) },
    transaction: {
      findFirst: vi.fn(async () => db.pending),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { db.created.push(data); return { id: "t1" }; }),
      update: vi.fn(async (args: Record<string, unknown>) => { db.updated.push(args); return {}; }),
    },
  },
}));
vi.mock("@/lib/stripe", async (original) => ({
  ...(await original<typeof import("@/lib/stripe")>()),
  stripe: { checkout: { sessions: stripeSessions } },
}));
vi.mock("@/lib/notification-helpers", () => ({ notifyEnrollment: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimitAsync: vi.fn(async () => null) }));
vi.mock("@/lib/api-helpers", async (original) => ({
  ...(await original<typeof import("@/lib/api-helpers")>()),
  requireSession: vi.fn(async () => ({ user: { id: "alumno-1" } })),
}));

const { attributionFromUrl, courseShareUrl, saleOriginLabel } = await import("@/lib/sale-origin");
const { proxy } = await import("@/proxy");
const { POST: checkout } = await import("@/app/api/payments/checkout/route");
const { POST: saleCode } = await import("@/app/api/sale-code/route");

const post = (path: string, body: unknown, cookie?: string) =>
  new NextRequest(`https://cursumi.test${path}`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: cookie ? { cookie } : {},
  });
const buy = (cookie?: string) => checkout(post("/api/payments/checkout", { courseId: "curso-1" }, cookie));

beforeEach(() => {
  db.pending = null;
  db.created.length = 0;
  db.updated.length = 0;
  vi.clearAllMocks();
});

describe("enlace compartido", () => {
  it("solo cuenta en la ficha de un curso y con un código bien formado", () => {
    const at = (path: string) => attributionFromUrl(new URL(path, "https://cursumi.test"));
    expect(at("/courses/mi-curso?de=instruc1")).toEqual({ cookie: "cursumi_de_mi-curso", code: "INSTRUC1" });
    expect(at("/courses?de=INSTRUC1")).toBeNull();
    expect(at("/blog/mi-curso?de=INSTRUC1")).toBeNull();
    expect(at("/courses/mi-curso")).toBeNull();
    expect(at("/courses/mi-curso?de=x;path=/")).toBeNull();
    expect(at("/courses/a%3Bb?de=INSTRUC1")).toBeNull();
  });

  it("el proxy guarda la cookie 30 días y no la toca sin código", async () => {
    const res = await proxy(new NextRequest("https://cursumi.test/courses/mi-curso?de=INSTRUC1"));
    expect(res.cookies.get("cursumi_de_mi-curso")).toMatchObject({ value: "INSTRUC1", maxAge: 2592000, httpOnly: true });
    const plain = await proxy(new NextRequest("https://cursumi.test/courses/mi-curso"));
    expect(plain.cookies.getAll()).toHaveLength(0);
  });

  it("arma el enlace con el slug, o con el id si no hay", () => {
    expect(courseShareUrl("https://cursumi.com/", COURSE, "INSTRUC1")).toBe("https://cursumi.com/courses/mi-curso?de=INSTRUC1");
    expect(courseShareUrl("https://cursumi.com", { id: "c9", slug: null }, "INSTRUC1")).toBe("https://cursumi.com/courses/c9?de=INSTRUC1");
  });

  it("las ventas anteriores se muestran sin registro", () => {
    expect(saleOriginLabel(null, "admin")).toBe("Sin registro");
    expect(saleOriginLabel("instructor_link", "instructor")).toBe("Tu enlace");
  });
});

describe("origen al pagar", () => {
  it.each([
    ["enlace del instructor", "cursumi_de_mi-curso=INSTRUC1", "instructor_link", "inst-1"],
    ["enlace con el id del curso", "cursumi_de_curso-1=INSTRUC1", "instructor_link", "inst-1"],
    ["recomendación de otra persona", "cursumi_de_mi-curso=AMIGO222", "recommendation", "amigo-1"],
    ["sin enlace", undefined, "cursumi", null],
    ["enlace de otro curso", "cursumi_de_otro-curso=INSTRUC1", "cursumi", null],
    ["código propio", "cursumi_de_mi-curso=ALUMNO33", "cursumi", null],
    ["código que no existe", "cursumi_de_mi-curso=NOEXISTE", "cursumi", null],
  ])("%s", async (_name, cookie, origin, originUserId) => {
    expect((await buy(cookie)).status).toBe(200);
    // El reparto es el de siempre (15/85) venga de donde venga.
    expect(db.created).toEqual([
      expect.objectContaining({ origin, originUserId, feePercent: 15, platformFee: 2700, instructorAmount: 15300 }),
    ]);
  });

  it("reutiliza el pago a medias si el origen es el mismo", async () => {
    db.pending = { id: "t0", stripeSessionId: "cs_0", couponCode: null, origin: "instructor_link", originUserId: "inst-1" };
    expect(await (await buy("cursumi_de_mi-curso=INSTRUC1")).json()).toEqual({ url: "https://stripe.test/abierta" });
    expect(db.created).toHaveLength(0);
  });

  it("si vuelve por otro enlace, cancela el pago a medias y crea uno nuevo", async () => {
    db.pending = { id: "t0", stripeSessionId: "cs_0", couponCode: null, origin: "cursumi", originUserId: null };
    await buy("cursumi_de_mi-curso=INSTRUC1");
    expect(stripeSessions.expire).toHaveBeenCalledWith("cs_0");
    expect(db.updated).toEqual([{ where: { id: "t0" }, data: { status: "failed" } }]);
    expect(db.created).toEqual([expect.objectContaining({ origin: "instructor_link" })]);
  });
});

describe("código escrito antes de pagar", () => {
  const apply = (code: string) => saleCode(post("/api/sale-code", { courseId: "curso-1", code }));

  it("guarda la misma cookie que el enlace y confirma el nombre del instructor", async () => {
    const res = await apply(" instruc1 ");
    expect(await res.json()).toEqual({ instructorName: "Ana" });
    expect(res.cookies.get("cursumi_de_mi-curso")?.value).toBe("INSTRUC1");
  });

  it("no revela el nombre de quien recomienda", async () => {
    expect(await (await apply("AMIGO222")).json()).toEqual({ instructorName: null });
  });

  it("rechaza códigos inexistentes y el propio", async () => {
    for (const code of ["NOEXISTE", "ALUMNO33", "abc"]) {
      const res = await apply(code);
      expect(res.status).toBe(422);
      expect(res.cookies.getAll()).toHaveLength(0);
    }
  });
});
