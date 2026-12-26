import { PLAYER_NAME_MAX, normalizePlayerName } from "./domain";
import { ROSTER_ID_MAX } from "./players-domain";
import { type ListMerge, type RosterMarks, mergeNamed } from "./players-storage";
import { fail, isRecord, str } from "./storage";
import { type Team, type TeamList, MAX_MEMBERS, MAX_TEAMS, TEAM_NAME_MAX, combineTeams, teamNameKey } from "./teams-domain";

export const TEAM_LIST_STORAGE_KEY = "judo-teams:v1";
export const TEAM_LIST_VERSION = 1;

export type TeamListLoad = { status: "empty"; state: TeamList } | { status: "ok"; state: TeamList } | { status: "invalid" };

function parseMember(v: unknown): string {
  const name = str(v, PLAYER_NAME_MAX);
  if (!name || normalizePlayerName(name) !== name) fail();
  return name;
}

function parseTeam(v: unknown): Team {
  if (!isRecord(v)) fail();
  const raw = v as Record<string, unknown>;
  const id = str(raw.id, ROSTER_ID_MAX);
  if (!/^[a-z0-9]+$/.test(id)) fail();
  const name = str(raw.name, TEAM_NAME_MAX);
  if (!name || teamNameKey(name) !== name) fail();
  if (!Array.isArray(raw.members) || raw.members.length > MAX_MEMBERS) fail();
  const members = (raw.members as unknown[]).map(parseMember);
  if (new Set(members).size !== members.length) fail();
  return { id, name, members };
}

export function parseTeamList(raw: string | null): TeamListLoad {
  if (raw === null) return { status: "empty", state: { teams: [] } };
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) fail();
    const d = data as Record<string, unknown>;
    if (d.version !== TEAM_LIST_VERSION) fail();
    if (!Array.isArray(d.teams) || d.teams.length > MAX_TEAMS) fail();
    const teams = (d.teams as unknown[]).map(parseTeam);
    if (new Set(teams.map((t) => t.id)).size !== teams.length) fail();
    if (new Set(teams.map((t) => t.name)).size !== teams.length) fail();
    return { status: "ok", state: { teams } };
  } catch {
    return { status: "invalid" };
  }
}

export const serializeTeamList = (state: TeamList): string => JSON.stringify({ version: TEAM_LIST_VERSION, teams: state.teams });

export function mergeTeamLists(disk: TeamList, local: TeamList, marks: RosterMarks): ListMerge<TeamList> {
  const r = mergeNamed(disk.teams, local.teams, marks, { max: MAX_TEAMS, combine: combineTeams });
  return { ...r, state: { teams: r.state } };
}
