import { createRef, useState } from "react";
import type { FormEvent } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button, buttonVariants } from "./Button";
import * as barrel from ".";

const variants = ["primary", "secondary", "accent", "dark", "outline", "ghost", "danger", "link"] as const;
const solidVariants = ["primary", "secondary", "accent", "dark", "outline", "danger"] as const;
const textSizes = ["sm", "md", "lg"] as const;

// Stand-ins for lucide-react / react-icons icons.
const PlayIcon = () => <svg data-testid="play-icon" viewBox="0 0 24 24" />;
const ArrowIcon = () => <svg data-testid="arrow-icon" viewBox="0 0 24 24" />;

const getButton = (name?: string) => screen.getByRole("button", name ? { name } : undefined);
// getAttribute, since className on an svg isn't a string.
const classesOf = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
const hoverClassesOf = (el: Element) => classesOf(el).filter((c) => /(^|:)(hover|active):/.test(c));
const submitSpy = () => jest.fn((event: FormEvent) => event.preventDefault());

describe("Button", () => {
  describe("rendering", () => {
    it("renders a button named by its label, with type=button so it never submits a form by accident", () => {
      render(<Button>Save</Button>);
      expect(getButton("Save")).toHaveAttribute("type", "button");
    });

    test.each(["submit", "reset"] as const)("keeps type=%s when asked", (type) => {
      render(<Button type={type}>Go</Button>);
      expect(getButton("Go")).toHaveAttribute("type", type);
    });

    it("falls back to the primary variant and md size", () => {
      render(<Button>Play</Button>);
      expect(getButton()).toHaveClass("bg-primary", "text-dark", "h-10", "px-5", "text-base", "rounded-xl");
      expect(getButton()).not.toHaveClass("w-full");
    });

    test.each([
      ["primary", ["bg-primary", "text-dark", "shadow-md"]],
      ["secondary", ["bg-secondary", "text-dark", "shadow-md"]],
      ["accent", ["bg-accent", "text-dark", "shadow-md"]],
      ["dark", ["bg-dark", "text-light", "shadow-md"]],
      ["outline", ["border-2", "border-dark", "bg-light", "text-dark", "shadow-md"]],
      ["ghost", ["bg-transparent", "text-dark"]],
      ["danger", ["border-2", "border-red", "bg-redLight", "text-dark", "shadow-md"]],
      ["link", ["bg-transparent", "text-dark", "underline", "decoration-primary", "underline-offset-4"]],
    ] as const)("renders the %s variant", (variant, classes) => {
      render(<Button variant={variant}>Go</Button>);
      expect(getButton()).toHaveClass(...classes);
    });

    it("only uses light text on the dark variant (light on the green is 1.9:1)", () => {
      for (const variant of variants) {
        const { unmount } = render(<Button variant={variant}>Go</Button>);
        expect(getButton().classList.contains("text-light")).toBe(variant === "dark");
        unmount();
      }
    });

    test.each([
      ["sm", ["h-8", "px-3", "gap-1.5", "rounded-lg", "text-sm"]],
      ["md", ["h-10", "px-5", "gap-2", "rounded-xl", "text-base"]],
      ["lg", ["h-12", "px-8", "gap-2.5", "rounded-xl", "text-lg"]],
    ] as const)("renders the %s size", (size, classes) => {
      render(<Button size={size}>Go</Button>);
      expect(getButton()).toHaveClass(...classes);
    });

    it("renders the icon size as a square", () => {
      render(
        <Button size="icon" aria-label="Settings">
          <PlayIcon />
        </Button>
      );
      expect(getButton("Settings")).toHaveClass("h-10", "w-10", "p-0");
      expect(getButton("Settings")).not.toHaveClass("px-5");
    });

    it("drops the box for the link variant but keeps the size's text", () => {
      render(
        <Button variant="link" size="sm">
          Forgot password?
        </Button>
      );
      const button = getButton("Forgot password?");
      expect(button).toHaveClass("h-auto", "px-0", "text-sm");
      expect(button).not.toHaveClass("h-8", "px-3", "rounded-lg", "shadow-md");
    });

    it("stretches to its container with fullWidth", () => {
      render(<Button fullWidth>Sign up</Button>);
      expect(getButton()).toHaveClass("w-full");
    });
  });

  describe("hover, press and focus", () => {
    test.each(solidVariants)("lifts the %s variant on hover and press, only when motion is allowed", (variant) => {
      render(<Button variant={variant}>Go</Button>);
      expect(getButton()).toHaveClass("motion-safe:hover:scale-105", "motion-safe:active:scale-95");
    });

    test.each(["ghost", "link"] as const)("doesn't lift the %s variant", (variant) => {
      render(<Button variant={variant}>Go</Button>);
      expect(getButton()).not.toHaveClass("motion-safe:hover:scale-105");
    });

    it("doesn't grow when it's full width, so it can't stick out of its container", () => {
      render(<Button fullWidth>Sign up</Button>);
      expect(getButton()).not.toHaveClass("motion-safe:hover:scale-105", "motion-safe:active:scale-95");
      expect(getButton()).toHaveClass("motion-safe:hover:scale-100", "hover:brightness-95");
    });

    test.each(variants)("reacts to hover and press when the %s variant can be clicked", (variant) => {
      render(<Button variant={variant}>Go</Button>);
      expect(hoverClassesOf(getButton()).length).toBeGreaterThan(0);
    });

    test.each(variants)("doesn't react to hover or press when the %s variant is disabled or loading", (variant) => {
      const { rerender } = render(
        <Button variant={variant} disabled>
          Go
        </Button>
      );
      expect(hoverClassesOf(getButton())).toEqual([]);
      rerender(
        <Button variant={variant} loading>
          Go
        </Button>
      );
      expect(hoverClassesOf(getButton())).toEqual([]);
    });

    it("darkens the dark variant on hover, like .btn-primary", () => {
      render(<Button variant="dark">Get started</Button>);
      expect(getButton()).toHaveClass("hover:bg-black");
    });

    it("keeps the soft hover color on outline but not the chess pattern that comes with bg-soft", () => {
      render(<Button variant="outline">Cancel</Button>);
      expect(getButton()).toHaveClass("hover:bg-soft", "hover:bg-none");
    });

    it("turns transitions off when reduced motion is asked for", () => {
      render(<Button>Play</Button>);
      expect(getButton()).toHaveClass("transition", "motion-reduce:transition-none");
    });

    it("shows a dark focus ring with a light gap when tabbed to", async () => {
      const user = userEvent.setup();
      render(<Button>Play</Button>);
      await user.tab();
      expect(getButton()).toHaveFocus();
      expect(getButton()).toHaveClass(
        "focus-visible:outline-none",
        "focus-visible:ring-2",
        "focus-visible:ring-dark",
        "focus-visible:ring-offset-2",
        "focus-visible:ring-offset-light"
      );
    });
  });

  describe("clicks and keyboard", () => {
    it("calls onClick when clicked", async () => {
      const user = userEvent.setup();
      const onClick = jest.fn();
      render(<Button onClick={onClick}>Play</Button>);
      await user.click(getButton());
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("clicks with Enter and Space", async () => {
      const user = userEvent.setup();
      const onClick = jest.fn();
      render(<Button onClick={onClick}>Play</Button>);
      await user.tab();
      await user.keyboard("{Enter}");
      await user.keyboard(" ");
      expect(onClick).toHaveBeenCalledTimes(2);
    });

    it("doesn't submit its form unless it's type=submit", async () => {
      const user = userEvent.setup();
      const onSubmit = submitSpy();
      render(
        <form onSubmit={onSubmit}>
          <Button>Preview</Button>
        </form>
      );
      await user.click(getButton());
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("submits its form with type=submit, from a click or Enter in a field", async () => {
      const user = userEvent.setup();
      const onSubmit = submitSpy();
      render(
        <form onSubmit={onSubmit}>
          <label>
            Name
            <input />
          </label>
          <Button type="submit">Save</Button>
        </form>
      );
      await user.click(getButton());
      await user.type(screen.getByLabelText("Name"), "Ada{Enter}");
      expect(onSubmit).toHaveBeenCalledTimes(2);
    });

    it("passes other props through to the button", () => {
      render(
        <Button id="save" name="intent" value="save" form="profile" title="Save your profile" aria-pressed="true" data-testid="save-button">
          Save
        </Button>
      );
      const button = screen.getByTestId("save-button");
      expect(button).toHaveAttribute("id", "save");
      expect(button).toHaveAttribute("name", "intent");
      expect(button).toHaveAttribute("value", "save");
      expect(button).toHaveAttribute("form", "profile");
      expect(button).toHaveAttribute("title", "Save your profile");
      expect(button).toHaveAttribute("aria-pressed", "true");
    });
  });

  describe("disabled", () => {
    it("can't be clicked or tabbed to", async () => {
      const user = userEvent.setup();
      const onClick = jest.fn();
      render(
        <Button disabled onClick={onClick}>
          Play
        </Button>
      );
      await user.click(getButton());
      await user.tab();
      expect(getButton()).toBeDisabled();
      expect(getButton()).not.toHaveFocus();
      expect(onClick).not.toHaveBeenCalled();
    });

    it("fades out, drops its shadow and shows a not-allowed cursor", () => {
      render(<Button disabled>Play</Button>);
      expect(getButton()).toHaveClass("disabled:opacity-50", "disabled:shadow-none", "disabled:cursor-not-allowed");
    });

    it("doesn't submit its form", async () => {
      const user = userEvent.setup();
      const onSubmit = submitSpy();
      render(
        <form onSubmit={onSubmit}>
          <Button type="submit" disabled>
            Save
          </Button>
        </form>
      );
      await user.click(getButton());
      expect(onSubmit).not.toHaveBeenCalled();
    });
  });

  describe("loading", () => {
    it("shows a spinner and tells screen readers it's busy", () => {
      render(<Button loading>Save</Button>);
      expect(getButton("Save")).toHaveAttribute("aria-busy", "true");
      expect(getButton("Save")).toHaveAttribute("aria-disabled", "true");
      expect(screen.getByTestId("button-spinner")).toHaveAttribute("aria-hidden", "true");
    });

    it("stays focusable, unlike disabled", async () => {
      const user = userEvent.setup();
      render(<Button loading>Save</Button>);
      expect(getButton()).toBeEnabled();
      await user.tab();
      expect(getButton()).toHaveFocus();
    });

    it("keeps focus when a click starts loading", async () => {
      const user = userEvent.setup();
      function SaveButton() {
        const [loading, setLoading] = useState(false);
        return (
          <Button loading={loading} onClick={() => setLoading(true)}>
            Save
          </Button>
        );
      }
      render(<SaveButton />);
      await user.click(getButton());
      expect(getButton()).toHaveAttribute("aria-busy", "true");
      expect(getButton()).toHaveFocus();
    });

    it("ignores clicks, Enter and Space", async () => {
      const user = userEvent.setup();
      const onClick = jest.fn();
      render(
        <Button loading onClick={onClick}>
          Save
        </Button>
      );
      await user.click(getButton());
      await user.keyboard("{Enter}");
      await user.keyboard(" ");
      expect(onClick).not.toHaveBeenCalled();
    });

    it("stops a double click from saving twice", async () => {
      const user = userEvent.setup();
      const onSave = jest.fn();
      function SaveButton() {
        const [loading, setLoading] = useState(false);
        return (
          <Button
            loading={loading}
            onClick={() => {
              setLoading(true);
              onSave();
            }}
          >
            Save
          </Button>
        );
      }
      render(<SaveButton />);
      await user.dblClick(getButton());
      expect(onSave).toHaveBeenCalledTimes(1);
    });

    it("doesn't submit its form, from a click or Enter in a field", async () => {
      const user = userEvent.setup();
      const onSubmit = submitSpy();
      render(
        <form onSubmit={onSubmit}>
          <label>
            Name
            <input />
          </label>
          <Button type="submit" loading>
            Save
          </Button>
        </form>
      );
      await user.click(getButton());
      await user.type(screen.getByLabelText("Name"), "Ada{Enter}");
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("says loadingText instead of the label", () => {
      render(
        <Button loading loadingText="Saving…">
          Save
        </Button>
      );
      expect(getButton("Saving…")).toBeInTheDocument();
      expect(screen.queryByText("Save")).not.toBeInTheDocument();
    });

    it("keeps the label when there's no loadingText", () => {
      render(<Button loading>Save</Button>);
      expect(getButton("Save")).toBeInTheDocument();
    });

    it("ignores loadingText when it isn't loading", () => {
      render(<Button loadingText="Saving…">Save</Button>);
      expect(getButton("Save")).toBeInTheDocument();
    });

    it("swaps the left icon for the spinner and hides the right icon", () => {
      render(
        <Button loading leftIcon={<PlayIcon />} rightIcon={<ArrowIcon />}>
          Play
        </Button>
      );
      expect(screen.getByTestId("button-spinner")).toBeInTheDocument();
      expect(screen.queryByTestId("button-left-icon")).not.toBeInTheDocument();
      expect(screen.queryByTestId("button-right-icon")).not.toBeInTheDocument();
    });

    it("spins only when motion is allowed", () => {
      render(<Button loading>Save</Button>);
      expect(screen.getByTestId("button-spinner")).toHaveClass("motion-safe:animate-spin", "shrink-0");
    });

    test.each([
      ["sm", "h-3.5", "w-3.5"],
      ["md", "h-4", "w-4"],
      ["lg", "h-5", "w-5"],
    ] as const)("sizes the spinner for %s", (size, h, w) => {
      render(
        <Button size={size} loading>
          Save
        </Button>
      );
      expect(screen.getByTestId("button-spinner")).toHaveClass(h, w);
    });

    it("shows a wait cursor while busy", () => {
      render(<Button loading>Save</Button>);
      expect(getButton()).toHaveClass("aria-busy:cursor-wait");
    });

    it("doesn't pass a click on to a clickable parent, like a disabled button", async () => {
      const user = userEvent.setup();
      const onCardClick = jest.fn();
      const { rerender } = render(
        <div onClick={onCardClick}>
          <Button>Join</Button>
        </div>
      );
      await user.click(getButton());
      expect(onCardClick).toHaveBeenCalledTimes(1);
      rerender(
        <div onClick={onCardClick}>
          <Button loading>Join</Button>
        </div>
      );
      await user.click(getButton());
      await user.keyboard("{Enter}");
      expect(onCardClick).toHaveBeenCalledTimes(1);
    });

    it("goes back to normal when loading ends", async () => {
      const user = userEvent.setup();
      const onClick = jest.fn();
      const { rerender } = render(
        <Button loading onClick={onClick}>
          Save
        </Button>
      );
      rerender(<Button onClick={onClick}>Save</Button>);
      expect(getButton()).not.toHaveAttribute("aria-busy");
      expect(getButton()).not.toHaveAttribute("aria-disabled");
      expect(screen.queryByTestId("button-spinner")).not.toBeInTheDocument();
      await user.click(getButton());
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("stays disabled when it's disabled and loading", () => {
      render(
        <Button disabled loading>
          Save
        </Button>
      );
      expect(getButton()).toBeDisabled();
      expect(screen.getByTestId("button-spinner")).toBeInTheDocument();
    });

    it("keeps an aria-disabled passed in when it isn't loading", () => {
      render(<Button aria-disabled="true">Next</Button>);
      expect(getButton()).toHaveAttribute("aria-disabled", "true");
      expect(getButton()).not.toHaveAttribute("aria-busy");
    });
  });

  describe("icons", () => {
    it("puts icons before and after the label and hides them from screen readers", () => {
      render(
        <Button leftIcon={<PlayIcon />} rightIcon={<ArrowIcon />}>
          Next
        </Button>
      );
      const button = getButton("Next");
      // getAllBy* returns elements in page order.
      const parts = within(button).getAllByTestId(/^button-/);
      expect(parts.map((el) => el.dataset.testid)).toEqual(["button-left-icon", "button-label", "button-right-icon"]);
      const [left, , right] = parts;
      expect(left).toContainElement(screen.getByTestId("play-icon"));
      expect(right).toContainElement(screen.getByTestId("arrow-icon"));
      expect(left).toHaveAttribute("aria-hidden", "true");
      expect(right).toHaveAttribute("aria-hidden", "true");
      expect(button).toHaveAccessibleName("Next");
    });

    it("renders no icon boxes when there are no icons", () => {
      render(<Button>Next</Button>);
      expect(within(getButton()).getAllByTestId(/^button-/).map((el) => el.dataset.testid)).toEqual(["button-label"]);
      expect(screen.getByTestId("button-label")).toHaveTextContent("Next");
    });

    test.each([
      ["sm", "h-3.5", "w-3.5"],
      ["md", "h-4", "w-4"],
      ["lg", "h-5", "w-5"],
    ] as const)("sizes icons for %s, whatever size the icon comes in", (size, h, w) => {
      render(
        <Button size={size} leftIcon={<PlayIcon />} rightIcon={<ArrowIcon />}>
          Play
        </Button>
      );
      for (const id of ["button-left-icon", "button-right-icon"]) {
        expect(screen.getByTestId(id)).toHaveClass(h, w, "*:h-full", "*:w-full", "shrink-0");
      }
    });

    it("names an icon-only button by its aria-label", () => {
      render(
        <Button size="icon" variant="ghost" aria-label="Close">
          <PlayIcon />
        </Button>
      );
      expect(getButton("Close")).toBeInTheDocument();
      expect(screen.getByTestId("button-icon")).toHaveAttribute("aria-hidden", "true");
      expect(screen.getByTestId("button-icon")).toHaveClass("h-5", "w-5");
      expect(screen.queryByTestId("button-label")).not.toBeInTheDocument();
    });

    it("swaps the icon for the spinner while an icon-only button loads", () => {
      render(
        <Button size="icon" aria-label="Refresh" loading>
          <PlayIcon />
        </Button>
      );
      expect(getButton("Refresh")).toHaveAttribute("aria-busy", "true");
      expect(screen.getByTestId("button-spinner")).toHaveClass("h-5", "w-5");
      expect(screen.queryByTestId("button-icon")).not.toBeInTheDocument();
    });
  });

  describe("long labels", () => {
    it("ends a long label in … instead of overflowing its container", () => {
      render(<Button>Continue to the next puzzle in this set</Button>);
      expect(getButton()).toHaveClass("max-w-full", "whitespace-nowrap");
      expect(screen.getByTestId("button-label")).toHaveClass("min-w-0", "truncate");
    });

    it("doesn't cut off a link's underline", () => {
      render(<Button variant="link">Read more</Button>);
      expect(screen.getByTestId("button-label")).not.toHaveClass("truncate");
    });
  });

  it("merges className and lets it win over the variant", () => {
    render(
      <Button variant="dark" className="mt-4 rounded-full">
        Get started
      </Button>
    );
    expect(getButton()).toHaveClass("mt-4", "rounded-full", "bg-dark");
    expect(getButton()).not.toHaveClass("rounded-xl");
  });

  it("forwards its ref to the button", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<Button ref={ref}>Play</Button>);
    expect(ref.current).toBe(getButton());
    ref.current?.focus();
    expect(getButton()).toHaveFocus();
  });

  it("has a display name for React DevTools", () => {
    expect(Button.displayName).toBe("Button");
  });

  describe("buttonVariants", () => {
    it("styles a link like a button", () => {
      render(
        <a href="/lessons" className={buttonVariants({ variant: "outline", size: "lg" })}>
          Lessons
        </a>
      );
      expect(screen.getByRole("link", { name: "Lessons" })).toHaveClass(
        "border-2",
        "border-dark",
        "h-12",
        "inline-flex",
        "focus-visible:ring-dark"
      );
    });

    it("gives links the hover and press styles too, since a link can't be disabled", () => {
      const classes = buttonVariants({ variant: "outline" }).split(" ");
      expect(classes).toEqual(expect.arrayContaining(["hover:bg-soft", "hover:bg-none", "motion-safe:hover:scale-105"]));
    });

    it("defaults to primary and md", () => {
      expect(buttonVariants().split(" ")).toEqual(expect.arrayContaining(["bg-primary", "text-dark", "h-10"]));
    });

    it("sorts out conflicting classes, like the link variant dropping the box", () => {
      const classes = buttonVariants({ variant: "link" }).split(" ");
      expect(classes).toEqual(expect.arrayContaining(["h-auto", "px-0", "rounded"]));
      expect(classes).not.toEqual(expect.arrayContaining(["h-10"]));
      expect(classes).not.toEqual(expect.arrayContaining(["px-5"]));
      expect(classes).not.toEqual(expect.arrayContaining(["rounded-xl"]));
    });
  });

  it("is exported from the folder's index", () => {
    expect(barrel.Button).toBe(Button);
    expect(barrel.buttonVariants).toBe(buttonVariants);
  });

  it("uses design tokens only: no inline styles, hex values or bracket classes", () => {
    // The button and every part it draws: label, icon boxes and spinner.
    const check = (button: HTMLElement) => {
      for (const el of [button, ...within(button).getAllByTestId(/^button-/)]) {
        expect(el).not.toHaveAttribute("style");
        expect(el.getAttribute("class") ?? "").not.toMatch(/\[|#/);
      }
    };
    for (const variant of variants) {
      for (const size of textSizes) {
        const { unmount } = render(
          <Button variant={variant} size={size} fullWidth leftIcon={<PlayIcon />} rightIcon={<ArrowIcon />}>
            Go
          </Button>
        );
        check(getButton());
        unmount();
      }
      const { unmount } = render(
        <Button variant={variant} size="icon" aria-label="Busy" loading>
          <PlayIcon />
        </Button>
      );
      check(getButton("Busy"));
      unmount();
    }
  });
});
