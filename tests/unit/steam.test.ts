import { describe, expect, it } from "vitest";
import { mapAppDetails, mapOwnedGames, parseProfileInput, safeSteamImage } from "@/lib/steam/parse";
import { ownershipSummary } from "@/lib/game";
import type { Game } from "@/lib/types";

describe("perfil Steam informado", () => {
  it("aceita URL, SteamID64 e nome personalizado", () => {
    expect(parseProfileInput("https://steamcommunity.com/id/gaben/")).toEqual({ vanity: "gaben" });
    expect(parseProfileInput("steamcommunity.com/profiles/76561197960287930")).toEqual({ steamId: "76561197960287930" });
    expect(parseProfileInput("76561197960287930")).toEqual({ steamId: "76561197960287930" });
    expect(parseProfileInput("meu_nome")).toEqual({ vanity: "meu_nome" });
  });
  it("recusa outros sites e textos inválidos", () => {
    expect(parseProfileInput("https://exemplo.com/id/x")).toBeNull();
    expect(parseProfileInput("https://steamcommunity.com/profiles/abc")).toBeNull();
    expect(parseProfileInput("a b c")).toBeNull();
  });
});

describe("biblioteca", () => {
  it("trata resposta vazia como privada, não como biblioteca vazia", () => {
    expect(mapOwnedGames({ response: {} })).toEqual({ status: "private", appids: [] });
    expect(mapOwnedGames({ response: { game_count: 1, games: [{ appid: 620 }] } })).toEqual({ status: "ok", appids: [620] });
  });
});

describe("detalhes da loja", () => {
  it("não inventa dados ausentes", () => {
    const d = mapAppDetails({});
    expect(d.genres).toBeUndefined();
    expect(d.multiplayer).toBeUndefined();
    expect(d.coop).toBeUndefined();
    expect(d.is_free).toBeUndefined();
    expect(d.price).toBeNull();
  });
  it("lê preço em reais, multiplayer e cooperativo", () => {
    const d = mapAppDetails({
      is_free: false,
      price_overview: { final_formatted: "R$ 6,79" },
      categories: [{ id: 1, description: "Multijogador" }, { id: 38, description: "Cooperativo on-line" }],
      short_description: "Jogo &amp; diversão <br>",
    });
    expect(d).toMatchObject({ price: "R$ 6,79", multiplayer: true, coop: true });
    expect(d.description).toBe("Jogo & diversão ");
  });
  it("só aceita imagens do CDN da Steam", () => {
    expect(safeSteamImage("https://shared.akamai.steamstatic.com/a.jpg")).toBeDefined();
    expect(safeSteamImage("https://malicioso.com/a.jpg")).toBeUndefined();
    expect(safeSteamImage("javascript:alert(1)")).toBeUndefined();
  });
});

describe("jogos em comum", () => {
  const game = { is_free: null, owners: { a: "confirmed", b: "declared", c: "unknown" } } as unknown as Game;
  it("não considera desconhecido como posse", () => {
    const s = ownershipSummary(game, ["a", "b", "c"]);
    expect(s).toMatchObject({ everyone: false, majority: true, unknown: ["c"], no: [] });
  });
  it("jogo gratuito vale para todos", () => {
    expect(ownershipSummary({ ...game, is_free: true }, ["a", "b", "c"]).everyone).toBe(true);
  });
});
