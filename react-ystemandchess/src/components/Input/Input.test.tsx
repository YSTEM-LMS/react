import { createRef, useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Input, Label, inputVariants } from "./Input";
import * as barrel from ".";

const variants = ["default", "filled"] as const;
const sizes = ["sm", "md", "lg"] as const;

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

describe("Input", () => {
  describe("rendering", () => {
    it("renders a text box by default", () => {
      render(<Input aria-label="Username" />);
      const input = screen.getByRole("textbox", { name: "Username" });
      expect(input.tagName).toBe("INPUT");
      expect(input).toHaveAttribute("type", "text");
    });

    test.each(["email", "password", "number", "search", "tel", "url", "date"] as const)(
      "passes type=%s through",
      (type) => {
        render(<Input type={type} data-testid="field" aria-label="Field" />);
        expect(screen.getByTestId("field")).toHaveAttribute("type", type);
      }
    );

    it("falls back to the default variant and md size", () => {
      render(<Input aria-label="Name" />);
      const classes = classesOf(screen.getByRole("textbox"));
      expect(classes).toEqual(expect.arrayContaining(["border-muted", "bg-light", "h-10", "text-base", "rounded-xl"]));
    });

    it("fills the width of its container and can shrink in a flex row", () => {
      render(<Input aria-label="Name" />);
      expect(classesOf(screen.getByRole("textbox"))).toEqual(expect.arrayContaining(["w-full", "min-w-0"]));
    });
  });

  describe("variants", () => {
    it("default has a visible edge on a light background", () => {
      render(<Input aria-label="Name" variant="default" />);
      expect(classesOf(screen.getByRole("textbox"))).toEqual(expect.arrayContaining(["border-2", "border-muted", "bg-light"]));
    });

    it("filled has a soft fill with a line underneath and a straight bottom", () => {
      render(<Input aria-label="Name" variant="filled" />);
      const classes = classesOf(screen.getByRole("textbox"));
      expect(classes).toEqual(
        expect.arrayContaining(["bg-soft", "border-primary/20", "border-b-gray", "rounded-b-none", "rounded-xl"])
      );
    });

    it("filled keeps a faint green edge so it shows on the bg-soft page", () => {
      render(<Input aria-label="Name" variant="filled" />);
      expect(classesOf(screen.getByRole("textbox"))).toContain("border-primary/20");
    });

    it("filled turns off the chess pattern image that bg-soft brings", () => {
      render(<Input aria-label="Name" variant="filled" />);
      expect(classesOf(screen.getByRole("textbox"))).toContain("bg-none");
    });

    test.each(variants)("%s keeps dark text, a dark caret and gray placeholders", (variant) => {
      render(<Input aria-label="Name" variant={variant} />);
      expect(classesOf(screen.getByRole("textbox"))).toEqual(
        expect.arrayContaining(["text-dark", "caret-dark", "placeholder:text-gray"])
      );
    });

    test.each(variants)("%s darkens its edge on hover", (variant) => {
      render(<Input aria-label="Name" variant={variant} />);
      expect(hoverClassesOf(screen.getByRole("textbox"))).toEqual([
        variant === "default" ? "hover:border-gray" : "hover:border-b-dark",
      ]);
    });
  });

  describe("sizes", () => {
    // The same heights as Button's sm, md and lg.
    test.each([
      ["sm", "h-8", "rounded-lg", "px-3"],
      ["md", "h-10", "rounded-xl", "px-4"],
      ["lg", "h-12", "rounded-xl", "px-4"],
    ] as const)("%s is %s high", (size, height, rounded, padding) => {
      render(<Input aria-label="Name" size={size} />);
      expect(classesOf(screen.getByRole("textbox"))).toEqual(expect.arrayContaining([height, rounded, padding]));
    });

    it("keeps small fields at 16px text on phones so iOS doesn't zoom in", () => {
      render(<Input aria-label="Name" size="sm" />);
      expect(classesOf(screen.getByRole("textbox"))).toEqual(expect.arrayContaining(["text-base", "sm:text-sm"]));
    });

    it("lg uses bigger text", () => {
      render(<Input aria-label="Name" size="lg" />);
      expect(classesOf(screen.getByRole("textbox"))).toContain("text-lg");
    });

    test.each([
      ["sm", "text-xs"],
      ["md", "text-sm"],
      ["lg", "text-sm"],
    ] as const)("%s sizes its helper and error text to match", (size, text) => {
      const { rerender } = render(<Input label="Email" size={size} helperText="We never share it" />);
      expect(screen.getByText("We never share it")).toHaveClass(text);
      rerender(<Input label="Email" size={size} errorText="Enter an email" />);
      expect(screen.getByTestId("input-error")).toHaveClass(text);
    });

    test.each([
      ["sm", "text-sm"],
      ["md", "text-sm"],
      ["lg", "text-base"],
    ] as const)("%s sizes its label to match", (size, text) => {
      render(<Input label="Email" size={size} />);
      expect(screen.getByText("Email")).toHaveClass(text);
    });
  });

  describe("invalid", () => {
    it("isn't invalid by default", () => {
      render(<Input aria-label="Name" />);
      expect(screen.getByRole("textbox")).not.toHaveAttribute("aria-invalid");
    });

    test.each([
      ["default", ["border-red"]],
      ["filled", ["border-red/30", "border-b-red", "bg-redLight"]],
    ] as const)("invalid %s gets a red edge and aria-invalid", (variant, expected) => {
      render(<Input aria-label="Name" variant={variant} invalid />);
      const input = screen.getByRole("textbox");
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(classesOf(input)).toEqual(expect.arrayContaining([...expected]));
      expect(classesOf(input)).not.toContain("border-muted");
      expect(classesOf(input)).not.toContain("border-b-gray");
    });

    test.each(variants)("invalid %s keeps its red edge on hover", (variant) => {
      render(<Input aria-label="Name" variant={variant} invalid />);
      expect(hoverClassesOf(screen.getByRole("textbox"))).toEqual([]);
    });

    it("is invalid when there's error text, even without the invalid prop", () => {
      render(<Input label="Email" errorText="Enter an email" />);
      expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
      expect(classesOf(screen.getByLabelText("Email"))).toContain("border-red");
    });

    it("can be invalid without a message, like when the form shows one error at the top", () => {
      render(<Input aria-label="Password" invalid aria-describedby="form-error" />);
      const input = screen.getByRole("textbox");
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(describedIds(input)).toEqual(["form-error"]);
    });

    it("passes aria-invalid through when it isn't invalid itself", () => {
      render(<Input aria-label="Name" aria-invalid="grammar" />);
      expect(screen.getByRole("textbox")).toHaveAttribute("aria-invalid", "grammar");
    });
  });

  describe("disabled and read-only", () => {
    it("can be disabled", () => {
      render(<Input aria-label="Name" disabled />);
      const input = screen.getByRole("textbox");
      expect(input).toBeDisabled();
      expect(classesOf(input)).toEqual(expect.arrayContaining(["disabled:cursor-not-allowed", "disabled:opacity-50"]));
    });

    it("doesn't take typing when disabled", async () => {
      const user = userEvent.setup();
      const onChange = jest.fn();
      render(<Input aria-label="Name" disabled onChange={onChange} />);
      await user.type(screen.getByRole("textbox"), "abc");
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole("textbox")).toHaveValue("");
    });

    it("is skipped by Tab when disabled", async () => {
      const user = userEvent.setup();
      render(
        <>
          <Input aria-label="First" />
          <Input aria-label="Second" disabled />
          <Input aria-label="Third" />
        </>
      );
      await user.tab();
      expect(screen.getByRole("textbox", { name: "First" })).toHaveFocus();
      await user.tab();
      expect(screen.getByRole("textbox", { name: "Third" })).toHaveFocus();
    });

    test.each(variants)("%s has no hover when disabled", (variant) => {
      render(<Input aria-label="Name" variant={variant} disabled />);
      expect(hoverClassesOf(screen.getByRole("textbox"))).toEqual([]);
    });

    it("can be read-only: it keeps its value, can be focused, and shows a dashed edge", async () => {
      const user = userEvent.setup();
      render(<Input aria-label="Member since" readOnly defaultValue="2024" />);
      const input = screen.getByRole("textbox");
      expect(input).toHaveAttribute("readonly");
      expect(classesOf(input)).toEqual(expect.arrayContaining(["border-dashed", "cursor-default"]));
      expect(hoverClassesOf(input)).toEqual([]);
      await user.tab();
      expect(input).toHaveFocus();
      await user.type(input, "9");
      expect(input).toHaveValue("2024");
    });
  });

  describe("label, helper and error text", () => {
    it("links the label to the field, so clicking it focuses the field", async () => {
      const user = userEvent.setup();
      render(<Input label="Username" />);
      const input = screen.getByLabelText("Username");
      expect(input.tagName).toBe("INPUT");
      await user.click(screen.getByText("Username"));
      expect(input).toHaveFocus();
    });

    it("uses the id you give it", () => {
      render(<Input id="email" label="Email" />);
      expect(screen.getByLabelText("Email")).toHaveAttribute("id", "email");
      expect(screen.getByText("Email")).toHaveAttribute("for", "email");
    });

    it("gives each field its own id when you don't", () => {
      render(
        <>
          <Input label="First name" />
          <Input label="Last name" />
        </>
      );
      const first = screen.getByLabelText("First name");
      const last = screen.getByLabelText("Last name");
      expect(first.id).toBeTruthy();
      expect(first.id).not.toBe(last.id);
      // Usable in a CSS selector: no colons from useId.
      expect(first.id).not.toMatch(/:/);
    });

    it("reads the helper text with the field", () => {
      render(<Input label="Password" helperText="At least 8 characters" />);
      expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("At least 8 characters");
    });

    it("reads the error text with the field and keeps any describedby you set", () => {
      render(<Input label="Email" errorText="Enter an email like name@example.com" aria-describedby="email-tip" />);
      const input = screen.getByLabelText("Email");
      const ids = describedIds(input);
      expect(ids[0]).toBe("email-tip");
      expect(ids).toContain(screen.getByTestId("input-error").id);
      expect(screen.getByTestId("input-error")).toHaveTextContent("Enter an email like name@example.com");
    });

    it("shows the error instead of the helper text while there is one", () => {
      const { rerender } = render(<Input label="Password" helperText="At least 8 characters" />);
      rerender(<Input label="Password" helperText="At least 8 characters" errorText="Too short" />);
      expect(screen.queryByText("At least 8 characters")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("Too short");
    });

    it("announces the error when it shows up", () => {
      render(<Input label="Email" />);
      // The live region is there before the error, so screen readers notice it.
      const region = screen.getByTestId("input-error");
      expect(region).toHaveAttribute("aria-live", "polite");
      expect(region).toBeEmptyDOMElement();
      expect(screen.getByLabelText("Email")).not.toHaveAttribute("aria-describedby");
    });

    it("shows the error as dark text with a red icon screen readers skip", () => {
      render(<Input label="Email" errorText="Enter an email" />);
      const error = screen.getByTestId("input-error");
      expect(error).toHaveClass("text-dark");
      expect(error).not.toHaveClass("text-red");
      const icon = screen.getByTestId("input-error-icon");
      expect(icon).toHaveAttribute("aria-hidden", "true");
      expect(icon).toHaveClass("text-red");
    });

    it("keeps the same field when an error shows up, so you don't lose your place while typing", async () => {
      const user = userEvent.setup();
      function Form() {
        const [value, setValue] = useState("");
        return (
          <Input
            label="Username"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            errorText={value.length > 0 && value.length < 3 ? "Use 3 characters or more" : undefined}
          />
        );
      }
      render(<Form />);
      const input = screen.getByLabelText("Username");
      await user.type(input, "ab");
      expect(screen.getByText("Use 3 characters or more")).toBeInTheDocument();
      expect(screen.getByLabelText("Username")).toBe(input);
      expect(input).toHaveFocus();
      await user.type(input, "c");
      expect(input).toHaveValue("abc");
      expect(input).not.toHaveAttribute("aria-invalid");
      expect(screen.queryByText("Use 3 characters or more")).not.toBeInTheDocument();
    });

    test.each([null, false, ""])("treats %p error text as no error", (errorText) => {
      render(<Input label="Email" errorText={errorText as never} />);
      expect(screen.getByLabelText("Email")).not.toHaveAttribute("aria-invalid");
      expect(screen.getByTestId("input-error")).toBeEmptyDOMElement();
    });

    it("marks a required field with a * that screen readers skip, and required on the input", () => {
      render(<Input label="Email" required />);
      const input = screen.getByRole("textbox", { name: "Email" });
      expect(input).toBeRequired();
      expect(screen.getByTestId("label-required")).toHaveAttribute("aria-hidden", "true");
    });

    it("wraps long error text instead of pushing out of a small container", () => {
      render(<Input label="Email" errorText="averyveryveryveryveryverylongwordwithoutspaces" />);
      expect(screen.getByText("averyveryveryveryveryverylongwordwithoutspaces")).toHaveClass("break-words", "min-w-0");
    });

    it("puts containerClassName on the box around the field", () => {
      render(<Input label="Email" containerClassName="max-w-sm" />);
      expect(screen.getByTestId("input-field")).toHaveClass("max-w-sm", "flex", "flex-col");
      expect(screen.getByLabelText("Email")).not.toHaveClass("max-w-sm");
    });
  });

  describe("focus", () => {
    test.each(variants)("%s shows a dark focus ring with a light gap", (variant) => {
      render(<Input aria-label="Name" variant={variant} />);
      expect(classesOf(screen.getByRole("textbox"))).toEqual(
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
      render(<Input aria-label="Name" />);
      expect(classesOf(screen.getByRole("textbox"))).toEqual(
        expect.arrayContaining(["transition-colors", "motion-reduce:transition-none"])
      );
    });
  });

  describe("props", () => {
    it("lets className win over the built-in classes", () => {
      render(<Input aria-label="Name" className="h-14 rounded-none border-dark bg-soft" />);
      const classes = classesOf(screen.getByRole("textbox"));
      expect(classes).toEqual(expect.arrayContaining(["h-14", "rounded-none", "border-dark", "bg-soft"]));
      expect(classes).not.toContain("h-10");
      expect(classes).not.toContain("rounded-xl");
      expect(classes).not.toContain("border-muted");
      expect(classes).not.toContain("bg-light");
    });

    it("forwards its ref to the input", () => {
      const ref = createRef<HTMLInputElement>();
      render(<Input aria-label="Name" ref={ref} />);
      expect(ref.current).toBe(screen.getByRole("textbox"));
      ref.current?.focus();
      expect(screen.getByRole("textbox")).toHaveFocus();
    });

    it("passes other props through to the input", async () => {
      const user = userEvent.setup();
      const onChange = jest.fn();
      const onBlur = jest.fn();
      render(
        <Input
          aria-label="Email"
          name="email"
          placeholder="you@example.com"
          autoComplete="email"
          maxLength={40}
          data-testid="field"
          onChange={onChange}
          onBlur={onBlur}
        />
      );
      const input = screen.getByTestId("field");
      expect(input).toHaveAttribute("name", "email");
      expect(input).toHaveAttribute("placeholder", "you@example.com");
      expect(input).toHaveAttribute("autocomplete", "email");
      expect(input).toHaveAttribute("maxlength", "40");
      await user.type(input, "hi");
      expect(onChange).toHaveBeenCalledTimes(2);
      await user.tab();
      expect(onBlur).toHaveBeenCalledTimes(1);
    });

    it("passes htmlSize through as the HTML size attribute", () => {
      render(<Input aria-label="Zip" htmlSize={5} />);
      expect(screen.getByRole("textbox")).toHaveAttribute("size", "5");
    });

    it("doesn't put the size variant on the input as an attribute", () => {
      render(<Input aria-label="Name" size="lg" />);
      expect(screen.getByRole("textbox")).not.toHaveAttribute("size");
    });

    it("works inside a form", async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn((e) => e.preventDefault());
      render(
        <form onSubmit={onSubmit}>
          <Input label="Username" name="username" />
          <button type="submit">Log in</button>
        </form>
      );
      await user.type(screen.getByLabelText("Username"), "magnus{Enter}");
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(new FormData(onSubmit.mock.calls[0][0].target).get("username")).toBe("magnus");
    });
  });

  describe("Label", () => {
    it("labels a field you lay out yourself", () => {
      render(
        <>
          <Label htmlFor="rating">Rating</Label>
          <Input id="rating" type="number" />
        </>
      );
      expect(screen.getByLabelText("Rating")).toHaveAttribute("type", "number");
    });

    it("is bold dark text, merges className and forwards its ref", () => {
      const ref = createRef<HTMLLabelElement>();
      render(
        <Label ref={ref} className="text-lg">
          Rating
        </Label>
      );
      const label = screen.getByText("Rating");
      expect(ref.current).toBe(label);
      expect(label).toHaveClass("font-bold", "text-dark", "text-lg");
      expect(label).not.toHaveClass("text-sm");
    });

    it("has no * unless the field is required", () => {
      render(<Label>Rating</Label>);
      expect(screen.queryByTestId("label-required")).not.toBeInTheDocument();
    });
  });

  describe("inputVariants", () => {
    it("gives the same classes as the Input, for a select or textarea", () => {
      render(<Input aria-label="Name" variant="filled" size="sm" />);
      const fromInput = classesOf(screen.getByRole("textbox")).sort();
      expect(inputVariants({ variant: "filled", size: "sm" }).split(" ").sort()).toEqual(fromInput);
    });

    it("leaves the hover off for invalid and read-only fields", () => {
      expect(inputVariants({ invalid: true })).not.toMatch(/hover:/);
      expect(inputVariants({ readOnly: true })).not.toMatch(/hover:/);
      expect(inputVariants()).toMatch(/hover:border-gray/);
    });

    it("styles a select so it matches", () => {
      render(
        <select aria-label="Level" className={inputVariants({ size: "lg" })}>
          <option>Beginner</option>
        </select>
      );
      expect(screen.getByRole("combobox")).toHaveClass("h-12", "border-muted");
    });
  });

  it("exports everything from the barrel", () => {
    expect(barrel.Input).toBe(Input);
    expect(barrel.Label).toBe(Label);
    expect(barrel.inputVariants).toBe(inputVariants);
  });

  it("has display names for React DevTools", () => {
    expect(Input.displayName).toBe("Input");
    expect(Label.displayName).toBe("Label");
  });

  it("uses brand tokens only: no inline styles, hex values or bracket classes", () => {
    const check = (el: Element) => {
      expect(el).not.toHaveAttribute("style");
      expect(el.getAttribute("class") ?? "").not.toMatch(/\[|#/);
      for (const cls of classesOf(el)) {
        const base = cls.split(":").pop() ?? "";
        if (!/^(bg|text|border(-[xytblr])?|ring|ring-offset|caret|placeholder)-/.test(base) || notAColor.test(base)) continue;
        const color = base.replace(/^(ring-offset|bg|text|border(-[xytblr])?|ring|caret)-/, "").split("/")[0];
        expect(brandColors).toContain(color);
      }
    };
    for (const variant of variants) {
      for (const size of sizes) {
        for (const state of [{}, { invalid: true }, { disabled: true }, { readOnly: true }]) {
          const { unmount } = render(
            <Input
              variant={variant}
              size={size}
              label="Email"
              required
              helperText={"invalid" in state ? undefined : "Hint"}
              errorText={"invalid" in state ? "Wrong" : undefined}
              {...state}
            />
          );
          check(screen.getByRole("textbox", { name: "Email" }));
          check(screen.getByText(/^Email/));
          check(screen.getByTestId("input-error"));
          screen.queryAllByText("Hint").forEach(check);
          screen.queryAllByTestId("input-error-icon").forEach(check);
          unmount();
        }
      }
    }
  });
});
