import { normalizePlayerName } from "./domain";
import type { NameCheck } from "./players-domain";

export const MAX_TEAMS = 50;
export const MAX_MEMBERS = 20;
export const TEAM_NAME_MAX = 20;

export interface Team {
  id: string;
  name: string;
  members: string[];
}

export interface TeamList {
  teams: Team[];
}

export const teamNameKey = (value: string): string => normalizePlayerName(value);

export function checkTeamRename(list: TeamList, id: string, value: string): NameCheck {
  const name = teamNameKey(value);
  if (!name) return { ok: false, error: "empty" };
  if (list.teams.some((t) => t.id !== id && t.name === name)) return { ok: false, error: "duplicate" };
  return { ok: true, name };
}

export function addTeam(list: TeamList, id: string, value: string): NameCheck {
  const r = checkTeamRename(list, id, value);
  if (!r.ok) return r;
  if (list.teams.length >= MAX_TEAMS) return { ok: false, error: "full" };
  list.teams.push({ id, name: r.name, members: [] });
  return r;
}

export function addMember(team: Team, value: string): NameCheck {
  const name = normalizePlayerName(value);
  if (!name) return { ok: false, error: "empty" };
  if (team.members.includes(name)) return { ok: false, error: "duplicate" };
  if (team.members.length >= MAX_MEMBERS) return { ok: false, error: "full" };
  team.members = [...team.members, name];
  return { ok: true, name };
}

export function removeMember(team: Team, name: string): boolean {
  if (!team.members.includes(name)) return false;
  team.members = team.members.filter((m) => m !== name);
  return true;
}

export const combineTeams = (kept: Team, same: Team): Team => ({
  ...kept,
  members: [...new Set([...kept.members, ...same.members])].slice(0, MAX_MEMBERS),
});
