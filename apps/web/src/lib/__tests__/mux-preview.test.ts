import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Solo el dueño del video puede obtener un token de vista previa. */

const findMany = vi.fn();
vi.mock("@/lib/prisma", () => ({ prisma: { lesson: { findMany } } }));

const { puedeVerVistaPrevia } = await import("@/lib/mux-preview");

function muxResponde(passthrough: string | undefined) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) =>
    Response.json(
      url.includes("/playback-ids/")
        ? { data: { object: { type: "asset", id: "asset1" } } }
        : { data: { passthrough } },
    ),
  ));
}
const leccion = (instructorId: string, id = "abc") => ({
  videoUrl: `https://stream.mux.com/${id}.m3u8`,
  section: { course: { instructorId } },
});

beforeEach(() => {
  vi.stubEnv("MUX_TOKEN_ID", "id");
  vi.stubEnv("MUX_TOKEN_SECRET", "secret");
  findMany.mockReset().mockResolvedValue([]);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("puedeVerVistaPrevia", () => {
  it("deja a quien lo subió aunque la lección no exista todavía", async () => {
    muxResponde(JSON.stringify({ platform: "cursumi", userId: "yo" }));
    expect(await puedeVerVistaPrevia("abc", "yo")).toBe(true);
  });

  it("niega a otro aunque haya pegado la URL en un curso suyo", async () => {
    muxResponde(JSON.stringify({ userId: "otro" }));
    findMany.mockResolvedValue([leccion("yo")]);
    expect(await puedeVerVistaPrevia("abc", "yo")).toBe(false);
  });

  it("video anterior sin autor: vale si está solo en cursos suyos", async () => {
    muxResponde(JSON.stringify({ platform: "cursumi" }));
    findMany.mockResolvedValue([leccion("yo"), leccion("yo")]);
    expect(await puedeVerVistaPrevia("abc", "yo")).toBe(true);
  });

  it("video anterior sin autor: niega si también está en el curso de otro", async () => {
    muxResponde(undefined);
    findMany.mockResolvedValue([leccion("yo"), leccion("otro")]);
    expect(await puedeVerVistaPrevia("abc", "yo")).toBe(false);
  });

  it("niega si nadie lo usa o si el id solo coincide en parte", async () => {
    muxResponde("no es json");
    expect(await puedeVerVistaPrevia("abc", "yo")).toBe(false);
    findMany.mockResolvedValue([leccion("yo", "abcdef")]);
    expect(await puedeVerVistaPrevia("abc", "yo")).toBe(false);
  });
});
