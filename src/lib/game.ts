// Regras de exibição, sem dependência de navegador ou servidor (testáveis).
import type { Game, Mode, Ownership, SessionConfig } from "./types";

export const MODES: Record<Mode, { name: string; rules: string }> = {
  classic: { name: "Votação Clássica", rules: "Cada pessoa vota em um jogo e pode trocar até o fim. O mais votado vence." },
  wheel: { name: "Roleta Gamer", rules: "O servidor sorteia o jogo, com chances iguais ou proporcionais aos votos." },
  battle: { name: "Battle Royale", rules: "Confrontos de dois em dois até sobrar um campeão. Número ímpar gera folga." },
  match: {
    name: "Match de Jogos",
    rules: "Avalie cada carta: Jogaria vale 2, Talvez vale 1, Não jogaria vale 0. Sem resposta não conta contra o jogo.",
  },
  chaos: { name: "Caos Total", rules: "Sem votação: o servidor escolhe um jogo entre os elegíveis." },
};

export const DEFAULT_CONFIG: SessionConfig = {
  secret: false,
  duration: 60,
  close_when_all: true,
  tie: "random",
  wheel: "equal",
  final_vote: true,
  veto: false,
  anti_repeat: "off",
  recent_count: 3,
  only_free: false,
  only_all_own: false,
  fits_players: false,
};

export const PLATFORMS: Record<string, string> = {
  steam: "Steam",
  epic: "Epic Games",
  xbox: "Xbox / Game Pass",
  ea: "EA App",
  ubisoft: "Ubisoft Connect",
  battlenet: "Battle.net",
  gog: "GOG",
  outros: "Outros",
};

export const OWNERSHIP_LABEL: Record<Ownership, string> = {
  confirmed: "Tem (visto na biblioteca)",
  declared: "Tem (informado por ele)",
  declared_not: "Não tem (informado)",
  not_in_library: "Não aparece na biblioteca",
  unknown: "Desconhecido",
};

export const EXCLUDED_LABEL = {
  veto: "Vetado",
  recent: "Jogado recentemente",
  free: "Não é gratuito",
  ownership: "Nem todos têm",
  players: "Não comporta o grupo",
} as const;

export function owns(o: Ownership | undefined): "yes" | "no" | "unknown" {
  if (o === "confirmed" || o === "declared") return "yes";
  if (o === "declared_not" || o === "not_in_library") return "no";
  return "unknown";
}

export function ownershipSummary(game: Game, memberIds: string[]) {
  const yes: string[] = [];
  const no: string[] = [];
  const unknown: string[] = [];
  for (const id of memberIds) {
    ({ yes, no, unknown })[owns(game.owners[id])].push(id);
  }
  const free = game.is_free === true;
  return {
    yes,
    no,
    unknown,
    free,
    // "Todos têm" só quando há confirmação de cada um; desconhecido não conta.
    everyone: free || (memberIds.length > 0 && yes.length === memberIds.length),
    majority: free || yes.length * 2 > memberIds.length,
  };
}

export function imageFor(game: Pick<Game, "appid" | "details">): string | null {
  if (game.details?.header_image) return game.details.header_image;
  return game.appid ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.appid}/header.jpg` : null;
}

export const storeUrl = (appid: number) => `https://store.steampowered.com/app/${appid}/`;
