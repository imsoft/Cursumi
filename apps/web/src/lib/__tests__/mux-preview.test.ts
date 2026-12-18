import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Solo el dueño del video puede obtener un token de vista previa. */

const findMany = vi.fn();
vi.mock("@/lib/prisma", () => ({ prisma: { lesson: { findMany } } }));

const { puedeVerVistaPrevia, infoVideoMux } = await import("@/lib/mux-preview");

function muxResponde(passthrough: string | undefined, status = "ready") {
  vi.stubGlobal("fetch", vi.fn(async (url: string) =>
    Response.json(
      url.includes("/playback-ids/")
        ? { data: { object: { type: "asset", id: "asset1" } } }
        : { data: { passthrough, status } },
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

describe("infoVideoMux", () => {
  it("avisa que el video sigue procesándose", async () => {
    muxResponde(JSON.stringify({ userId: "yo" }), "preparing");
    expect(await infoVideoMux("abc")).toEqual({ autor: "yo", estado: "preparing" });
  });

  it("distingue listo y fallido", async () => {
    muxResponde(undefined, "ready");
    expect((await infoVideoMux("abc")).estado).toBe("ready");
    muxResponde(undefined, "errored");
    expect((await infoVideoMux("abc")).estado).toBe("errored");
  });

  it("id que Mux no conoce: estado desconocido, sin autor", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    expect(await infoVideoMux("abc")).toEqual({ autor: null, estado: "desconocido" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 400 })));
    expect(await infoVideoMux("abc")).toEqual({ autor: null, estado: "desconocido" });
  });

  it("reutiliza la consulta que ya hizo el llamador", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(await puedeVerVistaPrevia("abc", "yo", { autor: "yo", estado: "ready" })).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
