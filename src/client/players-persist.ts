import { ListBook, type ListBookOptions } from "./list-persist";
import { type Player, type Roster, MAX_ROSTER } from "./players-domain";
import { PLAYERS_STORAGE_KEY, mergeRosters, parseRoster, serializeRoster } from "./players-storage";

export class RosterBook extends ListBook<Player, Roster> {
  constructor(o: ListBookOptions) {
    super(
      {
        key: PLAYERS_STORAGE_KEY,
        parse: parseRoster,
        serialize: serializeRoster,
        merge: mergeRosters,
        list: (s) => s.players,
        make: (players) => ({ players }),
        droppedText: `登録できる選手は${MAX_ROSTER}人までです。新しい選手は保存されませんでした`,
        mergedText: "別のタブで同じ名前が登録されていたため、1人にまとめました",
      },
      o,
    );
  }
}
