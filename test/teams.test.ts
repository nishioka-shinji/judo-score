import { describe, expect, it } from "vitest";
import { PLAYER_NAME_MAX } from "../src/client/domain";
import { moveById } from "../src/client/players-domain";
import { PLAYERS_STORAGE_KEY } from "../src/client/players-storage";
import { TEAMS_PATH } from "../src/client/route";
import { STORAGE_KEY } from "../src/client/storage";
import { TEAM_STORAGE_KEY } from "../src/client/team-storage";
import {
  type Team,
  type TeamList,
  MAX_MEMBERS,
  MAX_TEAMS,
  TEAM_NAME_MAX,
  addMember,
  addTeam,
  checkTeamRename,
  removeMember,
} from "../src/client/teams-domain";
import { TEAM_LIST_STORAGE_KEY, mergeTeamLists, parseTeamList, serializeTeamList } from "../src/client/teams-storage";

const t = (id: string, name = id, ...members: string[]): Team => ({ id, name, members });
const list = (...teams: Team[]): TeamList => ({ teams });

describe("registered teams", () => {
  it("uses its own storage key and path", () => {
    expect(TEAM_LIST_STORAGE_KEY).toBe("judo-teams:v1");
    expect(new Set([TEAM_LIST_STORAGE_KEY, PLAYERS_STORAGE_KEY, STORAGE_KEY, TEAM_STORAGE_KEY]).size).toBe(4);
    expect(TEAMS_PATH).toBe("/teams");
  });

  it("adds a team with a normalized name and no members", () => {
    const l = list();
    expect(addTeam(l, "a", "  道場\u200bA\n ")).toEqual({ ok: true, name: "道場A" });
    expect(l.teams).toEqual([t("a", "道場A")]);
  });

  it("rejects empty and repeated names and stops at the limit", () => {
    const l = list(t("a", "道場A"));
    expect(addTeam(l, "b", " \u200b ")).toEqual({ ok: false, error: "empty" });
    expect(addTeam(l, "b", " 道場A ")).toEqual({ ok: false, error: "duplicate" });
    const full = list(...Array.from({ length: MAX_TEAMS }, (_, i) => t(`t${i}`)));
    expect(addTeam(full, "x", "新しい")).toEqual({ ok: false, error: "full" });
    expect(full.teams).toHaveLength(MAX_TEAMS);
  });

  it("allows a team to keep its own name when renaming", () => {
    const l = list(t("a", "道場A"), t("b", "道場B"));
    expect(checkTeamRename(l, "a", "道場A")).toEqual({ ok: true, name: "道場A" });
    expect(checkTeamRename(l, "a", "道場B")).toEqual({ ok: false, error: "duplicate" });
  });

  it("adds and removes members in order", () => {
    const team = t("a");
    expect(addMember(team, " 山田 ")).toEqual({ ok: true, name: "山田" });
    addMember(team, "佐藤");
    expect(addMember(team, "山田")).toEqual({ ok: false, error: "duplicate" });
    expect(addMember(team, "")).toEqual({ ok: false, error: "empty" });
    expect(team.members).toEqual(["山田", "佐藤"]);
    expect(removeMember(team, "山田")).toBe(true);
    expect(removeMember(team, "山田")).toBe(false);
    expect(team.members).toEqual(["佐藤"]);
  });

  it("stops adding members at the limit", () => {
    const team = t("a", "a", ...Array.from({ length: MAX_MEMBERS }, (_, i) => `m${i}`));
    expect(addMember(team, "x")).toEqual({ ok: false, error: "full" });
    expect(team.members).toHaveLength(MAX_MEMBERS);
  });

  it("moves a team within the list", () => {
    const l = list(t("a"), t("b"));
    expect(moveById(l.teams, "a", -1)).toBe(false);
    expect(moveById(l.teams, "a", 1)).toBe(true);
    expect(l.teams.map((x) => x.id)).toEqual(["b", "a"]);
  });
});

describe("team list schema", () => {
  const raw = (...teams: unknown[]) => JSON.stringify({ version: 1, teams });

  it("treats a missing key as empty and round-trips the largest list", () => {
    expect(parseTeamList(null)).toEqual({ status: "empty", state: { teams: [] } });
    const members = Array.from({ length: MAX_MEMBERS }, (_, i) => String(i).padStart(PLAYER_NAME_MAX, "山"));
    const l = list(...Array.from({ length: MAX_TEAMS }, (_, i) => t(`t${i}`, String(i).padStart(TEAM_NAME_MAX, "道"), ...members)));
    expect(parseTeamList(serializeTeamList(l))).toEqual({ status: "ok", state: l });
  });

  it.each([
    ["broken JSON", "{"],
    ["another version", JSON.stringify({ version: 2, teams: [] })],
    ["no teams", JSON.stringify({ version: 1 })],
    ["bad id", raw(t("A-1", "道場"))],
    ["empty name", raw(t("a", ""))],
    ["unnormalized name", raw(t("a", " 道場"))],
    ["long name", raw(t("a", "道".repeat(TEAM_NAME_MAX + 1)))],
    ["no members", raw({ id: "a", name: "道場" })],
    ["bad member", raw({ id: "a", name: "道場", members: [1] })],
    ["empty member", raw(t("a", "道場", ""))],
    ["repeated member", raw(t("a", "道場", "山田", "山田"))],
    ["too many members", raw(t("a", "道場", ...Array.from({ length: MAX_MEMBERS + 1 }, (_, i) => `m${i}`)))],
    ["repeated id", raw(t("a", "道場A"), t("a", "道場B"))],
    ["repeated name", raw(t("a", "道場"), t("b", "道場"))],
    ["too many teams", raw(...Array.from({ length: MAX_TEAMS + 1 }, (_, i) => t(`t${i}`)))],
  ])("rejects %s", (_, text) => {
    expect(parseTeamList(text)).toEqual({ status: "invalid" });
  });
});

describe("merging teams with another tab", () => {
  const marks = (o: { known?: string[]; dirty?: string[]; deleted?: string[]; reordered?: boolean }) => ({
    known: new Set(o.known),
    dirty: new Set(o.dirty),
    deleted: new Set(o.deleted),
    reordered: o.reordered ?? false,
  });

  it("keeps members changed here and takes the changes of other teams", () => {
    const disk = list(t("a", "A", "山田"), t("b", "B", "佐藤"), t("c", "C"));
    const local = list(t("a", "A", "山田", "鈴木"), t("b", "B"));
    expect(mergeTeamLists(disk, local, marks({ known: ["a", "b"], dirty: ["a"] })).state).toEqual(
      list(t("a", "A", "山田", "鈴木"), t("b", "B", "佐藤"), t("c", "C")),
    );
  });

  it("does not bring back a team deleted in another tab", () => {
    const r = mergeTeamLists(list(), list(t("a", "A", "山田")), marks({ known: ["a"], dirty: ["a"] }));
    expect(r.state).toEqual(list());
  });

  it("combines the members of two teams that end up with the same name", () => {
    const r = mergeTeamLists(list(t("a", "A", "山田", "佐藤")), list(t("b", "A", "佐藤", "鈴木")), marks({ dirty: ["b"] }));
    expect(r).toEqual({ state: list(t("a", "A", "山田", "佐藤", "鈴木")), dropped: 0, merged: 1 });
  });

  it("does not exceed the limit", () => {
    const disk = list(...Array.from({ length: MAX_TEAMS }, (_, i) => t(`t${i}`)));
    const r = mergeTeamLists(disk, list(t("x")), marks({ dirty: ["x"] }));
    expect(r.dropped).toBe(1);
    expect(r.state.teams).toHaveLength(MAX_TEAMS);
  });
});
