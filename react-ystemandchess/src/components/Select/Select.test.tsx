import { createRef, useState } from "react";
import type { FormEvent } from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Select, selectVariants } from "./Select";
import type { SelectOption } from "./Select";
import { inputVariants } from "../Input";
import * as barrel from ".";

const variants = ["default", "filled"] as const;
const sizes = ["sm", "md", "lg"] as const;

const levels: SelectOption[] = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
];

const classesOf = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
const hoverClassesOf = (el: Element) => classesOf(el).filter((c) => c.startsWith("hover:"));
const describedIds = (el: Element) => (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
const optionLabels = (el: HTMLSelectElement) => Array.from(el.options).map((o) => o.textContent);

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
  /^(text-(xs|sm|base|lg|xl|\dxl|left|center|right|ellipsis|clip)|border(-[xytblr])?(-\d)?|border-(dashed|dotted|solid|none)|ring(-\d)?|ring-offset-\d|bg-none)$/;

describe("Select", () => {
  describe("rendering", () => {
    it("renders a native select", () => {
      render(<Select aria-label="Level" options={levels} />);
      const select = screen.getByRole("combobox", { name: "Level" });
      expect(select.tagName).toBe("SELECT");
    });

    it("shows the options you pass as a prop", () => {
      render(<Select aria-label="Level" options={levels} />);
      expect(optionLabels(screen.getByRole("combobox") as HTMLSelectElement)).toEqual([
        "Beginner",
        "Intermediate",
        "Advanced",
      ]);
      expect(screen.getByRole("option", { name: "Intermediate" })).toHaveValue("intermediate");
    });

    it("takes options and groups as children", () => {
      render(
        <Select aria-label="Opening">
          <optgroup label="White">
            <option value="italian">Italian Game</option>
          </optgroup>
          <optgroup label="Black">
            <option value="sicilian">Sicilian Defense</option>
          </optgroup>
        </Select>
      );
      expect(screen.getAllByRole("group")).toHaveLength(2);
      expect(screen.getByRole("option", { name: "Sicilian Defense" })).toHaveValue("sicilian");
    });

    it("shows the options prop first, then children", () => {
      render(
        <Select aria-label="Level" options={levels}>
          <option value="coach">Coach</option>
        </Select>
      );
      expect(optionLabels(screen.getByRole("combobox") as HTMLSelectElement)).toEqual([
        "Beginner",
        "Intermediate",
        "Advanced",
        "Coach",
      ]);
    });

    it("takes number values", () => {
      render(
        <Select
          aria-label="Minutes"
          options={[
            { value: 5, label: "5 min" },
            { value: 10, label: "10 min" },
          ]}
          defaultValue={10}
        />
      );
      expect(screen.getByRole("combobox")).toHaveValue("10");
    });

    it("can disable a single option", () => {
      render(<Select aria-label="Level" options={[...levels, { value: "master", label: "Master", disabled: true }]} />);
      expect(screen.getByRole("option", { name: "Master" })).toBeDisabled();
      expect(screen.getByRole("option", { name: "Advanced" })).toBeEnabled();
    });

    it("falls back to the default variant and md size", () => {
      render(<Select aria-label="Level" options={levels} />);
      expect(classesOf(screen.getByRole("combobox"))).toEqual(
        expect.arrayContaining(["border-muted", "bg-light", "h-10", "text-base", "rounded-xl"])
      );
    });

    it("fills the width of its container and can shrink in a flex row", () => {
      render(<Select aria-label="Level" options={levels} />);
      expect(classesOf(screen.getByRole("combobox"))).toEqual(expect.arrayContaining(["w-full", "min-w-0"]));
    });

    it("hides the browser's arrow and shows its own chevron that screen readers skip", () => {
      render(<Select aria-label="Level" options={levels} />);
      expect(screen.getByRole("combobox")).toHaveClass("appearance-none");
      const chevron = screen.getByTestId("select-chevron");
      expect(chevron).toHaveAttribute("aria-hidden", "true");
      expect(chevron).toHaveClass("pointer-events-none", "text-gray");
    });

    it("shows a pointer, and cuts off a long choice instead of running under the chevron", () => {
      render(<Select aria-label="Level" options={levels} />);
      expect(classesOf(screen.getByRole("combobox"))).toEqual(
        expect.arrayContaining(["cursor-pointer", "truncate", "pr-10"])
      );
    });
  });

  describe("variants", () => {
    it("default has a visible edge on a light background", () => {
      render(<Select aria-label="Level" options={levels} variant="default" />);
      expect(classesOf(screen.getByRole("combobox"))).toEqual(
        expect.arrayContaining(["border-2", "border-muted", "bg-light"])
      );
    });

    it("filled has a soft fill with a line underneath and a straight bottom", () => {
      render(<Select aria-label="Level" options={levels} variant="filled" />);
      expect(classesOf(screen.getByRole("combobox"))).toEqual(
        expect.arrayContaining(["bg-soft", "border-primary/20", "border-b-gray", "rounded-b-none", "rounded-xl"])
      );
    });

    it("filled turns off the chess pattern image that bg-soft brings", () => {
      render(<Select aria-label="Level" options={levels} variant="filled" />);
      expect(classesOf(screen.getByRole("combobox"))).toContain("bg-none");
    });

    test.each(variants)("%s keeps dark text, and dark choices in the open list", (variant) => {
      render(<Select aria-label="Level" options={levels} variant={variant} />);
      expect(classesOf(screen.getByRole("combobox"))).toEqual(expect.arrayContaining(["text-dark", "*:text-dark"]));
    });

    test.each(variants)("%s darkens its edge on hover", (variant) => {
      render(<Select aria-label="Level" options={levels} variant={variant} />);
      expect(hoverClassesOf(screen.getByRole("combobox"))).toEqual([
        variant === "default" ? "hover:border-gray" : "hover:border-b-dark",
      ]);
    });

    test.each(variants)("%s matches Input's look for the same variant and size", (variant) => {
      render(<Select aria-label="Level" options={levels} variant={variant} size="lg" />);
      const fromSelect = classesOf(screen.getByRole("combobox"));
      // Everything but the padding, which makes room for the chevron.
      const fromInput = inputVariants({ variant, size: "lg" })
        .split(" ")
        .filter((c) => !/^(px-|caret-|placeholder:)/.test(c));
      expect(fromSelect).toEqual(expect.arrayContaining(fromInput));
    });
  });

  describe("sizes", () => {
    // The same heights as Input's and Button's sm, md and lg, with room on
    // the right for the chevron.
    test.each([
      ["sm", "h-8", "rounded-lg", "pl-3", "pr-8"],
      ["md", "h-10", "rounded-xl", "pl-4", "pr-10"],
      ["lg", "h-12", "rounded-xl", "pl-4", "pr-11"],
    ] as const)("%s is %s high", (size, height, rounded, left, right) => {
      render(<Select aria-label="Level" options={levels} size={size} />);
      expect(classesOf(screen.getByRole("combobox"))).toEqual(expect.arrayContaining([height, rounded, left, right]));
    });

    it("keeps small fields at 16px text on phones so iOS doesn't zoom in", () => {
      render(<Select aria-label="Level" options={levels} size="sm" />);
      expect(classesOf(screen.getByRole("combobox"))).toEqual(expect.arrayContaining(["text-base", "sm:text-sm"]));
    });

    it("lg uses bigger text", () => {
      render(<Select aria-label="Level" options={levels} size="lg" />);
      expect(classesOf(screen.getByRole("combobox"))).toContain("text-lg");
    });

    test.each([
      ["sm", "right-2.5", "h-4"],
      ["md", "right-3.5", "h-4"],
      ["lg", "right-3.5", "h-5"],
    ] as const)("%s sizes and places the chevron to match", (size, right, height) => {
      render(<Select aria-label="Level" options={levels} size={size} />);
      expect(screen.getByTestId("select-chevron")).toHaveClass(right, height, "top-1/2", "-translate-y-1/2");
    });

    test.each([
      ["sm", "text-xs"],
      ["md", "text-sm"],
      ["lg", "text-sm"],
    ] as const)("%s sizes its helper and error text to match", (size, text) => {
      const { rerender } = render(<Select label="Level" options={levels} size={size} helperText="Pick one" />);
      expect(screen.getByText("Pick one")).toHaveClass(text);
      rerender(<Select label="Level" options={levels} size={size} errorText="Choose a level" />);
      expect(screen.getByTestId("select-error")).toHaveClass(text);
    });

    test.each([
      ["sm", "text-sm"],
      ["md", "text-sm"],
      ["lg", "text-base"],
    ] as const)("%s sizes its label to match", (size, text) => {
      render(<Select label="Level" options={levels} size={size} />);
      expect(screen.getByText("Level")).toHaveClass(text);
    });
  });

  describe("placeholder", () => {
    it("adds an empty first choice with the placeholder text", () => {
      render(<Select aria-label="Level" options={levels} placeholder="Choose a level" />);
      const select = screen.getByRole("combobox") as HTMLSelectElement;
      expect(select.options[0]).toHaveTextContent("Choose a level");
      expect(select.options[0]).toHaveValue("");
    });

    it("is picked until you pick something, and shows in gray", () => {
      render(<Select aria-label="Level" options={levels} placeholder="Choose a level" />);
      const select = screen.getByRole("combobox");
      expect(select).toHaveValue("");
      expect(select).toHaveDisplayValue("Choose a level");
      expect(select).toHaveClass("text-gray");
      expect(select).not.toHaveClass("text-dark");
    });

    it("turns the text dark once you pick something", async () => {
      const user = userEvent.setup();
      render(<Select aria-label="Level" options={levels} placeholder="Choose a level" />);
      const select = screen.getByRole("combobox");
      await user.selectOptions(select, "advanced");
      expect(select).toHaveValue("advanced");
      expect(select).toHaveClass("text-dark");
      expect(select).not.toHaveClass("text-gray");
    });

    it("can be picked again on an optional field, to clear the choice", async () => {
      const user = userEvent.setup();
      render(<Select aria-label="Level" options={levels} placeholder="No preference" defaultValue="beginner" />);
      const select = screen.getByRole("combobox");
      expect(screen.getByRole("option", { name: "No preference" })).toBeEnabled();
      await user.selectOptions(select, "");
      expect(select).toHaveValue("");
      expect(select).toHaveClass("text-gray");
    });

    it("can't be picked on a required field, and the form won't send without a real choice", async () => {
      const user = userEvent.setup();
      render(
        <form data-testid="form">
          <Select aria-label="Level" name="level" options={levels} placeholder="Choose a level" required />
        </form>
      );
      const select = screen.getByRole("combobox") as HTMLSelectElement;
      // A disabled placeholder is still the starting choice.
      expect(select).toHaveValue("");
      expect(screen.getByRole("option", { name: "Choose a level" })).toBeDisabled();
      expect(select.checkValidity()).toBe(false);
      await user.selectOptions(select, "intermediate");
      expect(select.checkValidity()).toBe(true);
    });

    it("starts on the default value instead of the placeholder when there is one", () => {
      render(<Select aria-label="Level" options={levels} placeholder="Choose a level" defaultValue="intermediate" />);
      const select = screen.getByRole("combobox");
      expect(select).toHaveValue("intermediate");
      expect(select).toHaveClass("text-dark");
    });

    it("follows a controlled value: gray while it's empty, dark once it's set", () => {
      const { rerender } = render(
        <Select aria-label="Level" options={levels} placeholder="Choose a level" value="" onChange={() => {}} />
      );
      expect(screen.getByRole("combobox")).toHaveClass("text-gray");
      rerender(
        <Select aria-label="Level" options={levels} placeholder="Choose a level" value="beginner" onChange={() => {}} />
      );
      expect(screen.getByRole("combobox")).toHaveValue("beginner");
      expect(screen.getByRole("combobox")).toHaveClass("text-dark");
    });

    it("goes back to the placeholder and gray when the form is reset", async () => {
      jest.useFakeTimers();
      try {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
        render(
          <form data-testid="form">
            <Select aria-label="Level" options={levels} placeholder="Choose a level" />
          </form>
        );
        const select = screen.getByRole("combobox");
        await user.selectOptions(select, "advanced");
        expect(select).toHaveClass("text-dark");
        act(() => {
          (screen.getByTestId("form") as HTMLFormElement).reset();
        });
        act(() => {
          jest.runOnlyPendingTimers();
        });
        expect(select).toHaveValue("");
        expect(select).toHaveClass("text-gray");
      } finally {
        jest.useRealTimers();
      }
    });

    it("isn't added when there's no placeholder", () => {
      render(<Select aria-label="Level" options={levels} />);
      const select = screen.getByRole("combobox") as HTMLSelectElement;
      expect(select.options).toHaveLength(3);
      expect(select).toHaveValue("beginner");
      expect(select).toHaveClass("text-dark");
    });

    it("keeps the choices dark in the list while the placeholder shows", () => {
      render(<Select aria-label="Level" options={levels} placeholder="Choose a level" />);
      expect(screen.getByRole("combobox")).toHaveClass("*:text-dark");
    });
  });

  describe("controlled and uncontrolled", () => {
    it("works uncontrolled with a default value", async () => {
      const user = userEvent.setup();
      render(<Select aria-label="Level" options={levels} defaultValue="intermediate" />);
      const select = screen.getByRole("combobox");
      expect(select).toHaveValue("intermediate");
      await user.selectOptions(select, "advanced");
      expect(select).toHaveValue("advanced");
    });

    it("calls onChange with the event when you pick something", async () => {
      const user = userEvent.setup();
      const onChange = jest.fn();
      render(<Select aria-label="Level" options={levels} placeholder="Choose a level" onChange={onChange} />);
      await user.selectOptions(screen.getByRole("combobox"), "beginner");
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange.mock.calls[0][0].target.value).toBe("beginner");
    });

    it("works controlled with useState", async () => {
      const user = userEvent.setup();
      function Picker() {
        const [level, setLevel] = useState("");
        return (
          <>
            <Select
              aria-label="Level"
              options={levels}
              placeholder="Choose a level"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
            />
            <p>Picked: {level || "nothing"}</p>
          </>
        );
      }
      render(<Picker />);
      expect(screen.getByText("Picked: nothing")).toBeInTheDocument();
      await user.selectOptions(screen.getByRole("combobox"), "advanced");
      expect(screen.getByText("Picked: advanced")).toBeInTheDocument();
      expect(screen.getByRole("combobox")).toHaveValue("advanced");
      expect(screen.getByRole("combobox")).toHaveClass("text-dark");
    });

    it("stays on the controlled value when the parent doesn't change it", async () => {
      const user = userEvent.setup();
      const onChange = jest.fn();
      render(<Select aria-label="Level" options={levels} value="beginner" onChange={onChange} />);
      await user.selectOptions(screen.getByRole("combobox"), "advanced");
      expect(onChange).toHaveBeenCalled();
      expect(screen.getByRole("combobox")).toHaveValue("beginner");
    });

    it("updates when the parent changes the value", () => {
      const { rerender } = render(<Select aria-label="Level" options={levels} value="beginner" onChange={() => {}} />);
      rerender(<Select aria-label="Level" options={levels} value="advanced" onChange={() => {}} />);
      expect(screen.getByRole("combobox")).toHaveValue("advanced");
    });

    it("stays right when the choices change under an uncontrolled select", () => {
      const { rerender } = render(
        <Select aria-label="Level" options={levels} placeholder="Choose a level" defaultValue="advanced" />
      );
      expect(screen.getByRole("combobox")).toHaveClass("text-dark");
      // The picked choice goes away, so the browser falls back to the placeholder.
      rerender(
        <Select aria-label="Level" options={levels.slice(0, 1)} placeholder="Choose a level" defaultValue="advanced" />
      );
      expect(screen.getByRole("combobox")).toHaveValue("");
      expect(screen.getByRole("combobox")).toHaveClass("text-gray");
    });
  });

  describe("invalid", () => {
    it("isn't invalid by default", () => {
      render(<Select aria-label="Level" options={levels} />);
      const select = screen.getByRole("combobox");
      expect(select).not.toHaveAttribute("aria-invalid");
      expect(select).not.toHaveClass("border-red");
    });

    test.each([
      ["default", ["border-red"]],
      ["filled", ["border-red/30", "border-b-red", "bg-redLight"]],
    ] as const)("%s turns red and sets aria-invalid", (variant, classes) => {
      render(<Select aria-label="Level" options={levels} variant={variant} invalid />);
      const select = screen.getByRole("combobox");
      expect(select).toHaveAttribute("aria-invalid", "true");
      expect(classesOf(select)).toEqual(expect.arrayContaining([...classes]));
    });

    test.each(variants)("%s drops the hover while it's invalid", (variant) => {
      render(<Select aria-label="Level" options={levels} variant={variant} invalid />);
      expect(hoverClassesOf(screen.getByRole("combobox"))).toEqual([]);
    });

    it("is invalid when there's error text, even without the invalid prop", () => {
      render(<Select label="Level" options={levels} errorText="Choose a level" />);
      expect(screen.getByRole("combobox", { name: "Level" })).toHaveAttribute("aria-invalid", "true");
    });

    it("can be invalid without a message, like when the form shows one error at the top", () => {
      render(<Select aria-label="Level" options={levels} invalid />);
      expect(screen.getByRole("combobox")).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByTestId("select-error")).toBeEmptyDOMElement();
    });

    it("passes aria-invalid through when it isn't invalid itself", () => {
      render(<Select aria-label="Level" options={levels} aria-invalid="grammar" />);
      expect(screen.getByRole("combobox")).toHaveAttribute("aria-invalid", "grammar");
    });
  });

  describe("disabled", () => {
    it("can be disabled, with the chevron fading too", () => {
      render(<Select aria-label="Level" options={levels} disabled />);
      const select = screen.getByRole("combobox");
      expect(select).toBeDisabled();
      expect(classesOf(select)).toEqual(expect.arrayContaining(["disabled:cursor-not-allowed", "disabled:opacity-50"]));
      expect(select).toHaveClass("peer");
      expect(screen.getByTestId("select-chevron")).toHaveClass("peer-disabled:opacity-50");
    });

    it("can't be changed when disabled", async () => {
      const user = userEvent.setup();
      const onChange = jest.fn();
      render(<Select aria-label="Level" options={levels} disabled onChange={onChange} />);
      await user.selectOptions(screen.getByRole("combobox"), "advanced").catch(() => {});
      expect(screen.getByRole("combobox")).toHaveValue("beginner");
      expect(onChange).not.toHaveBeenCalled();
    });

    it("is skipped by Tab when disabled", async () => {
      const user = userEvent.setup();
      render(
        <>
          <button type="button">Before</button>
          <Select aria-label="Level" options={levels} disabled />
          <button type="button">After</button>
        </>
      );
      await user.click(screen.getByRole("button", { name: "Before" }));
      await user.tab();
      expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    });

    it("has no hover while disabled", () => {
      render(<Select aria-label="Level" options={levels} disabled />);
      expect(hoverClassesOf(screen.getByRole("combobox"))).toEqual([]);
    });
  });

  describe("label, helper and error text", () => {
    it("links the label to the field, so clicking it focuses the field", async () => {
      const user = userEvent.setup();
      render(<Select label="Level" options={levels} />);
      const select = screen.getByRole("combobox", { name: "Level" });
      await user.click(screen.getByText("Level"));
      expect(select).toHaveFocus();
    });

    it("uses the id you give it", () => {
      render(<Select id="level" label="Level" options={levels} helperText="Pick one" />);
      const select = screen.getByRole("combobox", { name: "Level" });
      expect(select).toHaveAttribute("id", "level");
      expect(describedIds(select)).toEqual(["level-helper"]);
    });

    it("gives each field its own id when you don't", () => {
      render(
        <>
          <Select label="Level" options={levels} />
          <Select label="Coach" options={levels} />
        </>
      );
      const first = screen.getByRole("combobox", { name: "Level" });
      const second = screen.getByRole("combobox", { name: "Coach" });
      expect(first.id).toBeTruthy();
      expect(second.id).toBeTruthy();
      expect(first.id).not.toBe(second.id);
      expect(first.id).not.toMatch(/:/);
    });

    it("reads the helper text with the field", () => {
      render(<Select label="Level" options={levels} helperText="You can change it later" />);
      expect(screen.getByRole("combobox", { name: "Level" })).toHaveAccessibleDescription("You can change it later");
    });

    it("reads the error text with the field and keeps any describedby you set", () => {
      render(
        <>
          <p id="note">Ask your coach</p>
          <Select label="Level" options={levels} errorText="Choose a level" aria-describedby="note" />
        </>
      );
      const select = screen.getByRole("combobox", { name: "Level" });
      expect(describedIds(select)[0]).toBe("note");
      expect(select).toHaveAccessibleDescription("Ask your coach Choose a level");
    });

    it("shows the error instead of the helper text while there is one", () => {
      render(<Select label="Level" options={levels} helperText="Pick one" errorText="Choose a level" />);
      expect(screen.queryByText("Pick one")).not.toBeInTheDocument();
      expect(screen.getByRole("combobox")).toHaveAccessibleDescription("Choose a level");
    });

    it("announces the error when it shows up", () => {
      const { rerender } = render(<Select label="Level" options={levels} />);
      const error = screen.getByTestId("select-error");
      expect(error).toHaveAttribute("aria-live", "polite");
      expect(error).toBeEmptyDOMElement();
      rerender(<Select label="Level" options={levels} errorText="Choose a level" />);
      expect(screen.getByTestId("select-error")).toBe(error);
      expect(error).toHaveTextContent("Choose a level");
    });

    it("shows the error as dark text with a red icon screen readers skip", () => {
      render(<Select label="Level" options={levels} errorText="Choose a level" />);
      expect(screen.getByTestId("select-error")).toHaveClass("text-dark");
      const icon = screen.getByTestId("select-error-icon");
      expect(icon).toHaveAttribute("aria-hidden", "true");
      expect(icon).toHaveClass("text-red");
    });

    it("keeps the same field when an error shows up, so you don't lose your place", async () => {
      const user = userEvent.setup();
      function Form() {
        const [level, setLevel] = useState("");
        return (
          <Select
            label="Level"
            options={levels}
            placeholder="Choose a level"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            errorText={level === "advanced" ? "Advanced needs a coach's OK" : undefined}
          />
        );
      }
      render(<Form />);
      const select = screen.getByRole("combobox", { name: "Level" });
      select.focus();
      await user.selectOptions(select, "advanced");
      expect(screen.getByRole("combobox", { name: "Level" })).toBe(select);
      expect(select).toHaveFocus();
      expect(select).toHaveAccessibleDescription("Advanced needs a coach's OK");
      await user.selectOptions(select, "beginner");
      expect(select).toHaveFocus();
      expect(select).not.toHaveAttribute("aria-invalid");
    });

    it("marks a required field with a * that screen readers skip, and required on the select", () => {
      render(<Select label="Level" options={levels} required />);
      expect(screen.getByTestId("label-required")).toHaveAttribute("aria-hidden", "true");
      expect(screen.getByRole("combobox", { name: "Level" })).toBeRequired();
    });

    it("wraps long error text instead of pushing out of a small container", () => {
      render(<Select label="Level" options={levels} errorText="Averyveryverylongwordwithnospaces" />);
      expect(screen.getByText("Averyveryverylongwordwithnospaces")).toHaveClass("min-w-0", "break-words");
    });

    it("puts containerClassName on the box around the field", () => {
      render(<Select label="Level" options={levels} containerClassName="max-w-xs" className="h-14" />);
      expect(screen.getByTestId("select-field")).toHaveClass("max-w-xs");
      expect(screen.getByTestId("select-field")).not.toHaveClass("h-14");
      expect(screen.getByRole("combobox")).toHaveClass("h-14");
    });
  });

  describe("focus", () => {
    test.each(variants)("%s shows a dark focus ring with a light gap", (variant) => {
      render(<Select aria-label="Level" options={levels} variant={variant} />);
      expect(classesOf(screen.getByRole("combobox"))).toEqual(
        expect.arrayContaining([
          "focus-visible:outline-none",
          "focus-visible:ring-2",
          "focus-visible:ring-dark",
          "focus-visible:ring-offset-2",
          "focus-visible:ring-offset-light",
        ])
      );
    });

    it("can be reached with Tab", async () => {
      const user = userEvent.setup();
      render(<Select aria-label="Level" options={levels} />);
      await user.tab();
      expect(screen.getByRole("combobox")).toHaveFocus();
    });

    it("turns off its color transition for reduced motion", () => {
      render(<Select aria-label="Level" options={levels} />);
      expect(classesOf(screen.getByRole("combobox"))).toEqual(
        expect.arrayContaining(["transition-colors", "motion-reduce:transition-none"])
      );
    });
  });

  describe("props", () => {
    it("lets className win over the built-in classes", () => {
      render(<Select aria-label="Level" options={levels} className="h-14 rounded-none border-dark bg-soft px-2" />);
      const classes = classesOf(screen.getByRole("combobox"));
      expect(classes).toEqual(expect.arrayContaining(["h-14", "rounded-none", "border-dark", "bg-soft", "px-2"]));
      for (const gone of ["h-10", "rounded-xl", "border-muted", "bg-light", "pl-4", "pr-10"]) {
        expect(classes).not.toContain(gone);
      }
    });

    it("lets className win over the placeholder's gray text", () => {
      render(<Select aria-label="Level" options={levels} placeholder="Choose a level" className="text-primary" />);
      const classes = classesOf(screen.getByRole("combobox"));
      expect(classes).toContain("text-primary");
      expect(classes).not.toContain("text-gray");
    });

    it("forwards its ref to the select", () => {
      const ref = createRef<HTMLSelectElement>();
      render(<Select aria-label="Level" options={levels} ref={ref} />);
      expect(ref.current).toBe(screen.getByRole("combobox"));
      ref.current?.focus();
      expect(screen.getByRole("combobox")).toHaveFocus();
    });

    it("calls a callback ref too", () => {
      const ref = jest.fn();
      const { unmount } = render(<Select aria-label="Level" options={levels} ref={ref} />);
      expect(ref).toHaveBeenCalledWith(screen.getByRole("combobox"));
      unmount();
      expect(ref).toHaveBeenLastCalledWith(null);
    });

    it("passes other props through to the select", async () => {
      const user = userEvent.setup();
      const onBlur = jest.fn();
      render(
        <Select
          aria-label="Level"
          options={levels}
          name="level"
          autoComplete="off"
          data-testid="level"
          title="Your level"
          onBlur={onBlur}
        />
      );
      const select = screen.getByTestId("level");
      expect(select).toHaveAttribute("name", "level");
      expect(select).toHaveAttribute("autocomplete", "off");
      expect(select).toHaveAttribute("title", "Your level");
      await user.click(select);
      await user.tab();
      expect(onBlur).toHaveBeenCalled();
    });

    it("doesn't put the size variant or the placeholder on the select as attributes", () => {
      render(<Select aria-label="Level" options={levels} size="lg" placeholder="Choose a level" />);
      const select = screen.getByRole("combobox");
      expect(select).not.toHaveAttribute("size");
      expect(select).not.toHaveAttribute("placeholder");
      expect(select).not.toHaveAttribute("multiple");
    });

    it("works inside a form", async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn((e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        return new FormData(e.currentTarget).get("level");
      });
      render(
        <form onSubmit={onSubmit}>
          <Select label="Level" name="level" options={levels} placeholder="Choose a level" />
          <button type="submit">Save</button>
        </form>
      );
      await user.selectOptions(screen.getByRole("combobox", { name: "Level" }), "intermediate");
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(onSubmit).toHaveReturnedWith("intermediate");
    });
  });

  describe("selectVariants", () => {
    it("gives the same classes as the Select", () => {
      render(<Select aria-label="Level" options={levels} variant="filled" size="sm" />);
      const fromSelect = classesOf(screen.getByRole("combobox")).sort();
      expect(selectVariants({ variant: "filled", size: "sm" }).split(" ").sort()).toEqual(fromSelect);
    });

    it("leaves the hover off for invalid fields", () => {
      expect(selectVariants({ invalid: true })).not.toMatch(/hover:/);
      expect(selectVariants()).toMatch(/hover:border-gray/);
    });
  });

  it("exports everything from the barrel", () => {
    expect(barrel.Select).toBe(Select);
    expect(barrel.selectVariants).toBe(selectVariants);
  });

  it("has a display name for React DevTools", () => {
    expect(Select.displayName).toBe("Select");
  });

  it("uses brand tokens only: no inline styles, hex values or bracket classes", () => {
    const check = (el: Element) => {
      expect(el).not.toHaveAttribute("style");
      expect(el.getAttribute("class") ?? "").not.toMatch(/\[|#/);
      for (const cls of classesOf(el)) {
        const base = cls.split(":").pop() ?? "";
        if (!/^(bg|text|border(-[xytblr])?|ring|ring-offset)-/.test(base) || notAColor.test(base)) continue;
        const color = base.replace(/^(ring-offset|bg|text|border(-[xytblr])?|ring)-/, "").split("/")[0];
        expect(brandColors).toContain(color);
      }
    };
    for (const variant of variants) {
      for (const size of sizes) {
        for (const state of [{}, { invalid: true }, { disabled: true }]) {
          const { unmount } = render(
            <Select
              variant={variant}
              size={size}
              label="Level"
              required
              options={levels}
              placeholder="Choose a level"
              helperText={"invalid" in state ? undefined : "Hint"}
              errorText={"invalid" in state ? "Wrong" : undefined}
              {...state}
            />
          );
          check(screen.getByRole("combobox", { name: "Level" }));
          check(screen.getByText(/^Level/));
          check(screen.getByTestId("select-error"));
          check(screen.getByTestId("select-chevron"));
          screen.getAllByRole("option").forEach(check);
          screen.queryAllByText("Hint").forEach(check);
          screen.queryAllByTestId("select-error-icon").forEach(check);
          unmount();
        }
      }
    }
  });
});
