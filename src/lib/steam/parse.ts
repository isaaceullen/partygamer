// Interpretação das respostas da Steam. Campos ausentes permanecem ausentes.
import type { GameDetails } from "../types";

export type ProfileRef = { steamId: string } | { vanity: string };

/** Aceita URL do perfil, SteamID64 ou nome personalizado. */
export function parseProfileInput(input: string): ProfileRef | null {
  const text = input.trim();
  const url = text.match(/^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/(profiles|id)\/([^/?#]+)/i);
  const value = url ? url[2] : text;
  if (/^7656119\d{10}$/.test(value)) return { steamId: value };
  if (url?.[1].toLowerCase() === "profiles") return null;
  return /^[A-Za-z0-9_-]{2,32}$/.test(value) ? { vanity: value } : null;
}

export function safeSteamImage(url: unknown): string | undefined {
  if (typeof url !== "string") return undefined;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname.endsWith(".steamstatic.com") ? url : undefined;
  } catch {
    return undefined;
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function mapAppDetails(d: any): GameDetails {
  const ids: number[] = (d.categories ?? []).map((c: any) => Number(c.id));
  const has = (...wanted: number[]) => (d.categories ? wanted.some((w) => ids.includes(w)) : undefined);
  return {
    description: typeof d.short_description === "string" ? decode(d.short_description) : undefined,
    header_image: safeSteamImage(d.header_image),
    genres: d.genres?.map((g: any) => String(g.description)),
    categories: d.categories?.map((c: any) => String(c.description)),
    multiplayer: has(1, 36, 49),
    coop: has(9, 38, 39),
    is_free: typeof d.is_free === "boolean" ? d.is_free : undefined,
    price: d.is_free ? "Gratuito" : (d.price_overview?.final_formatted ?? null),
    platforms: d.platforms ? Object.keys(d.platforms).filter((p) => d.platforms[p]) : undefined,
    recommendations: d.recommendations?.total ?? null,
    metacritic: d.metacritic?.score ?? null,
  };
}

/** GetOwnedGames devolve um objeto vazio quando a biblioteca é privada: isso NÃO é biblioteca vazia. */
export function mapOwnedGames(body: any): { status: "ok" | "private"; appids: number[] } {
  const games = body?.response?.games;
  if (!Array.isArray(games) || games.length === 0) return { status: "private", appids: [] };
  return { status: "ok", appids: games.map((g: any) => Number(g.appid)).filter((n) => Number.isInteger(n) && n > 0) };
}

function decode(text: string) {
  return text
    .replace(/<[^>]*>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .slice(0, 600);
}
