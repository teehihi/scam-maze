import { useTranslation } from "react-i18next";
import { SHADOW } from "../../prologue/PrologueHud";
import type { Tx } from "../device/deviceFormat";
import type { RoomCare } from "./roomCare";

export function RoomCareNotice({ care, outdoors, fridgeOpen }: { care: RoomCare; outdoors: boolean; fridgeOpen: boolean }) {
  const { t } = useTranslation("chapter1");
  const text = t as unknown as Tx;
  return (
    <aside data-testid="room-care-notice" data-care={care} aria-live="polite"
      className={`max-w-[min(22rem,64vw)] font-menu leading-snug ${SHADOW}`}>
      <h2 className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.24em] text-[#d7bfd9]">
        <span aria-hidden="true" className={`h-1.5 w-1.5 rotate-45 ${care === "sleep" ? "bg-red-400" : "bg-amber-300"}`} />
        {text(care === "sleep" ? "roomCare.urgent" : "roomCare.break")}
      </h2>
      <p className="mt-1.5 text-lg font-semibold uppercase leading-tight text-[#fff7eb]">
        {text(`roomCare.${care}Goal`)}
      </p>
      <p className="mt-1 text-sm text-zinc-200">
        {text(outdoors ? "roomCare.homeHint" : care === "fridge"
          ? fridgeOpen ? "roomCare.eatHint" : "roomCare.fridgeHint"
          : care === "nap" ? "roomCare.napHint" : "roomCare.sleepHint")}
      </p>
    </aside>
  );
}
