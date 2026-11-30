import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { MissionStepView, MissionView } from "../../../game/narrative/world";
import { TaskListPanel } from "./TaskListPanel";

const step = (id: string, label: string, optional = false): MissionStepView => ({
  id, label, target: null, app: null, optional, done: false,
});
const write = step("write", "Write the thesis");
const fare = step("check-bus", "Check the bus fare", true);
const confirm = step("confirm", "Confirm the appointment");
const meet = step("meet", "Meet Cô Ba");

const thesis: MissionView = {
  id: "thesis", title: "The Missing Access", optional: false,
  objective: "Mission summary", path: "default", minutesLeft: 90, steps: [write], current: write,
};
const ride: MissionView = {
  id: "ride", title: "The Ride", optional: false, objective: "Confirm then meet the interviewee",
  path: "default", minutesLeft: 45, steps: [fare, confirm, meet], current: confirm,
};

it("lists one current step per mission and leaves mission tracking in place", () => {
  const onTrack = vi.fn();
  render(<TaskListPanel open={[thesis, ride]} closed={[]} trackedId="thesis" trackedStepId="write" onTrack={onTrack} onClose={vi.fn()} />);
  const a = within(screen.getByTestId("task-mission-thesis"));
  const b = within(screen.getByTestId("task-mission-ride"));
  expect(a.getByTestId("task-step-write").getAttribute("data-state")).toBe("current");
  expect(b.getAllByTestId(/^task-step-/)).toHaveLength(1);
  expect(b.getByTestId("task-step-confirm").textContent).toContain("Confirm the appointment");
  expect(b.queryByText("Check the bus fare")).toBeNull();
  expect(b.queryByText("Meet Cô Ba")).toBeNull();
  expect(b.getByText(/45 min/)).toBeTruthy();
  expect((a.getByRole("button", { name: "Tracking" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(b.getByRole("button", { name: /^Track$/ }));
  expect(onTrack).toHaveBeenCalledExactlyOnceWith("ride");
});

it("replaces a finished step with the next one, not the optional or past steps", () => {
  const props = { closed: [], trackedId: "ride", onTrack: vi.fn(), onClose: vi.fn() };
  const { rerender } = render(<TaskListPanel {...props} open={[ride]} trackedStepId="confirm" />);
  rerender(<TaskListPanel {...props} open={[{ ...ride, steps: [fare, { ...confirm, done: true }, meet], current: meet }]} trackedStepId="meet" />);
  const b = within(screen.getByTestId("task-mission-ride"));
  expect(b.getAllByTestId(/^task-step-/)).toHaveLength(1);
  expect(b.getByTestId("task-step-meet").textContent).toContain("Meet Cô Ba");
  expect(b.queryByText("Confirm the appointment")).toBeNull();
  expect((b.getByRole("button", { name: "Tracking" }) as HTMLButtonElement).disabled).toBe(true);
});
