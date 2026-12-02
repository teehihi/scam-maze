import type en from "../../en/worlds";
import type { LocaleShape } from "../../../types";
import khupho from "./khupho";
import roomv2 from "./roomv2";
import testbus from "./testbus";
import quests from "./quests";

const worlds: LocaleShape<typeof en> = {
  ...khupho,
  ...roomv2,
  ...testbus,
  ...quests,
};

export default worlds;
