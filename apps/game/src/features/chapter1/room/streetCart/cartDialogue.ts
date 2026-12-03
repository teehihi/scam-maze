export type CartTurn = "order" | "serve" | "question" | "call-back" | "check-payment" | "cash-safe" | "cash-twice";
type Pair = { vi: string; en: string };

export const CART_MENU = [
  { id: "milk", vi: "Cà phê sữa đá", en: "Iced coffee with condensed milk" },
  { id: "black", vi: "Cà phê đen đá", en: "Iced black coffee" },
  { id: "bac-xiu", vi: "Bạc xỉu", en: "Bạc xỉu (milk coffee)" },
] as const;
export type CartDrink = (typeof CART_MENU)[number]["id"];

export function cartDialogueLine(turn: CartTurn, drink: CartDrink | null) {
  if (turn !== "serve" || drink === null) return CART_LINES[turn];
  const item = CART_MENU.find((entry) => entry.id === drink) ?? CART_MENU[0];
  return {
    alex: { vi: `Cho con một ly ${item.vi.toLocaleLowerCase("vi-VN")} nghen cô.`, en: `One ${item.id === "bac-xiu" ? "bạc xỉu" : item.en.toLowerCase()}, please.` },
    vendor: { vi: "Rồi, mười lăm ngàn nghen con. Mã ở ngay trước xe đó.", en: "That’ll be fifteen thousand. The code’s right on the cart." },
  };
}

export const CART_SPEAKER: Pair = { vi: "Cô bán cà phê", en: "Coffee vendor" };
export const CART_LINES: Record<CartTurn, { alex?: Pair; vendor: Pair }> = {
  order: { vendor: { vi: "Uống gì con?", en: "What can I get you?" } },
  serve: {
    alex: { vi: "Cô ơi, cho con một ly cà phê sữa đá.", en: "Could I get an iced coffee with condensed milk?" },
    vendor: { vi: "Cà phê sữa đá, mười lăm ngàn nghen con. Mã ngay trước xe đó.", en: "One iced milk coffee. Fifteen thousand. The code's right on the cart." },
  },
  question: {
    alex: { vi: "Cô ơi, trên bảng ghi Nguyễn Nhật Thiên mà con quét lại ra Lê Quốc Khánh. Cô coi lại giùm con, hai tên không khớp.", en: "The sign says Nguyễn Nhật Thiên, but my phone shows Lê Quốc Khánh. Could you double-check it? The names don’t match." },
    vendor: { vi: "Ủa, có miếng khác dán đè lên mã của cô nè. Con đừng chuyển nghen. Trả cô tiền mặt được không?", en: "Oh, there's another sticker over my code. Don't send it. Could you pay me in cash?" },
  },
  "call-back": { vendor: { vi: "Khoan, con ơi! Cô chưa nhận được tiền.", en: "Wait! I haven’t received the payment." } },
  "check-payment": {
    alex: { vi: "Dạ, con mới chuyển xong. Đây, cô coi tên người nhận nè.", en: "I just sent it. Here, look at the recipient name." },
    vendor: { vi: "Ủa, mã của cô bị dán đè mất rồi. Tiền con chuyển không vô tài khoản của cô. Ly này con trả cô tiền mặt nghen.", en: "Oh, someone put a sticker over my code. That money didn't go to me. You'll need to pay for the coffee in cash." },
  },
  "cash-safe": {
    alex: { vi: "Dạ, mười lăm ngàn của cô đây.", en: "Sure. Here's fifteen thousand." },
    vendor: { vi: "Cô nhận rồi. Hên con hỏi lại, chứ cô đứng bán cả buổi có để ý đâu. Cảm ơn con nghen.", en: "Got it. I'm glad you asked. I've been here all morning and never noticed. Thank you." },
  },
  "cash-twice": {
    alex: { vi: "Dạ, đây cô. Lần sau con coi kỹ tên rồi mới bấm chuyển.", en: "Here you go. Next time I'll check the name before I hit send." },
    vendor: { vi: "Rồi, cô nhận tiền mặt rồi. Để cô gỡ cái mã dán đè ra liền.", en: "I've got the cash now. I'll take that sticker off right away." },
  },
};
