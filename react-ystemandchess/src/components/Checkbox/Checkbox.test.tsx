import { createRef, useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Checkbox, checkboxVariants } from "./Checkbox";
import * as barrel from ".";

const variants = ["default", "filled"] as const;
const sizes = ["sm", "md", "lg"] as const;

const box = (name?: string) => screen.getByRole<HTMLInputElement>("checkbox", name ? { name } : undefined);
const classesOf = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
const hoverClassesOf = (el: Element) => classesOf(el).filter((c) => c.startsWith("hover:"));
const describedIds = (el: Element) => (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);

// The tokens in tailwind.config.js, plus transparent for an invisible border.
const brandColors = [
  "primary",
  "secondary",
  "soft",
  "accent",
  "dark",
  "gray",
  "muted",
  "borderLight",
  "light",
  "red",
  "redLight",
  "transparent",
];
// Classes that start like a color but set a size, a width, a style or no color at all.
const notAColor =
  /^(text-(xs|sm|base|lg|xl|\dxl|left|center|right)|border(-[xytblr])?(-\d)?|border-(dashed|dotted|solid|none)|ring(-\d)?|ring-offset-\d|bg-none)$/;

describe("Checkbox", () => {
  describe("rendering", () => {
    it("renders a real checkbox, unchecked by default", () => {
      render(<Checkbox aria-label="Remember me" />);
      const input = box("Remember me");
      expect(input.tagName).toBe("INPUT");
      expect(input).toHaveAttribute("type", "checkbox");
      expect(input).not.toBeChecked();
      expect(input).not.toBePartiallyChecked();
    });

    it("falls back to the default variant and md size", () => {
      render(<Checkbox aria-label="Remember me" />);
      expect(classesOf(box())).toEqual(
        expect.arrayContaining(["border-2", "border-muted", "bg-light", "h-5", "w-5", "rounded-md"])
      );
    });

    it("hides the browser's own box, so every browser shows ours", () => {
      render(<Checkbox aria-label="Remember me" />);
      expect(classesOf(box())).toContain("appearance-none");
    });

    it("doesn't get squeezed next to a long label", () => {
      render(<Checkbox label="A very long label that needs more than one line" />);
      expect(classesOf(box())).toContain("shrink-0");
    });
  });

  describe("variants", () => {
    it("default has the same edge and fill as Input's default", () => {
      render(<Checkbox aria-label="Remember me" variant="default" />);
      expect(classesOf(box())).toEqual(expect.arrayContaining(["border-2", "border-muted", "bg-light"]));
    });

    it("filled has Input's soft fill, with an edge all the way around", () => {
      render(<Checkbox aria-label="Remember me" variant="filled" />);
      const classes = classesOf(box());
      expect(classes).toEqual(expect.arrayContaining(["border-2", "border-gray", "bg-soft"]));
      expect(classes).not.toContain("bg-light");
    });

    it("filled turns off the chess pattern image that bg-soft brings", () => {
      render(<Checkbox aria-label="Remember me" variant="filled" />);
      expect(classesOf(box())).toContain("bg-none");
    });

    test.each(variants)("%s is green with a dark edge when it's checked or indeterminate", (variant) => {
      render(<Checkbox aria-label="Remember me" variant={variant} />);
      expect(classesOf(box())).toEqual(
        expect.arrayContaining([
          "checked:bg-primary",
          "checked:border-dark",
          "indeterminate:bg-primary",
          "indeterminate:border-dark",
        ])
      );
    });

    test.each(variants)("%s darkens its edge on hover", (variant) => {
      render(<Checkbox aria-label="Remember me" variant={variant} />);
      expect(hoverClassesOf(box())).toEqual(["hover:border-dark"]);
    });
  });

  describe("sizes", () => {
    test.each([
      ["sm", ["h-4", "w-4", "rounded"]],
      ["md", ["h-5", "w-5", "rounded-md"]],
      ["lg", ["h-6", "w-6", "rounded-lg"]],
    ] as const)("%s sets the size of the box", (size, expected) => {
      render(<Checkbox aria-label="Remember me" size={size} />);
      expect(classesOf(box())).toEqual(expect.arrayContaining([...expected]));
    });

    test.each([
      ["sm", "text-sm", "text-xs"],
      ["md", "text-sm", "text-sm"],
      ["lg", "text-base", "text-sm"],
    ] as const)("%s sizes its label, helper and error text to match", (size, labelText, messageText) => {
      const { rerender } = render(<Checkbox label="Remember me" size={size} helperText="On this device" />);
      expect(screen.getByText("Remember me")).toHaveClass(labelText);
      expect(screen.getByText("On this device")).toHaveClass(messageText);
      rerender(<Checkbox label="Remember me" size={size} errorText="Not allowed here" />);
      expect(screen.getByTestId("checkbox-error")).toHaveClass(messageText);
    });

    test.each([
      ["sm", true],
      ["md", false],
      ["lg", false],
    ] as const)("%s lines up with the first line of its label", (size, offset) => {
      render(<Checkbox label="Remember me" size={size} />);
      expect(classesOf(screen.getByTestId("checkbox-box")).includes("mt-0.5")).toBe(offset);
    });
  });

  describe("the check and the dash", () => {
    it("shows the check when checked and the dash when indeterminate, even if it's also checked", () => {
      render(<Checkbox aria-label="Remember me" />);
      expect(classesOf(screen.getByTestId("checkbox-check"))).toEqual(
        expect.arrayContaining(["invisible", "peer-checked:visible", "peer-indeterminate:invisible"])
      );
      const dash = classesOf(screen.getByTestId("checkbox-dash"));
      expect(dash).toEqual(expect.arrayContaining(["invisible", "peer-indeterminate:visible"]));
      expect(dash).not.toContain("peer-checked:visible");
      expect(classesOf(box())).toContain("peer");
    });

    test.each(["checkbox-check", "checkbox-dash"])("%s is skipped by screen readers and clicks go through it", (id) => {
      render(<Checkbox aria-label="Remember me" />);
      const mark = screen.getByTestId(id);
      expect(mark).toHaveAttribute("aria-hidden", "true");
      expect(mark).toHaveClass("pointer-events-none", "text-dark", "peer-disabled:opacity-50");
    });
  });

  describe("indeterminate", () => {
    it("can be set with the prop, and turned off again", () => {
      const { rerender } = render(<Checkbox label="All lessons" indeterminate />);
      expect(box()).toBePartiallyChecked();
      rerender(<Checkbox label="All lessons" indeterminate={false} />);
      expect(box()).not.toBePartiallyChecked();
    });

    it("can be set with the ref, and stays when the parent renders again", () => {
      const ref = createRef<HTMLInputElement>();
      const { rerender } = render(<Checkbox label="All lessons" ref={ref} />);
      ref.current!.indeterminate = true;
      expect(box()).toBePartiallyChecked();
      rerender(<Checkbox label="All lessons" ref={ref} helperText="Some are picked" />);
      expect(box()).toBePartiallyChecked();
    });

    it("isn't the same as checked, so a form doesn't send it", () => {
      render(
        <form data-testid="form">
          <Checkbox label="All lessons" name="all" indeterminate />
        </form>
      );
      expect(box()).not.toBeChecked();
      const sent = new FormData(screen.getByTestId<HTMLFormElement>("form"));
      expect(sent.has("all")).toBe(false);
    });

    it("works as a select all box", async () => {
      const user = userEvent.setup();
      const lessons = ["Openings", "Tactics", "Endgames"];
      function Lessons() {
        const [picked, setPicked] = useState<string[]>(["Tactics"]);
        return (
          <>
            <Checkbox
              label="All lessons"
              checked={picked.length === lessons.length}
              indeterminate={picked.length > 0 && picked.length < lessons.length}
              onChange={(e) => setPicked(e.target.checked ? lessons : [])}
            />
            {lessons.map((lesson) => (
              <Checkbox
                key={lesson}
                label={lesson}
                checked={picked.includes(lesson)}
                onChange={(e) =>
                  setPicked(e.target.checked ? [...picked, lesson] : picked.filter((other) => other !== lesson))
                }
              />
            ))}
          </>
        );
      }
      render(<Lessons />);
      expect(box("All lessons")).toBePartiallyChecked();

      await user.click(box("All lessons"));
      expect(box("All lessons")).toBeChecked();
      expect(box("All lessons")).not.toBePartiallyChecked();
      lessons.forEach((lesson) => expect(box(lesson)).toBeChecked());

      await user.click(box("Openings"));
      expect(box("All lessons")).toBePartiallyChecked();
      expect(box("All lessons")).not.toBeChecked();

      await user.click(box("Tactics"));
      await user.click(box("Endgames"));
      expect(box("All lessons")).not.toBePartiallyChecked();
      expect(box("All lessons")).not.toBeChecked();
    });

    it("stays how the prop says after a click, even if the parent doesn't change anything", async () => {
      const user = userEvent.setup();
      const onChange = jest.fn();
      render(<Checkbox label="All lessons" checked={false} indeterminate onChange={onChange} />);
      await user.click(box());
      expect(onChange).toHaveBeenCalledTimes(1);
      // The browser turns indeterminate off on a click.
      expect(box()).toBePartiallyChecked();
      expect(box()).not.toBeChecked();
    });
  });

  describe("invalid", () => {
    it("isn't invalid by default", () => {
      render(<Checkbox aria-label="Terms" />);
      expect(box()).not.toHaveAttribute("aria-invalid");
    });

    test.each([
      ["default", "bg-light"],
      ["filled", "bg-redLight"],
    ] as const)("invalid %s gets a red edge and aria-invalid", (variant, background) => {
      render(<Checkbox aria-label="Terms" variant={variant} invalid />);
      expect(box()).toHaveAttribute("aria-invalid", "true");
      const classes = classesOf(box());
      expect(classes).toEqual(expect.arrayContaining(["border-red", background]));
      expect(classes).not.toContain("border-muted");
      expect(classes).not.toContain("border-gray");
    });

    test.each(variants)("invalid %s stays red when it's checked or indeterminate", (variant) => {
      render(<Checkbox aria-label="Terms" variant={variant} invalid />);
      const classes = classesOf(box());
      expect(classes).toEqual(
        expect.arrayContaining([
          "checked:border-red",
          "checked:bg-redLight",
          "indeterminate:border-red",
          "indeterminate:bg-redLight",
        ])
      );
      expect(classes).not.toContain("checked:bg-primary");
      expect(classes).not.toContain("indeterminate:bg-primary");
    });

    test.each(variants)("invalid %s keeps its red edge on hover", (variant) => {
      render(<Checkbox aria-label="Terms" variant={variant} invalid />);
      expect(hoverClassesOf(box())).toEqual([]);
    });

    it("is invalid when there's error text, even without the invalid prop", () => {
      render(<Checkbox label="Terms" errorText="Accept the terms" />);
      expect(box()).toHaveAttribute("aria-invalid", "true");
      expect(classesOf(box())).toContain("border-red");
    });

    it("can be invalid without a message, like when the form shows one error at the top", () => {
      render(<Checkbox aria-label="Terms" invalid aria-describedby="form-error" />);
      expect(box()).toHaveAttribute("aria-invalid", "true");
      expect(describedIds(box())).toEqual(["form-error"]);
    });
  });

  describe("disabled", () => {
    it("can be disabled, on or off", async () => {
      const user = userEvent.setup();
      const onChange = jest.fn();
      render(
        <>
          <Checkbox label="Off" disabled onChange={onChange} />
          <Checkbox label="On" disabled defaultChecked onChange={onChange} />
        </>
      );
      expect(box("Off")).toBeDisabled();
      expect(classesOf(box("Off"))).toEqual(
        expect.arrayContaining(["disabled:cursor-not-allowed", "disabled:opacity-50"])
      );
      await user.click(box("Off"));
      await user.click(screen.getByText("Off"));
      await user.click(screen.getByText("On"));
      expect(onChange).not.toHaveBeenCalled();
      expect(box("Off")).not.toBeChecked();
      expect(box("On")).toBeChecked();
    });

    it("fades its label too", () => {
      const { rerender } = render(<Checkbox label="Remember me" disabled />);
      expect(screen.getByText("Remember me")).toHaveClass("opacity-50", "cursor-not-allowed");
      rerender(<Checkbox label="Remember me" />);
      expect(screen.getByText("Remember me")).toHaveClass("cursor-pointer");
      expect(screen.getByText("Remember me")).not.toHaveClass("opacity-50");
    });

    it("is skipped by Tab", async () => {
      const user = userEvent.setup();
      render(
        <>
          <Checkbox label="First" />
          <Checkbox label="Second" disabled />
          <Checkbox label="Third" />
        </>
      );
      await user.tab();
      expect(box("First")).toHaveFocus();
      await user.tab();
      expect(box("Third")).toHaveFocus();
    });

    test.each(variants)("%s has no hover", (variant) => {
      render(<Checkbox aria-label="Remember me" variant={variant} disabled />);
      expect(hoverClassesOf(box())).toEqual([]);
    });
  });

  describe("checking the box", () => {
    it("uncontrolled: starts from defaultChecked and toggles on its own", async () => {
      const user = userEvent.setup();
      render(<Checkbox label="Remember me" defaultChecked />);
      expect(box()).toBeChecked();
      await user.click(box());
      expect(box()).not.toBeChecked();
      await user.click(box());
      expect(box()).toBeChecked();
    });

    it("controlled: follows checked and calls onChange", async () => {
      const user = userEvent.setup();
      const onChange = jest.fn();
      function Form() {
        const [checked, setChecked] = useState(false);
        return (
          <Checkbox
            label="Terms"
            checked={checked}
            onChange={(e) => {
              onChange(e.target.checked);
              setChecked(e.target.checked);
            }}
          />
        );
      }
      render(<Form />);
      await user.click(box());
      expect(box()).toBeChecked();
      await user.click(box());
      expect(box()).not.toBeChecked();
      expect(onChange.mock.calls).toEqual([[true], [false]]);
    });

    it("controlled: doesn't change if the parent doesn't change checked", async () => {
      const user = userEvent.setup();
      render(<Checkbox label="Terms" checked={false} onChange={() => {}} />);
      await user.click(box());
      expect(box()).not.toBeChecked();
    });

    it("toggles with Space and keeps focus", async () => {
      const user = userEvent.setup();
      render(<Checkbox label="Remember me" />);
      await user.tab();
      expect(box()).toHaveFocus();
      await user.keyboard(" ");
      expect(box()).toBeChecked();
      await user.keyboard(" ");
      expect(box()).not.toBeChecked();
      expect(box()).toHaveFocus();
    });
  });

  describe("label, helper and error text", () => {
    it("links the label to the box, so clicking the text ticks it once", async () => {
      const user = userEvent.setup();
      const onChange = jest.fn();
      render(<Checkbox label="Remember me" onChange={onChange} />);
      expect(screen.getByLabelText("Remember me")).toBe(box());
      await user.click(screen.getByText("Remember me"));
      expect(box()).toBeChecked();
      expect(onChange).toHaveBeenCalledTimes(1);
    });

    it("can have a link in the label, and is still read as one sentence", () => {
      render(
        <Checkbox
          label={
            <>
              I agree to the <a href="#terms">terms</a>
            </>
          }
        />
      );
      expect(screen.getByRole("link", { name: "terms" })).toHaveAttribute("href", "#terms");
      expect(box("I agree to the terms")).toBeInTheDocument();
    });

    it("lets a long label with a link wrap like a normal sentence", () => {
      render(<Checkbox label="I agree to the terms" />);
      const label = screen.getByText("I agree to the terms");
      expect(label).toHaveClass("block", "break-words", "max-w-full");
      expect(label).not.toHaveClass("inline-flex");
    });

    it("isn't bold like a field's label, since it can be a whole sentence", () => {
      render(<Checkbox label="Remember me" />);
      expect(screen.getByText("Remember me")).toHaveClass("font-normal", "text-dark");
      expect(screen.getByText("Remember me")).not.toHaveClass("font-bold");
    });

    it("uses the id you give it", () => {
      render(<Checkbox id="terms" label="Terms" />);
      expect(box()).toHaveAttribute("id", "terms");
      expect(screen.getByText("Terms")).toHaveAttribute("for", "terms");
    });

    it("gives each box its own id when you don't", () => {
      render(
        <>
          <Checkbox label="Openings" />
          <Checkbox label="Endgames" />
        </>
      );
      expect(box("Openings").id).toBeTruthy();
      expect(box("Openings").id).not.toBe(box("Endgames").id);
      // Usable in a CSS selector: no colons from useId.
      expect(box("Openings").id).not.toMatch(/:/);
    });

    it("reads the helper text with the box", () => {
      render(<Checkbox label="Email me" helperText="About once a week" />);
      expect(box("Email me")).toHaveAccessibleDescription("About once a week");
    });

    it("reads the error text with the box and keeps any describedby you set", () => {
      render(<Checkbox label="Terms" errorText="Accept the terms to sign up" aria-describedby="terms-tip" />);
      const ids = describedIds(box());
      expect(ids[0]).toBe("terms-tip");
      expect(ids).toContain(screen.getByTestId("checkbox-error").id);
      expect(screen.getByTestId("checkbox-error")).toHaveTextContent("Accept the terms to sign up");
    });

    it("shows the error instead of the helper text while there is one", () => {
      const { rerender } = render(<Checkbox label="Terms" helperText="You can read them first" />);
      rerender(<Checkbox label="Terms" helperText="You can read them first" errorText="Accept the terms" />);
      expect(screen.queryByText("You can read them first")).not.toBeInTheDocument();
      expect(box()).toHaveAccessibleDescription("Accept the terms");
    });

    it("announces the error when it shows up", () => {
      render(<Checkbox label="Terms" />);
      // The live region is there before the error, so screen readers notice it.
      const region = screen.getByTestId("checkbox-error");
      expect(region).toHaveAttribute("aria-live", "polite");
      expect(region).toBeEmptyDOMElement();
      expect(box()).not.toHaveAttribute("aria-describedby");
    });

    it("shows the error as dark text with a red icon screen readers skip", () => {
      render(<Checkbox label="Terms" errorText="Accept the terms" />);
      expect(screen.getByTestId("checkbox-error")).toHaveClass("text-dark");
      expect(screen.getByTestId("checkbox-error-icon")).toHaveAttribute("aria-hidden", "true");
      expect(screen.getByTestId("checkbox-error-icon")).toHaveClass("text-red");
    });

    it("keeps the same box and its focus when an error shows up and goes away", async () => {
      const user = userEvent.setup();
      function Form() {
        const [checked, setChecked] = useState(true);
        return (
          <Checkbox
            label="Terms"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            errorText={checked ? undefined : "Accept the terms to sign up"}
          />
        );
      }
      render(<Form />);
      const input = box();
      await user.tab();
      await user.keyboard(" ");
      expect(screen.getByText("Accept the terms to sign up")).toBeInTheDocument();
      expect(box()).toBe(input);
      expect(input).toHaveFocus();
      await user.keyboard(" ");
      expect(screen.queryByText("Accept the terms to sign up")).not.toBeInTheDocument();
      expect(input).not.toHaveAttribute("aria-invalid");
      expect(input).toHaveFocus();
    });

    test.each([null, false, ""])("treats %p error text as no error", (errorText) => {
      render(<Checkbox label="Terms" errorText={errorText as never} />);
      expect(box()).not.toHaveAttribute("aria-invalid");
      expect(screen.getByTestId("checkbox-error")).toBeEmptyDOMElement();
    });

    it("marks a required box with a * that screen readers skip, and required on the input", () => {
      render(<Checkbox label="Terms" required />);
      expect(box("Terms")).toBeRequired();
      expect(screen.getByTestId("label-required")).toHaveAttribute("aria-hidden", "true");
    });

    it("puts containerClassName on the box around everything", () => {
      render(<Checkbox label="Terms" containerClassName="max-w-sm" />);
      expect(screen.getByTestId("checkbox-field")).toHaveClass("max-w-sm", "flex");
      expect(box()).not.toHaveClass("max-w-sm");
    });
  });

  describe("focus", () => {
    test.each(variants)("%s shows a dark focus ring with a light gap", (variant) => {
      render(<Checkbox aria-label="Remember me" variant={variant} />);
      expect(classesOf(box())).toEqual(
        expect.arrayContaining([
          "focus-visible:outline-none",
          "focus-visible:ring-2",
          "focus-visible:ring-dark",
          "focus-visible:ring-offset-2",
          "focus-visible:ring-offset-light",
        ])
      );
    });

    it("turns off its color transition for reduced motion", () => {
      render(<Checkbox aria-label="Remember me" />);
      expect(classesOf(box())).toEqual(expect.arrayContaining(["transition-colors", "motion-reduce:transition-none"]));
    });
  });

  describe("props", () => {
    it("lets className win over the built-in classes", () => {
      render(<Checkbox aria-label="Remember me" className="h-8 w-8 rounded-none border-gray checked:bg-accent" />);
      const classes = classesOf(box());
      expect(classes).toEqual(
        expect.arrayContaining(["h-8", "w-8", "rounded-none", "border-gray", "checked:bg-accent"])
      );
      ["h-5", "w-5", "rounded-md", "border-muted", "checked:bg-primary"].forEach((c) => expect(classes).not.toContain(c));
    });

    it("forwards an object ref to the input", () => {
      const ref = createRef<HTMLInputElement>();
      render(<Checkbox aria-label="Remember me" ref={ref} />);
      expect(ref.current).toBe(box());
      ref.current?.focus();
      expect(box()).toHaveFocus();
    });

    it("forwards a function ref, and clears it when it goes away", () => {
      const ref = jest.fn();
      const { unmount } = render(<Checkbox aria-label="Remember me" ref={ref} />);
      expect(ref).toHaveBeenCalledWith(box());
      unmount();
      expect(ref).toHaveBeenLastCalledWith(null);
    });

    it("passes other props through to the input", async () => {
      const user = userEvent.setup();
      const onBlur = jest.fn();
      render(<Checkbox label="Openings" name="topics" value="openings" data-testid="field" title="Pick a topic" onBlur={onBlur} />);
      const input = screen.getByTestId("field");
      expect(input).toBe(box());
      expect(input).toHaveAttribute("name", "topics");
      expect(input).toHaveAttribute("value", "openings");
      expect(input).toHaveAttribute("title", "Pick a topic");
      await user.click(input);
      await user.tab();
      expect(onBlur).toHaveBeenCalledTimes(1);
    });

    it("doesn't put size or indeterminate on the input as attributes", () => {
      render(<Checkbox aria-label="Remember me" size="lg" indeterminate />);
      expect(box()).not.toHaveAttribute("size");
      expect(box()).not.toHaveAttribute("indeterminate");
    });
  });

  describe("forms", () => {
    it("sends the picked values", async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn((e) => e.preventDefault());
      render(
        <form onSubmit={onSubmit}>
          <Checkbox label="Openings" name="topics" value="openings" />
          <Checkbox label="Tactics" name="topics" value="tactics" defaultChecked />
          <Checkbox label="Endgames" name="topics" value="endgames" />
          <button type="submit">Save</button>
        </form>
      );
      await user.click(screen.getByText("Endgames"));
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(new FormData(onSubmit.mock.calls[0][0].target).getAll("topics")).toEqual(["tactics", "endgames"]);
    });

    it("a required box has to be checked before the form is valid", async () => {
      const user = userEvent.setup();
      render(
        <form data-testid="form">
          <Checkbox label="Terms" required />
        </form>
      );
      const form = screen.getByTestId<HTMLFormElement>("form");
      expect(form.checkValidity()).toBe(false);
      await user.click(box());
      expect(form.checkValidity()).toBe(true);
    });

    it("goes back to how it started when the form is reset", async () => {
      const user = userEvent.setup();
      render(
        <form>
          <Checkbox label="Openings" />
          <Checkbox label="Tactics" defaultChecked />
          <button type="reset">Reset</button>
        </form>
      );
      await user.click(box("Openings"));
      await user.click(box("Tactics"));
      await user.click(screen.getByRole("button", { name: "Reset" }));
      expect(box("Openings")).not.toBeChecked();
      expect(box("Tactics")).toBeChecked();
    });
  });

  describe("checkboxVariants", () => {
    it("gives the same classes as the Checkbox", () => {
      render(<Checkbox aria-label="Remember me" variant="filled" size="lg" />);
      expect(checkboxVariants({ variant: "filled", size: "lg" }).split(" ").sort()).toEqual(classesOf(box()).sort());
    });

    it("leaves the hover off when it's invalid", () => {
      expect(checkboxVariants({ invalid: true })).not.toMatch(/hover:/);
      expect(checkboxVariants()).toMatch(/hover:border-dark/);
    });
  });

  it("exports everything from the barrel", () => {
    expect(barrel.Checkbox).toBe(Checkbox);
    expect(barrel.checkboxVariants).toBe(checkboxVariants);
  });

  it("has a display name for React DevTools", () => {
    expect(Checkbox.displayName).toBe("Checkbox");
  });

  it("uses brand tokens only: no inline styles, hex values or bracket classes", () => {
    // Everything Checkbox puts on the page: the box, label, *, icons and messages.
    const check = (html: string) => {
      expect(html).not.toMatch(/\sstyle=/);
      // The icons take their color from the text color.
      expect(html).not.toMatch(/\s(fill|stroke)="(?!none"|currentColor")/);
      const classes = Array.from(html.matchAll(/\sclass="([^"]*)"/g)).flatMap((match) => match[1].split(/\s+/));
      expect(classes.length).toBeGreaterThan(40);
      for (const cls of classes) {
        expect(cls).not.toMatch(/\[|#/);
        const base = cls.split(":").pop() ?? "";
        if (!/^(bg|text|border(-[xytblr])?|ring|ring-offset)-/.test(base) || notAColor.test(base)) continue;
        const color = base.replace(/^(ring-offset|bg|text|border(-[xytblr])?|ring)-/, "").split("/")[0];
        expect(brandColors).toContain(color);
      }
    };
    for (const variant of variants) {
      for (const size of sizes) {
        for (const state of [{}, { invalid: true }, { disabled: true }, { indeterminate: true }, { defaultChecked: true }]) {
          const { container, unmount } = render(
            <Checkbox
              variant={variant}
              size={size}
              label="Terms"
              required
              helperText={"invalid" in state ? undefined : "Hint"}
              errorText={"invalid" in state ? "Wrong" : undefined}
              {...state}
            />
          );
          check(container.innerHTML);
          unmount();
        }
      }
    }
  });
});
