import khupho from "./khupho";
import roomv2 from "./roomv2";
import testbus from "./testbus";
import quests from "./quests";

/** The `worlds` namespace, composed from area files with disjoint top-level key groups. */
const worlds = {
  ...khupho,
  ...roomv2,
  ...testbus,
  ...quests,
};

export default worlds;
