// Formato do estado devolvido pelas funções do banco.
export type Mode = "classic" | "wheel" | "battle" | "match" | "chaos";
export type Ownership = "confirmed" | "declared" | "declared_not" | "not_in_library" | "unknown";

export interface SessionConfig {
  secret: boolean;
  duration: number;
  close_when_all: boolean;
  tie: "random" | "runoff" | "host";
  wheel: "equal" | "weighted";
  final_vote: boolean;
  veto: boolean;
  anti_repeat: "off" | "exclude" | "deprioritize";
  recent_count: number;
  only_free: boolean;
  only_all_own: boolean;
  fits_players: boolean;
}

export interface GameDetails {
  description?: string;
  header_image?: string;
  genres?: string[];
  categories?: string[];
  multiplayer?: boolean;
  coop?: boolean;
  is_free?: boolean;
  price?: string | null;
  platforms?: string[];
  recommendations?: number | null;
  metacritic?: number | null;
}

export interface Game {
  id: string;
  appid: number | null;
  name: string;
  platform: string;
  max_players: number | null;
  is_free: boolean | null;
  removed: boolean;
  details: GameDetails | null;
  favorite: boolean;
  favorited_by: string[];
  owners: Record<string, Ownership>;
  wins: number;
}

export interface Member {
  id: string;
  nickname: string;
  is_host: boolean;
}

export interface Candidate {
  id: string;
  game_id: string;
  suggested_by: string | null;
  excluded_reason: "veto" | "recent" | "free" | "ownership" | "players" | null;
  vetoed: boolean;
}

export interface Matchup {
  id: string;
  a: string;
  b: string | null;
  winner: string | null;
}

export interface Round {
  id: string;
  number: number;
  kind: "classic" | "battle" | "swipe" | "final";
  status: "open" | "tiebreak" | "closed";
  candidate_ids: string[];
  data: { runoff?: boolean; tied?: string[] };
  opens_at: string;
  closes_at: string | null;
  matchups: Matchup[];
  progress: Record<string, number>;
  my_votes: Record<string, string>;
  my_swipes: Record<string, number>;
  counts: Record<string, Record<string, number>> | null;
}

export interface Ranking {
  id: string;
  score: number;
  love: number;
  maybe: number;
  no: number;
  answered: number;
}

export interface Session {
  id: string;
  status: "lobby" | "voting" | "finished" | "cancelled";
  mode: Mode;
  config: SessionConfig;
  result: {
    reveal_at?: string;
    probabilities?: Record<string, number>;
    order?: string[];
    ranking?: Ranking[];
    notes?: string[];
    tie?: string;
  };
  winner_candidate_id: string | null;
  participants: string[];
  candidates: Candidate[];
  my_veto: string | null;
  rounds: Round[];
}

export interface Room {
  id: string;
  name: string;
  color: number;
  invite_code: string;
  entries_blocked: boolean;
  approval_required: boolean;
  members_can_manage_games: boolean;
  max_members: number;
  defaults: Partial<SessionConfig>;
}

export interface MemberState {
  access: "member";
  server_now: string;
  room: Room;
  me: { member_id: string; is_host: boolean };
  members: Member[];
  pending: { id: string; nickname: string; is_claim: boolean }[];
  former: Record<string, string>;
  games: Game[];
  library: { steam_id: string; persona: string | null; status: string; game_count: number; synced_at: string } | null;
  session: Session | null;
}

export type RoomState = MemberState | { access: "pending"; room: { name: string } } | { access: "none" };
