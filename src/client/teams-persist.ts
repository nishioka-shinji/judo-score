import { ListBook, type ListBookOptions } from "./list-persist";
import { type Team, type TeamList, MAX_TEAMS } from "./teams-domain";
import { TEAM_LIST_STORAGE_KEY, mergeTeamLists, parseTeamList, serializeTeamList } from "./teams-storage";

export class TeamBook extends ListBook<Team, TeamList> {
  constructor(o: ListBookOptions) {
    super(
      {
        key: TEAM_LIST_STORAGE_KEY,
        parse: parseTeamList,
        serialize: serializeTeamList,
        merge: mergeTeamLists,
        list: (s) => s.teams,
        make: (teams) => ({ teams }),
        droppedText: `登録できるチームは${MAX_TEAMS}チームまでです。新しいチームは保存されませんでした`,
        mergedText: "別のタブで同じ名前のチームが登録されていたため、1つにまとめました",
      },
      o,
    );
  }
}
