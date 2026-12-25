import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Modal from "./Modal";

describe("Modal accessibility", () => {
  it("is a labelled, described dialog", () => {
    render(<Modal type="info" title="Hello" message="Body text" onClose={jest.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "Hello" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("Body text");
  });

  it("uses alertdialog for errors", () => {
    render(<Modal type="error" title="Oops" onClose={jest.fn()} />);
    expect(screen.getByRole("alertdialog", { name: "Oops" })).toBeInTheDocument();
  });

  it("focuses the confirm button and runs onClose then onConfirm on click", async () => {
    const onClose = jest.fn();
    const onConfirm = jest.fn();
    render(<Modal type="success" title="Done" confirmText="Great" onClose={onClose} onConfirm={onConfirm} />);
    const btn = screen.getByRole("button", { name: "Great" });
    expect(btn).toHaveFocus();
    await userEvent.click(btn);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape, except while loading", async () => {
    const onClose = jest.fn();
    const { rerender } = render(<Modal type="info" title="T" onClose={onClose} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<Modal type="loading" title="T" onClose={onClose} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("focuses the dialog itself while loading and keeps Tab inside it", async () => {
    render(
      <>
        <button>outside</button>
        <Modal type="loading" title="Loading" onClose={jest.fn()} />
      </>
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveFocus();
    await userEvent.tab();
    expect(dialog).toHaveFocus();
    expect(dialog).toHaveAttribute("aria-busy", "true");
  });

  it("locks body scroll and restores focus and scroll on unmount", () => {
    const trigger = document.createElement("button");
    document.body.appendChild(trigger);
    trigger.focus();
    const { unmount } = render(<Modal type="info" title="T" onClose={jest.fn()} />);
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.body.style.overflow).toBe("");
    expect(trigger).toHaveFocus();
    trigger.remove();
  });
});
