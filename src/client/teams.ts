import { PLAYER_NAME_MAX, normalizePlayerName } from "./domain";
import { attachSuggest, comboAttrs } from "./player-suggest";
import { type NameCheck, moveById, suggestNames } from "./players-domain";
import { PLAYERS_STORAGE_KEY, rosterCache } from "./players-storage";
import { PLAYERS_PATH, feedbackRedirect } from "./route";
import {
  type Team,
  MAX_MEMBERS,
  MAX_TEAMS,
  TEAM_NAME_MAX,
  addMember,
  addTeam,
  checkTeamRename,
  removeMember,
  teamNameKey,
} from "./teams-domain";
import { TeamBook } from "./teams-persist";
import {
  $,
  NO_STORAGE_NOTE,
  ask,
  cancelAsk,
  deferWhileComposing,
  esc,
  initPage,
  isComposing,
  modeTabs,
  probeStorage,
  restoreFocus,
  snapshotFocus,
  uid,
} from "./ui";

initPage();

const store = probeStorage();
const book = new TeamBook({
  store,
  onBroken: () => becomeBroken(),
  onExternal: () => refreshUi(),
});

const app = $("app");
const roster = rosterCache(store);

const TEAMS_NOTE = "登録したチームは、いま使っているスマホの中にだけ保存されます。LINEから開いたときと、SafariやChromeで開いたときでは、保存先が別々です。いつも同じ開き方で使ってください。ほかの人のスマホとは共有されません。";

const ui = {
  draft: "",
  msg: "",
  ok: false,
  members: new Map<string, string>(),
};

const teamOf = (id: string): Team | undefined => book.state.teams.find((t) => t.id === id);

const sg = attachSuggest(app, {
  match: (el): el is HTMLInputElement => el instanceof HTMLInputElement && el.dataset.mn !== undefined,
  key: (el) => el.dataset.mn ?? "",
  candidates: (el, query) => suggestNames(roster.names(), query, teamOf(el.dataset.mn ?? "")?.members ?? []),
  picked: (el, name) => putMember(el.dataset.mn ?? "", name),
});

addEventListener("storage", (e) => {
  if (!store || e.storageArea !== store) return;
  if (e.key !== null && e.key !== PLAYERS_STORAGE_KEY) return;
  roster.invalidate();
  sg.refresh();
});

addEventListener("pageshow", (e) => {
  if (e.persisted) roster.invalidate();
});

const teamError = (r: NameCheck, value: string): string => {
  if (r.ok) return "";
  if (r.error === "empty") return "チーム名を入力してください";
  if (r.error === "duplicate") return `「${teamNameKey(value)}」はもう登録されています`;
  return `登録できるチームは${MAX_TEAMS}チームまでです`;
};

const MEMBERS_FULL = `1チームに登録できる選手は${MAX_MEMBERS}人までです`;

const memberError = (r: NameCheck, value: string): string => {
  if (r.ok) return "";
  if (r.error === "empty") return "選手名を入力してください";
  if (r.error === "duplicate") return `「${normalizePlayerName(value)}」はもうこのチームにいます`;
  return MEMBERS_FULL;
};

const rowHtml = (t: Team, i: number, n: number): string => {
  const e = esc(t.id);
  const name = esc(t.name);
  const full = t.members.length >= MAX_MEMBERS;
  const off = full ? " disabled" : "";
  const chips = t.members
    .map(
      (m) =>
        `<li><span class="nm">${esc(m)}</span><button type="button" data-un="${e}:${esc(m)}" aria-label="${esc(m)} を外す">×</button></li>`,
    )
    .join("");
  return `<li class="prow"><span class="pno" aria-hidden="true">${i + 1}</span><input type="text" class="tname" data-tn="${e}" value="${name}" aria-label="${i + 1}番目のチーム名" aria-describedby="terr-${e}" maxlength="${TEAM_NAME_MAX}" autocomplete="off"><div class="pact"><button type="button" class="btn sm mv" data-act="up" data-id="${e}" aria-label="${name} を上へ"${i === 0 ? " disabled" : ""}>↑</button><button type="button" class="btn sm mv" data-act="down" data-id="${e}" aria-label="${name} を下へ"${i === n - 1 ? " disabled" : ""}>↓</button><button type="button" class="btn sm dl" data-act="del" data-id="${e}" aria-label="${name} を削除">削除</button></div><p class="perr warn" id="terr-${e}" aria-live="polite"></p>
<div class="tmem"><span class="pcnt">選手 ${t.members.length}人</span>${chips ? `<ul class="chips sel">${chips}</ul>` : ""}
<div class="madd"><input type="text" id="mn-${e}" data-mn="${e}" value="${esc(ui.members.get(t.id) ?? "")}" ${comboAttrs} aria-label="${name} に追加する選手名" aria-describedby="merr-${e}" placeholder="選手名" maxlength="${PLAYER_NAME_MAX}"${off}><button type="button" class="btn sm ghost" data-act="madd" data-id="${e}" aria-label="${name} に選手を追加"${off}>追加</button></div>
<p class="perr warn" id="merr-${e}" tabindex="-1" aria-live="polite">${full ? MEMBERS_FULL : ""}</p></div></li>`;
};

const vTop = (): string => {
  const teams = book.state.teams;
  const n = teams.length;
  const full = n >= MAX_TEAMS;
  const off = full ? " disabled" : "";
  const list = n ? teams.map((t, i) => rowHtml(t, i, n)).join("") : `<li class="empty">まだチームが登録されていません。</li>`;
  return `${modeTabs("teams")}<h1>チーム登録</h1><p class="lead mb8">チームの名前と選手を登録しておけます。登録したチームを使う団体リーグ戦は準備中です。</p>
<p class="note warn mx-top">${TEAMS_NOTE}</p>
<div class="panel"><div class="create">
<div class="field"><label for="tnew">チーム名</label><input type="text" id="tnew" value="${esc(ui.draft)}" placeholder="例: 〇〇道場A" maxlength="${TEAM_NAME_MAX}" autocomplete="off"${off}></div>
<button type="button" class="btn" data-act="add"${off}>追加</button></div>
<p class="note mt10 ${ui.ok ? "done" : "warn"}" id="tmsg" tabindex="-1" aria-live="polite">${esc(ui.msg)}</p>${
    full ? `<p class="note warn mt10">登録できるチームは${MAX_TEAMS}チームまでです。新しく登録するには、不要なチームを削除してください。</p>` : ""
  }
<p class="note mt10">登録できるのは${MAX_TEAMS}チームまで、1チームの選手は${MAX_MEMBERS}人までです。同じ名前のチームは登録できません。</p></div>
<h2>登録したチーム（${n}チーム）</h2>
<p class="note mt0 mb8">選手名の欄を押すと、<a class="link" href="${PLAYERS_PATH}">選手登録</a>の選手から選べます。登録していない選手の名前も、入力して追加できます。</p>
<ol class="list plist tlist">${list}</ol>`;
};

const vBroken = (): string => `<h1>保存データを読み込めませんでした</h1>
  <p class="lead">このブラウザに保存されているチームのデータが壊れているか、読み込めない形式になっています。</p>
  <div class="row"><button type="button" class="btn dl ml0" data-act="reset">データを消して初めからやり直す</button></div>
  <p class="note warn">消すと、このブラウザに登録されているすべてのチームが消えます。試合と選手登録のデータは消えません。元には戻せません。</p>`;

const render = (): void => {
  const fbUrl = feedbackRedirect(location.hash);
  if (fbUrl) {
    location.replace(fbUrl);
    return;
  }
  app.innerHTML = (store ? "" : `<p class="note warn mx-top">${NO_STORAGE_NOTE}</p>`) + (book.broken ? vBroken() : vTop());
};

const focusFirst = (...sels: string[]): void => {
  for (const s of sels) {
    const el = app.querySelector<HTMLElement>(`${s}:not(:disabled)`);
    if (!el) continue;
    el.focus();
    return;
  }
};

const showMsg = (text: string, ok: boolean): void => {
  ui.msg = text;
  ui.ok = ok;
  const el = app.querySelector<HTMLElement>("#tmsg");
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("done", ok);
  el.classList.toggle("warn", !ok);
};

const add = (): void => {
  const id = uid();
  const r = addTeam(book.state, id, ui.draft);
  if (!r.ok) {
    showMsg(teamError(r, ui.draft), false);
    focusFirst("#tnew");
    return;
  }
  if (!book.touch(id)) {
    if (book.broken) return;
    book.discard([id]);
    ui.msg = "保存できなかったため、チームを追加しませんでした。端末の空き容量を確認してください";
    ui.ok = false;
  } else if (teamOf(id)) {
    ui.draft = "";
    ui.msg = `「${r.name}」を追加しました。選手は下の一覧で追加できます`;
    ui.ok = true;
  } else {
    ui.msg = `「${r.name}」は追加できませんでした。別のタブでの変更を確認してください`;
    ui.ok = false;
  }
  render();
  focusFirst("#tnew", "#tmsg");
};

const putMember = (id: string, value: string): void => {
  const t = teamOf(id);
  if (!t) return;
  const before = t.members;
  const r = addMember(t, value);
  if (!r.ok) {
    const err = app.querySelector<HTMLElement>(`#merr-${id}`);
    if (err) err.textContent = memberError(r, value);
    focusFirst(`#mn-${id}`);
    return;
  }
  if (!book.touch(id)) {
    if (book.broken) return;
    const now = teamOf(id);
    if (now) now.members = before;
    render();
    focusFirst(`#mn-${id}`);
    return;
  }
  ui.members.delete(id);
  render();
  focusFirst(`#mn-${id}`, `#merr-${id}`);
};

const dropMember = (key: string): void => {
  const id = key.slice(0, key.indexOf(":"));
  const t = teamOf(id);
  if (!t) return;
  const i = t.members.indexOf(key.slice(id.length + 1));
  if (i < 0 || !removeMember(t, t.members[i]!)) return;
  book.touch(id);
  render();
  const rest = app.querySelectorAll<HTMLElement>(`[data-un^="${id}:"]`);
  if (rest.length) rest[Math.min(i, rest.length - 1)]!.focus();
  else focusFirst(`[data-act="madd"][data-id="${id}"]`);
};

const rowLabels = (id: string, name: string): void => {
  const words: Record<string, string> = { up: "を上へ", down: "を下へ", del: "を削除", madd: "に選手を追加" };
  app.querySelectorAll<HTMLElement>(`[data-id="${id}"]`).forEach((b) => b.setAttribute("aria-label", `${name} ${words[b.dataset.act ?? ""]}`));
  app.querySelector(`#mn-${id}`)?.setAttribute("aria-label", `${name} に追加する選手名`);
};

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") cancelAsk();
});

app.addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === "tnew") {
    ui.draft = t.value;
    if (ui.msg) showMsg("", false);
    return;
  }
  if (t.dataset.mn !== undefined) {
    ui.members.set(t.dataset.mn, t.value);
    const err = app.querySelector<HTMLElement>(`#merr-${t.dataset.mn}`);
    if (err) err.textContent = "";
    return;
  }
  const id = t.dataset.tn;
  if (id === undefined) return;
  const r = checkTeamRename(book.state, id, t.value);
  const err = app.querySelector<HTMLElement>(`#terr-${id}`);
  if (err) err.textContent = teamError(r, t.value);
  if (!r.ok) {
    t.setAttribute("aria-invalid", "true");
    return;
  }
  t.removeAttribute("aria-invalid");
  const team = teamOf(id);
  if (!team || team.name === r.name) return;
  team.name = r.name;
  book.touch(id);
  rowLabels(id, r.name);
});

app.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  const id = t.dataset.tn;
  if (id === undefined) return;
  const team = teamOf(id);
  if (!team) return;
  if (t.value !== team.name) t.value = team.name;
  t.removeAttribute("aria-invalid");
  const err = app.querySelector<HTMLElement>(`#terr-${id}`);
  if (err) err.textContent = "";
});

app.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229 || isComposing()) return;
  const t = e.target as HTMLInputElement;
  if (t.id === "tnew") add();
  else if (t.dataset.mn !== undefined) putMember(t.dataset.mn, t.value);
  else if (t.dataset.tn !== undefined) t.blur();
  else return;
  e.preventDefault();
});

app.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!b) return;
  if (b.dataset.un !== undefined) {
    dropMember(b.dataset.un);
    return;
  }
  const a = b.dataset.act;
  const id = b.dataset.id ?? "";
  if (a === "add") {
    add();
    return;
  }
  if (a === "madd") {
    putMember(id, ui.members.get(id) ?? "");
    return;
  }
  if (a === "up" || a === "down") {
    if (!moveById(book.state.teams, id, a === "up" ? -1 : 1)) return;
    book.reorder();
    render();
    focusFirst(`[data-act="${a}"][data-id="${id}"]`, `[data-act="${a === "up" ? "down" : "up"}"][data-id="${id}"]`);
    return;
  }
  if (a === "del") {
    const t = teamOf(id);
    if (!t) return;
    ask(`「${t.name}」を登録から削除しますか？ チームの選手の一覧も消えます。選手登録の選手は消えません。`, "削除する", () => {
      book.remove(id);
      ui.members.delete(id);
      render();
      focusFirst("#tnew");
    });
    return;
  }
  if (a === "reset") {
    ask("登録されているチームをすべて消して、初めからやり直しますか？ 元には戻せません。", "消してやり直す", () => {
      book.reset();
      ui.members.clear();
      render();
    });
  }
});

const FOCUS_KEYS = ["tn", "un", "act"] as const;

function becomeBroken(): void {
  cancelAsk();
  sg.close();
  render();
}

function refreshUi(): void {
  if (deferWhileComposing(refreshUi)) return;
  const snap = snapshotFocus(app, FOCUS_KEYS);
  const ss = sg.hold();
  render();
  restoreFocus(app, snap);
  sg.restore(ss);
}

render();
