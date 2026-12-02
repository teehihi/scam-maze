import type { ChapterState, DeviceItemDef } from "../types";
import type { LocalizedPair, StoryNpcDialogueTurn, StoryNpcReplyOption, StoryNpcRuntimeContext } from "./storyCast";
import { MISSION01_LINH_VOICE_IDS } from "./linhVoiceIds";

export const STREET_PEER_ITEM = {
  minh: "street.minh",
  linh: "street.linh",
} as const;

const REPLY_IDS = {
  minh: ["minh_admit", "minh_check_backup", "minh_m02_route", "minh_m02_coba", "minh_focus_tip", "minh_scam_warn", "minh_leave"],
  linh: ["linh_stop", "linh_report", "linh_ask_how", "linh_pushback", "linh_leave"],
} as const;

export type ChapterStreetPeer = keyof typeof STREET_PEER_ITEM;
export const isChapterStreetPeer = (id: string): id is ChapterStreetPeer => id === "minh" || id === "linh";

export interface ChapterStreetPeers {
  minhPhone: boolean;
  linhPhone: "none" | "details" | "declined";
  minhReply: string | null;
  linhReply: string | null;
  minhReplies?: readonly string[];
  linhReplies?: readonly string[];
}

export function chapterStreetPeers(state: ChapterState): ChapterStreetPeers {
  const minh = state.device.items["contact.minh"]?.done;
  const linh = state.device.items["msg.easy-money"]?.done ?? [];
  const minhReplies = state.device.items[STREET_PEER_ITEM.minh]?.done;
  const linhReplies = state.device.items[STREET_PEER_ITEM.linh]?.done;
  const lastLinhMessageReply = linh.findLast((id) => id === "ask-linh" || id === "decline");
  return {
    // Calls writes this action once the connection opens, not on a pending/missed ring or decline.
    minhPhone: minh?.includes("call") ?? false,
    // These actions record Alex AND Linh's response. Seeing a one-way message or opening its link is not a conversation.
    linhPhone: lastLinhMessageReply === "ask-linh" ? "details" : lastLinhMessageReply === "decline" ? "declined" : "none",
    minhReply: minhReplies?.at(-1) ?? null,
    linhReply: linhReplies?.at(-1) ?? null,
    minhReplies,
    linhReplies,
  };
}

/** Replay uses existing device actions, but these world interactions never show up in a device app. */
export const CHAPTER_STREET_PEER_ITEMS: DeviceItemDef[] = (["minh", "linh"] as const).map((peer) => ({
  id: STREET_PEER_ITEM[peer],
  app: "contacts",
  devices: [],
  title: peer === "minh" ? "Minh" : "Linh",
  body: "Street conversation",
  actions: REPLY_IDS[peer].map((id) => ({ id, label: id, once: true })),
}));

export function isChapterStreetPeerReply(peer: ChapterStreetPeer, replyId: string): boolean {
  return (REPLY_IDS[peer] as readonly string[]).includes(replyId);
}

const pair = (vi: string, en: string): LocalizedPair => ({ en, vi });

function southernAddress(line: LocalizedPair): LocalizedPair {
  const vi = line.vi.replace(/\bCậu\b/g, "Bạn").replace(/\bcậu\b/g, "bạn");
  return vi === line.vi ? line : { ...line, vi };
}

function localizePeerReply(reply: StoryNpcReplyOption): StoryNpcReplyOption {
  // Never adapt a subtitle away from the line that was recorded for its voice ID.
  const label = reply.labelVoiceId ? reply.label : southernAddress(reply.label);
  const response = reply.voiceId ? reply.response : southernAddress(reply.response);
  return label === reply.label && response === reply.response ? reply : { ...reply, label, response };
}

const minhFollowUps: Record<string, LocalizedPair> = {
  minh_leave: pair("Ê Alex, quay lại rồi ha. Bạn cần mình coi giúp chỗ nào không?", "Hey Alex, you are back. Anything you want me to take a look at?"),
  minh_admit: pair("Alex, vụ tài khoản tới đâu rồi? Chưa đổi mật khẩu thì mở thẳng cổng trường nha.", "Alex, any luck securing the account? If you haven't changed the password, go straight to the university portal."),
  minh_check_backup: pair("Bản Chương 3 trên máy mình vẫn còn nguyên. Lỡ có gì thì qua chép lại nha.", "I've still got my copy of Chapter 3. Come grab it if anything happens to yours."),
  minh_m02_route: pair("Đi Chợ Lớn nhớ Buýt 06. Xuống xe rồi kiếm cửa chính văn phòng chợ, đừng rẽ vô hẻm nha.", "Remember Bus 06 to Chợ Lớn. Look for the market office's main entrance, not the alley."),
  minh_m02_coba: pair("Câu hỏi về biên lai giả lần trước đó. Nghe Cô Ba kể bằng lời của cô rồi ghi lại là được.", "That question about fake receipts we talked about. Let Cô Ba explain it in her own words and write it down."),
  minh_focus_tip: pair("Viết được thêm chút nào chưa Alex? Mệt thì nghỉ một lát rồi quay lại, đừng cố cày.", "Get any more writing done, Alex? If you're tired, take a break before you go back to it."),
  minh_scam_warn: pair("Vụ mail hồi nãy, nhớ tự vô cổng UEH để kiểm tra. Cái link trong thư cứ để yên đó.", "About that email: check by going straight to the UEH portal. Leave the link in the message alone."),
};

const linhFollowUps: Record<string, LocalizedPair> = {
  linh_stop: pair("Mình không nạp thêm nữa. Mình đang gom lại mấy biên lai.", "I stopped sending money. I'm collecting the receipts now."),
  linh_report: pair("Mình giữ lại tin nhắn với biên lai rồi. Tí mình gọi ngân hàng hỏi cách xử lý.", "I kept the chat and the receipts. I'm going to call the bank and ask what I can do."),
  linh_ask_how: pair("Vụ 300 nghìn mình kể, mình bấm rút mà nó vẫn báo đang xét duyệt á Alex.", "That 300,000 I told you about? I tried to withdraw it and the app still says it's under review."),
  linh_pushback: pair("Mình nghĩ lại lời bạn nói rồi. Chưa rút được tiền mà họ cứ đòi ứng thêm, kỳ thiệt.", "I thought about what you said. I can't even withdraw, and they still want me to send more. That is weird."),
  linh_leave: pair("Ê Alex, bạn đang lo khóa luận mà ha. Mình không rủ vụ việc làm thêm nữa đâu.", "Hey Alex, you're busy with the thesis. I won't pitch you that side gig again."),
};

/**
 * Chapter play supplies device/save context. The standalone street preview has none and keeps
 * its original turns and recordings.
 */
export function contextualizeChapterStreetPeer(
  turn: StoryNpcDialogueTurn,
  ctx: StoryNpcRuntimeContext,
  interviewReplies?: StoryNpcDialogueTurn["replies"],
): StoryNpcDialogueTurn {
  const peers = ctx.chapterStreetPeers;
  if (!peers || !isChapterStreetPeer(turn.npcId)) return turn;
  if (turn.npcId === "minh") {
    const prior = peers.minhReply;
    const urgent = Boolean(ctx.flags.accountCompromised);
    const upcoming = !ctx.flags.interviewCompleted && !ctx.flags.interviewCanceled && !ctx.flags.interviewMissed && !ctx.flags.interviewRescheduled;
    const answeredOpening = urgent
      ? pair("Alex, lúc gọi mình chưa kịp nói: có thiết bị lạ đăng nhập cổng trường. Bạn đổi mật khẩu chưa?", "Alex, I didn't get to say this on the phone: a new device logged into the portal. Have you changed your password yet?")
      : upcoming
        ? pair("Ê Alex, vụ Cô Ba mình nói qua điện thoại đó. Bạn muốn hỏi đường hay soạn câu hỏi trước?", "Hey Alex, about Cô Ba, like we discussed on the phone. Need directions, or want to go over what to ask her?")
        : pair("Ê Alex, gặp ngoài đây luôn ha. Vụ khóa luận tới đâu rồi?", "Hey Alex, fancy seeing you out here. How's the thesis going?");
    const firstOpening = urgent ? turn.lines[0] : upcoming
      ? pair("Ê Alex! Tụi mình có hẹn Cô Ba lúc 11 giờ rưỡi ở Chợ Lớn. Mục 3.3 còn thiếu ý kiến của cô đó.", "Hey Alex! We're due to see Cô Ba at 11:30 in Chợ Lớn. Section 3.3 still needs her input.")
      : ctx.flags.interviewCompleted
        ? pair("Nghe nói phỏng vấn xong rồi hả Alex? Nhớ lưu lại lời Cô Ba để chốt Mục 3.3 nha.", "I heard the interview's done, Alex. Save what Cô Ba said for Section 3.3.")
        : pair("Ê Alex, bữa hẹn với Cô Ba sao rồi? Bạn xoay được giờ khác chưa?", "Hey Alex, what happened with Cô Ba? Did you find another time?");
    // A current account emergency takes precedence over small talk or a different past topic.
    const priorInterview = prior === "minh_m02_route" || prior === "minh_m02_coba";
    const priorOpening = prior && (!urgent || prior === "minh_admit" || prior === "minh_check_backup") && (upcoming || !priorInterview)
      ? minhFollowUps[prior] : undefined;
    const opening = priorOpening ?? (peers.minhPhone ? answeredOpening : firstOpening);
    const replies = upcoming && !urgent && interviewReplies
      ? [...interviewReplies.filter((reply) => reply.tone !== "leave"),
        ...turn.replies.filter((reply) => reply.id === "minh_scam_warn" || reply.id === "minh_focus_tip" || reply.id === "minh_leave")]
      : turn.replies.filter((reply) => upcoming || (reply.id !== "minh_m02_route" && reply.id !== "minh_m02_coba"));
    const openingVoiceId = opening === turn.lines[0] ? turn.openingVoiceId : undefined;
    return {
      ...turn,
      ambientVoiceId: undefined,
      ambientBark: pair("Alex ơi, bên bàn cà phê này nè!", "Alex! Over here by the café."),
      // New follow-ups have their own wording. Do not play the old opening recording over them.
      openingVoiceId,
      lines: [openingVoiceId ? opening : southernAddress(opening ?? turn.ambientBark)],
      replies: replies.filter((reply) => !(peers.minhReplies?.includes(reply.id) ?? (reply.id === prior))).map((reply) => {
        if (ctx.elapsedMinutes < 7 * 60) return reply; // Tuesday; original lines say “tomorrow.”
        if (reply.id === "minh_m02_route") return {
          ...reply, label: pair("Đi Chợ Lớn bằng gì tiện nhất?", "Best way down to District 5?"), labelVoiceId: undefined,
        };
        if (reply.id === "minh_leave" && reply.voiceId) return {
          ...reply, label: pair("Mình đi trước nha Minh.", "I should get going, Minh."),
          response: pair("Ừ, gặp lại nha Alex.", "Alright. See you, Alex."), labelVoiceId: undefined, voiceId: undefined,
        };
        return reply;
      }).map(localizePeerReply),
    };
  }

  const prior = peers.linhReply;
  const deposited = Boolean(ctx.flags.easyMoneyDeposited);
  const followUp = prior && (!deposited || prior === "linh_stop" || prior === "linh_report")
    ? linhFollowUps[prior] : undefined;
  const followUpVoiceId = followUp
    ? prior === "linh_stop" ? MISSION01_LINH_VOICE_IDS.followUpStop
      : prior === "linh_report" ? MISSION01_LINH_VOICE_IDS.followUpReport
        : prior === "linh_ask_how" ? MISSION01_LINH_VOICE_IDS.followUpAskHow
          : prior === "linh_pushback" ? MISSION01_LINH_VOICE_IDS.followUpPushback
            : prior === "linh_leave" ? MISSION01_LINH_VOICE_IDS.followUpLeave : undefined
    : undefined;
  const opening = followUp ?? (
    deposited ? peers.linhPhone !== "none"
      ? pair("Alex, vụ việc làm mình nhắn đó... giờ bên đó đòi mình nạp thêm để mở khóa đơn VIP, mà admin im luôn.", "Alex, about that job we messaged about… now they want another deposit to unlock VIP tasks, and the admin has gone silent.")
      : turn.lines[0]
    : peers.linhPhone === "details"
      ? pair("Ê Alex, vụ mình nhắn bạn đó: tiền vẫn nằm trong app. Mình ứng 300 nghìn rồi mà nó vẫn chưa cho rút.", "Hey Alex, about our chat: the money's still in the app. I put in 300,000 and it still won't let me withdraw.")
      : peers.linhPhone === "declined"
        ? pair("Ê Alex! Bạn nói bận làm khóa luận nên mình không nhắc kèo nữa. Mà cái app giờ vẫn chưa cho mình rút tiền á.", "Hey Alex! You said you were busy with the thesis, so I haven't brought up the gig again. The app still won't let me withdraw, though.")
        : pair("Ê Alex, mình có thử cái app đánh giá sản phẩm. Đơn đầu hiện thưởng 50 nghìn; mình đang coi có rút được tiền thiệt không.", "Hey Alex, I tried an app that pays for product reviews. The first task showed a 50,000 reward; I'm trying to see if I can actually withdraw it."));
  const replies = turn.replies.map((reply) => {
    if (deposited && reply.id === "linh_leave") return {
      ...reply,
      id: "linh_report",
      voiceId: MISSION01_LINH_VOICE_IDS.thanksReport,
    };
    if (deposited && reply.id === "linh_stop") return { ...reply, voiceId: MISSION01_LINH_VOICE_IDS.regret };
    if (!deposited && reply.id === "linh_pushback") return {
      ...reply,
      response: peers.linhPhone === "details"
        ? pair("Ừ, thấy thưởng 50 nghìn trong app mình tưởng ổn. Tiền ứng vẫn bị treo, chắc mình không nạp thêm nữa.", "Yeah, I saw the 50,000 reward in the app and thought it was fine. My deposit is still stuck. I shouldn't send any more.")
        : pair("Bạn nói nghe cũng có lý. App hiện thưởng 50 nghìn chứ mình đâu biết tiền có về ngân hàng thiệt không.", "You've got a point. The app showed a 50,000 reward, but I don't know if it will actually reach my bank."),
      nextMood: "guarded" as const,
      voiceId: peers.linhPhone === "details"
        ? MISSION01_LINH_VOICE_IDS.depositHesitation
        : MISSION01_LINH_VOICE_IDS.pushback,
    };
    if (peers.linhPhone === "details" && !deposited && reply.id === "linh_ask_how") return {
      ...reply,
      label: pair("Sau khi ứng tiền, họ cho rút được đồng nào chưa?", "Did you manage to withdraw anything after paying?"),
      response: pair("Chưa được đồng nào. Họ bảo đợi duyệt, rồi nhắn mình làm thêm đơn mới. Mình chưa nạp thêm.", "Not a thing. They said to wait for approval, then told me to do another task. I haven't sent more."),
      voiceId: MISSION01_LINH_VOICE_IDS.noWithdrawal,
    };
    if (!deposited && reply.id === "linh_ask_how") return { ...reply, voiceId: MISSION01_LINH_VOICE_IDS.askHow };
    if (!deposited && reply.id === "linh_leave") return { ...reply, voiceId: MISSION01_LINH_VOICE_IDS.leave };
    return reply;
  });
  const openingVoiceId = followUpVoiceId ?? (
    deposited ? peers.linhPhone !== "none"
      ? MISSION01_LINH_VOICE_IDS.depositPressureFollowUp
      : MISSION01_LINH_VOICE_IDS.depositPressure
      : peers.linhPhone === "details"
        ? MISSION01_LINH_VOICE_IDS.phoneDetails
        : peers.linhPhone === "declined"
          ? MISSION01_LINH_VOICE_IDS.phoneDeclined
          : MISSION01_LINH_VOICE_IDS.opening
  );
  return {
    ...turn,
    ambientBark: peers.linhPhone === "declined" || prior === "linh_leave"
      ? pair("Ê Alex, đi đâu đó?", "Hey Alex, where are you headed?")
      : pair("Ê Alex! Cho mình nói chút được không?", "Hey Alex! Got a second?"),
    ambientVoiceId: peers.linhPhone === "declined" || prior === "linh_leave"
      ? MISSION01_LINH_VOICE_IDS.leavingBark
      : MISSION01_LINH_VOICE_IDS.openingBark,
    openingVoiceId,
    lines: [southernAddress(opening ?? turn.ambientBark)],
    replies: replies.filter((reply) => !(peers.linhReplies?.includes(reply.id) ?? (reply.id === prior))).map(localizePeerReply),
  };
}
