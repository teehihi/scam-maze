import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initI18n } from "../../i18n";
import { NewGameDisclaimer } from "./NewGameDisclaimer";

afterEach(() => { initI18n("en"); });

describe("New Game disclaimer", () => {
  it.each([
    ["en", "DISCLAIMER", "Player discretion is advised.", "The story is fictional. The risks are real.",
      "In this game, you can start over. In real life, you may not get a second chance."],
    ["vi", "TUYÊN BỐ MIỄN TRỪ TRÁCH NHIỆM", "Người chơi nên cân nhắc trước khi trải nghiệm.",
      "Câu chuyện là hư cấu. Những hiểm nguy là có thật.",
      "Trong trò chơi, bạn có thể bắt đầu lại. Ngoài đời thực, cơ hội thứ hai có thể không bao giờ đến."],
  ] as const)("renders the complete %s notice with both taglines emphasized", (locale, title, discretion, story, restart) => {
    initI18n(locale);
    render(<NewGameDisclaimer onPresented={vi.fn()} />);
    const notice = screen.getByRole("region", { name: title });
    const paragraphs = within(notice).getAllByRole("paragraph");
    expect(paragraphs).toHaveLength(7); // Brand, four body paragraphs, and two closing lines.
    expect(paragraphs[4].textContent).toBe(discretion);
    expect(within(notice).getByText(story).tagName).toBe("EM");
    expect(within(notice).getByText(restart).tagName).toBe("EM");
  });

  it("still lets the player cancel the notice via the keyboard", () => {
    const onCancel = vi.fn();
    render(<NewGameDisclaimer onPresented={vi.fn()} onCancel={onCancel} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
