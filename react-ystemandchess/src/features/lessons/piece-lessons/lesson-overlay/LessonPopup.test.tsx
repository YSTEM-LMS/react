import { render, screen, fireEvent } from "@testing-library/react";
import { LessonPopup } from "./LessonPopup";

describe("LessonPopup", () => {
  it("is a labelled modal dialog with a focused action button", () => {
    const onAction = jest.fn();
    render(<LessonPopup icon="success" title="Lesson completed!" actionLabel="OK" onAction={onAction} />);
    const dialog = screen.getByRole("dialog", { name: "Lesson completed!" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    const button = screen.getByRole("button", { name: "OK" });
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("renders a status region (not a dialog) when there is no action", () => {
    render(<LessonPopup icon="loading" title="Loading lesson..." message="Please wait" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading lesson...");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is not modal when it lets clicks pass through to the board", () => {
    render(<LessonPopup title="Lesson Instructions" actionLabel="Got it" passThrough />);
    expect(screen.getByRole("dialog")).not.toHaveAttribute("aria-modal");
  });

  it("restores focus to the previously focused element on unmount", () => {
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    outside.focus();
    const { unmount } = render(<LessonPopup title="Oops" actionLabel="OK" />);
    expect(screen.getByRole("button", { name: "OK" })).toHaveFocus();
    unmount();
    expect(outside).toHaveFocus();
    outside.remove();
  });
});
