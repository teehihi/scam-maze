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
    alex: { vi: `Cho anh một ly ${item.vi.toLocaleLowerCase("vi-VN")} nha em.`, en: `One ${item.id === "bac-xiu" ? "bạc xỉu" : item.en.toLowerCase()}, please.` },
    vendor: CART_LINES.serve.vendor,
  };
}

export const CART_SPEAKER: Pair = { vi: "Cô bán cà phê", en: "Coffee vendor" };
export const CART_LINES: Record<CartTurn, { alex?: Pair; vendor: Pair }> = {
  order: { vendor: { vi: "Dạ anh uống gì lựa đi anh!", en: "What can I get you?" } },
  serve: {
    vendor: { vi: "Dạ rồi, của anh mười lăm ngàn nghen. Mã chuyển khoản em để ở ngay trước xe nha anh!", en: "That’ll be fifteen thousand. The code’s right on the cart." },
  },
  question: {
    alex: { vi: "Em ơi, trên bảng ghi Nguyễn Nhật Thiên mà anh quét lại ra Lê Quốc Khánh. Em coi lại giùm anh, hai tên không khớp.", en: "The sign says Nguyễn Nhật Thiên, but my phone shows Lê Quốc Khánh. Could you double-check it? The names don’t match." },
    vendor: { vi: "Ụa đúng thiệt anh ơi, có miếng khác dán đè lên mã của em ròi nè... Anh khoan chuyển nghen. Trả em tiền mặt được hong dạ anh?", en: "Oh, there's another sticker over my code. Don't send it. Could you pay me in cash?" },
  },
  "call-back": { vendor: { vi: "Dạ anh ơi, khoan đi ạ! Em chưa nhận được tiền dô tài khoản.", en: "Wait! I haven’t received the payment." } },
  "check-payment": {
    alex: { vi: "Anh mới chuyển xong. Đây, em coi tên người nhận nè.", en: "I just sent it. Here, look at the recipient name." },
    vendor: { vi: "Ụa anh ơi, mã của em bị ai dán đè mất tiêu. Tiền anh chuyển không vô tài khoản của em. Ly này anh trả em tiền mặt nha anh.", en: "Oh, someone put a sticker over my code. That money didn't go to me. You'll need to pay for the coffee in cash." },
  },
  "cash-safe": {
    alex: { vi: "Ừ, mười lăm ngàn của em đây.", en: "Sure. Here's fifteen thousand." },
    vendor: { vi: "Em nhận được rồi! Hên anh hỏi lại á, chứ em đứng bán cả buổi có để ý đâu... Cảm ơn anh nhiều nghen!", en: "Got it. I'm glad you asked. I've been here all morning and never noticed. Thank you." },
  },
  "cash-twice": {
    alex: { vi: "Đây em. Lần sau anh coi kỹ tên rồi mới bấm chuyển.", en: "Here you go. Next time I'll check the name before I hit send." },
    vendor: { vi: "Dạ rồi, em nhận tiền mặt của anh nha. Để em gỡ cái mã dán đè ra liền kẻo người khác bị nhầm!", en: "I've got the cash now. I'll take that sticker off right away." },
  },
};
