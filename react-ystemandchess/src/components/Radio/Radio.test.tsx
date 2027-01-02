import { createRef, StrictMode, useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Radio, RadioGroup, radioVariants } from ".";
import type { RadioGroupProps, RadioProps } from ".";
import * as barrel from ".";

const variants = ["default", "filled"] as const;
const sizes = ["sm", "md", "lg"] as const;

const radio = (name?: string) => screen.getByRole<HTMLInputElement>("radio", name ? { name } : undefined);
const radios = () => screen.getAllByRole<HTMLInputElement>("radio");
const group = (name?: string) => screen.getByRole<HTMLFieldSetElement>("radiogroup", name ? { name } : undefined);
const picked = () => radios().filter((r) => r.checked).map((r) => r.value);
const classesOf = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
const hoverClassesOf = (el: Element) => classesOf(el).filter((c) => c.startsWith("hover:"));
const describedIds = (el: Element) => (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);

// Three options, used by most of the group tests.
const Pieces = ({ options, ...props }: RadioGroupProps & { options?: Partial<RadioProps> }) => (
  <RadioGroup legend="Favorite piece" {...props}>
    <Radio value="pawn" label="Pawn" {...options} />
    <Radio value="knight" label="Knight" {...options} />
    <Radio value="bishop" label="Bishop" {...options} />
  </RadioGroup>
);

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

describe("Radio", () => {
  describe("rendering", () => {
    it("renders a real radio, not picked by default", () => {
      render(<Radio aria-label="Pawn" />);
      const input = radio("Pawn");
      expect(input.tagName).toBe("INPUT");
      expect(input).toHaveAttribute("type", "radio");
      expect(input).not.toBeChecked();
    });

    it("falls back to the default variant and md size", () => {
      render(<Radio aria-label="Pawn" />);
      expect(classesOf(radio())).toEqual(
        expect.arrayContaining(["rounded-full", "border-2", "border-muted", "bg-light", "h-5", "w-5"])
      );
    });

    it("hides the browser's own circle, so every browser shows ours", () => {
      render(<Radio aria-label="Pawn" />);
      expect(classesOf(radio())).toContain("appearance-none");
    });

    it("doesn't get squeezed next to a long label", () => {
      render(<Radio label="A very long label that needs more than one line" />);
      expect(classesOf(radio())).toContain("shrink-0");
    });
  });

  describe("variants", () => {
    it("default has the same edge and fill as Input's default", () => {
      render(<Radio aria-label="Pawn" variant="default" />);
      expect(classesOf(radio())).toEqual(expect.arrayContaining(["border-2", "border-muted", "bg-light"]));
    });

    it("filled has Input's soft fill without the chess pattern image, and an edge all the way around", () => {
      render(<Radio aria-label="Pawn" variant="filled" />);
      const classes = classesOf(radio());
      expect(classes).toEqual(expect.arrayContaining(["border-2", "border-gray", "bg-soft", "bg-none"]));
      expect(classes).not.toContain("bg-light");
    });

    test.each(variants)("%s is green with a dark edge when it's picked", (variant) => {
      render(<Radio aria-label="Pawn" variant={variant} />);
      expect(classesOf(radio())).toEqual(expect.arrayContaining(["checked:bg-primary", "checked:border-dark"]));
    });

    test.each(variants)("%s darkens its edge on hover", (variant) => {
      render(<Radio aria-label="Pawn" variant={variant} />);
      expect(hoverClassesOf(radio())).toEqual(["hover:border-dark"]);
    });
  });

  describe("sizes", () => {
    test.each([
      ["sm", ["h-4", "w-4"]],
      ["md", ["h-5", "w-5"]],
      ["lg", ["h-6", "w-6"]],
    ] as const)("%s sets the size of the circle", (size, expected) => {
      render(<Radio aria-label="Pawn" size={size} />);
      expect(classesOf(radio())).toEqual(expect.arrayContaining([...expected]));
    });

    test.each([
      ["sm", "text-sm", "text-xs"],
      ["md", "text-sm", "text-sm"],
      ["lg", "text-base", "text-sm"],
    ] as const)("%s sizes its label, helper and error text to match", (size, labelText, messageText) => {
      const { rerender } = render(<Radio label="Pawn" size={size} helperText="Moves forward" />);
      expect(screen.getByText("Pawn")).toHaveClass(labelText);
      expect(screen.getByText("Moves forward")).toHaveClass(messageText);
      rerender(<Radio label="Pawn" size={size} errorText="Not this one" />);
      expect(screen.getByTestId("radio-error")).toHaveClass(messageText);
    });

    test.each([
      ["sm", true],
      ["md", false],
      ["lg", false],
    ] as const)("%s lines up with the first line of its label", (size, offset) => {
      render(<Radio label="Pawn" size={size} />);
      expect(classesOf(screen.getByTestId("radio-circle")).includes("mt-0.5")).toBe(offset);
    });
  });

  describe("the dot", () => {
    it("only shows when the radio is picked", () => {
      render(<Radio aria-label="Pawn" />);
      expect(classesOf(screen.getByTestId("radio-dot"))).toEqual(
        expect.arrayContaining(["invisible", "peer-checked:visible"])
      );
      expect(classesOf(radio())).toContain("peer");
    });

    it("is skipped by screen readers, and clicks go through it", () => {
      render(<Radio aria-label="Pawn" />);
      const dot = screen.getByTestId("radio-dot");
      expect(dot).toHaveAttribute("aria-hidden", "true");
      expect(dot).toHaveClass("pointer-events-none", "text-dark", "peer-disabled:opacity-50");
    });

    it("is drawn with the text color, so high contrast mode still shows it", () => {
      render(<Radio aria-label="Pawn" />);
      expect(screen.getByTestId("radio-dot")).toHaveAttribute("fill", "currentColor");
    });

    it("doesn't move for people who asked for less motion", () => {
      render(<Radio aria-label="Pawn" />);
      expect(classesOf(screen.getByTestId("radio-dot"))).toContain("motion-reduce:transition-none");
      expect(classesOf(radio())).toContain("motion-reduce:transition-none");
    });
  });

  describe("invalid", () => {
    test.each([
      ["default", "bg-light"],
      ["filled", "bg-redLight"],
    ] as const)("invalid %s gets a red edge that stays when it's picked or hovered", (variant, background) => {
      render(<Radio aria-label="Pawn" variant={variant} invalid />);
      const classes = classesOf(radio());
      expect(classes).toEqual(
        expect.arrayContaining(["border-red", background, "checked:border-red", "checked:bg-redLight"])
      );
      ["border-muted", "border-gray", "checked:bg-primary", "checked:border-dark"].forEach((c) =>
        expect(classes).not.toContain(c)
      );
      expect(hoverClassesOf(radio())).toEqual([]);
    });

    it("is red when there's error text, even without the invalid prop", () => {
      render(<Radio label="Pawn" errorText="Not this one" />);
      expect(classesOf(radio())).toContain("border-red");
    });

    it("doesn't put aria-invalid on the radio, because ARIA only allows it on the group", () => {
      render(<Radio label="Pawn" errorText="Not this one" />);
      expect(radio()).not.toHaveAttribute("aria-invalid");
    });
  });

  describe("disabled", () => {
    it("can't be picked with the circle or the label, and looks faded", async () => {
      const user = userEvent.setup();
      const onChange = jest.fn();
      render(<Radio label="Pawn" disabled onChange={onChange} />);
      expect(radio()).toBeDisabled();
      expect(classesOf(radio())).toEqual(expect.arrayContaining(["disabled:cursor-not-allowed", "disabled:opacity-50"]));
      expect(hoverClassesOf(radio())).toEqual([]);
      expect(screen.getByText("Pawn")).toHaveClass("opacity-50", "cursor-not-allowed");
      await user.click(radio());
      await user.click(screen.getByText("Pawn"));
      expect(radio()).not.toBeChecked();
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe("on its own, without a group", () => {
    it("works uncontrolled with name and defaultChecked", async () => {
      const user = userEvent.setup();
      render(
        <>
          <Radio name="piece" value="pawn" label="Pawn" defaultChecked />
          <Radio name="piece" value="knight" label="Knight" />
        </>
      );
      expect(picked()).toEqual(["pawn"]);
      await user.click(radio("Knight"));
      expect(picked()).toEqual(["knight"]);
    });

    it("works controlled with checked and onChange", async () => {
      const user = userEvent.setup();
      function Form() {
        const [piece, setPiece] = useState("pawn");
        return (
          <>
            {["pawn", "knight"].map((p) => (
              <Radio
                key={p}
                name="piece"
                value={p}
                label={p}
                checked={piece === p}
                onChange={(e) => setPiece(e.target.value)}
              />
            ))}
          </>
        );
      }
      render(<Form />);
      await user.click(radio("knight"));
      expect(picked()).toEqual(["knight"]);
    });

    it("stays how checked says if the parent doesn't change it", async () => {
      const user = userEvent.setup();
      render(<Radio label="Pawn" checked={false} onChange={() => {}} />);
      await user.click(radio());
      expect(radio()).not.toBeChecked();
    });

    it("marks a required radio with a * that screen readers skip", () => {
      render(<Radio label="Pawn" required />);
      expect(radio("Pawn")).toBeRequired();
      expect(screen.getByTestId("label-required")).toHaveAttribute("aria-hidden", "true");
    });
  });

  describe("label, helper and error text", () => {
    it("links the label, so clicking the text picks it once", async () => {
      const user = userEvent.setup();
      const onChange = jest.fn();
      render(<Radio label="Pawn" onChange={onChange} />);
      expect(screen.getByLabelText("Pawn")).toBe(radio());
      await user.click(screen.getByText("Pawn"));
      expect(radio()).toBeChecked();
      expect(onChange).toHaveBeenCalledTimes(1);
    });

    it("can have a link in the label, and still wraps and reads like one sentence", () => {
      render(
        <Radio
          label={
            <>
              Read the <a href="#rules">rules</a> first
            </>
          }
        />
      );
      expect(radio("Read the rules first")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "rules" })).toHaveAttribute("href", "#rules");
      const label = screen.getByText(/^Read the/);
      expect(label.tagName).toBe("LABEL");
      expect(label).toHaveClass("block", "break-words", "max-w-full", "font-normal");
      expect(label).not.toHaveClass("inline-flex");
      expect(label).not.toHaveClass("font-bold");
    });

    it("uses the id you give it, and makes its own when you don't", () => {
      render(
        <>
          <Radio id="pawn" label="Pawn" />
          <Radio label="Knight" />
          <Radio label="Bishop" />
        </>
      );
      expect(radio("Pawn")).toHaveAttribute("id", "pawn");
      expect(screen.getByText("Pawn")).toHaveAttribute("for", "pawn");
      expect(radio("Knight").id).toBeTruthy();
      expect(radio("Knight").id).not.toBe(radio("Bishop").id);
      // Usable in a CSS selector: no colons from useId.
      expect(radio("Knight").id).not.toMatch(/:/);
    });

    it("reads the helper text with the radio", () => {
      render(<Radio label="Pawn" helperText="Moves forward" />);
      expect(radio()).toHaveAccessibleDescription("Moves forward");
    });

    it("shows and reads the error instead of the helper text, and keeps any describedby you set", () => {
      render(<Radio label="Pawn" helperText="Moves forward" errorText="Not this one" aria-describedby="tip" />);
      expect(screen.queryByText("Moves forward")).not.toBeInTheDocument();
      expect(describedIds(radio())).toEqual(["tip", screen.getByTestId("radio-error").id]);
      expect(screen.getByTestId("radio-error")).toHaveTextContent("Not this one");
      expect(screen.getByTestId("radio-error")).toHaveClass("text-dark");
      expect(screen.getByTestId("radio-error-icon")).toHaveAttribute("aria-hidden", "true");
    });

    it("has the live region ready before there's an error, so screen readers notice it", () => {
      render(<Radio label="Pawn" />);
      expect(screen.getByTestId("radio-error")).toHaveAttribute("aria-live", "polite");
      expect(screen.getByTestId("radio-error")).toBeEmptyDOMElement();
      expect(radio()).not.toHaveAttribute("aria-describedby");
    });

    test.each([null, false, ""])("treats %p error text as no error", (errorText) => {
      render(<Radio label="Pawn" errorText={errorText} />);
      expect(classesOf(radio())).not.toContain("border-red");
      expect(screen.getByTestId("radio-error")).toBeEmptyDOMElement();
    });
  });

  describe("props", () => {
    it("lets className win over the built-in classes, and containerClassName goes on the box around it", () => {
      render(<Radio label="Pawn" className="h-8 w-8 border-gray checked:bg-accent" containerClassName="max-w-sm" />);
      const classes = classesOf(radio());
      expect(classes).toEqual(expect.arrayContaining(["h-8", "w-8", "border-gray", "checked:bg-accent"]));
      ["h-5", "w-5", "border-muted", "checked:bg-primary"].forEach((c) => expect(classes).not.toContain(c));
      expect(screen.getByTestId("radio-field")).toHaveClass("max-w-sm", "flex");
      expect(radio()).not.toHaveClass("max-w-sm");
    });

    it("forwards an object ref to the input", () => {
      const ref = createRef<HTMLInputElement>();
      render(<Radio aria-label="Pawn" ref={ref} />);
      expect(ref.current).toBe(radio());
      ref.current?.focus();
      expect(radio()).toHaveFocus();
    });

    it("forwards a function ref, and clears it when it goes away", () => {
      const ref = jest.fn();
      const { unmount } = render(<Radio aria-label="Pawn" ref={ref} />);
      expect(ref).toHaveBeenCalledWith(radio());
      unmount();
      expect(ref).toHaveBeenLastCalledWith(null);
    });

    it("passes other props through to the input, but not size", async () => {
      const user = userEvent.setup();
      const onBlur = jest.fn();
      render(<Radio label="Pawn" name="piece" value="pawn" size="lg" data-testid="field" title="A piece" onBlur={onBlur} />);
      const input = screen.getByTestId("field");
      expect(input).toBe(radio());
      expect(input).toHaveAttribute("name", "piece");
      expect(input).toHaveAttribute("value", "pawn");
      expect(input).toHaveAttribute("title", "A piece");
      expect(input).not.toHaveAttribute("size");
      await user.click(input);
      await user.tab();
      expect(onBlur).toHaveBeenCalledTimes(1);
    });

    test.each(variants)("%s shows a dark focus ring with a light gap", (variant) => {
      render(<Radio aria-label="Pawn" variant={variant} />);
      expect(classesOf(radio())).toEqual(
        expect.arrayContaining([
          "focus-visible:outline-none",
          "focus-visible:ring-2",
          "focus-visible:ring-dark",
          "focus-visible:ring-offset-2",
          "focus-visible:ring-offset-light",
        ])
      );
    });
  });

  describe("radioVariants", () => {
    it("gives the same classes as the Radio", () => {
      render(<Radio aria-label="Pawn" variant="filled" size="lg" />);
      expect(radioVariants({ variant: "filled", size: "lg" }).split(" ").sort()).toEqual(classesOf(radio()).sort());
    });

    it("leaves the hover off when it's invalid", () => {
      expect(radioVariants({ invalid: true })).not.toMatch(/hover:/);
      expect(radioVariants()).toMatch(/hover:border-dark/);
    });
  });
});

describe("RadioGroup", () => {
  describe("rendering", () => {
    it("is a fieldset named by its legend, with the radios inside", () => {
      render(<Pieces />);
      const fieldset = group("Favorite piece");
      expect(fieldset.tagName).toBe("FIELDSET");
      expect(within(fieldset).getByText("Favorite piece").tagName).toBe("LEGEND");
      expect(within(fieldset).getAllByRole("radio")).toHaveLength(3);
    });

    it("can be named with aria-label when there's no legend", () => {
      render(<Pieces legend={undefined} aria-label="Piece" />);
      expect(group("Piece")).toBeInTheDocument();
      expect(screen.queryByText("Favorite piece")).not.toBeInTheDocument();
    });

    it("can get narrower than its longest option, so it doesn't run off a phone", () => {
      render(<Pieces className="mt-4" />);
      expect(group()).toHaveClass("min-w-0", "mt-4");
    });

    test.each([
      ["sm", "text-sm", "h-4"],
      ["md", "text-sm", "h-5"],
      ["lg", "text-base", "h-6"],
    ] as const)("size %s goes to the legend and every radio", (size, legendText, height) => {
      render(<Pieces size={size} />);
      expect(screen.getByText("Favorite piece")).toHaveClass(legendText, "font-bold", "text-dark");
      radios().forEach((r) => expect(classesOf(r)).toContain(height));
    });

    it("hands its variant and size to the radios, and a radio can set its own", () => {
      render(
        <RadioGroup legend="Favorite piece" variant="filled" size="lg">
          <Radio value="pawn" label="Pawn" />
          <Radio value="knight" label="Knight" variant="default" size="sm" />
        </RadioGroup>
      );
      expect(classesOf(radio("Pawn"))).toEqual(expect.arrayContaining(["bg-soft", "h-6"]));
      expect(classesOf(radio("Knight"))).toEqual(expect.arrayContaining(["bg-light", "h-4"]));
    });

    it("works with options that aren't direct children", () => {
      render(
        <RadioGroup legend="Favorite piece" name="piece" defaultValue="knight">
          <div>
            <Radio value="pawn" label="Pawn" />
          </div>
          <>
            <Radio value="knight" label="Knight" />
          </>
        </RadioGroup>
      );
      expect(picked()).toEqual(["knight"]);
      radios().forEach((r) => expect(r.name).toBe("piece"));
    });
  });

  describe("name", () => {
    it("gives every radio the group's name, even over the radio's own", () => {
      render(<Pieces name="piece" options={{ name: "other" }} />);
      radios().forEach((r) => expect(r).toHaveAttribute("name", "piece"));
    });

    it("makes a name when you don't, so two groups don't mix", async () => {
      const user = userEvent.setup();
      render(
        <>
          <Pieces legend="First" defaultValue="pawn" />
          <Pieces legend="Second" defaultValue="bishop" />
        </>
      );
      const option = (question: string, label: string) =>
        within(group(question)).getByRole<HTMLInputElement>("radio", { name: label });
      expect(option("First", "Pawn").name).toBeTruthy();
      expect(option("First", "Pawn").name).not.toBe(option("Second", "Pawn").name);
      await user.click(option("First", "Knight"));
      expect(option("First", "Knight")).toBeChecked();
      expect(option("Second", "Bishop")).toBeChecked();
    });
  });

  describe("uncontrolled", () => {
    it("starts with nothing picked", () => {
      render(<Pieces />);
      expect(picked()).toEqual([]);
    });

    it("starts from defaultValue, then one pick replaces the other", async () => {
      const user = userEvent.setup();
      const onChange = jest.fn((e) => e.target.value);
      render(<Pieces defaultValue="pawn" onChange={onChange} />);
      expect(picked()).toEqual(["pawn"]);
      await user.click(screen.getByText("Bishop"));
      expect(picked()).toEqual(["bishop"]);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveReturnedWith("bishop");
    });

    it("keeps the pick when the parent renders again", async () => {
      const user = userEvent.setup();
      const { rerender } = render(<Pieces defaultValue="pawn" />);
      await user.click(radio("Knight"));
      rerender(<Pieces defaultValue="pawn" helperText="Any piece is fine" />);
      expect(picked()).toEqual(["knight"]);
    });
  });

  describe("controlled", () => {
    function Controlled({ onPick, start = "pawn" }: { onPick?: (value: string) => void; start?: string | null }) {
      const [value, setValue] = useState<string | null>(start);
      return (
        <>
          <Pieces
            value={value}
            onChange={(e) => {
              onPick?.(e.target.value);
              setValue(e.target.value);
            }}
          />
          <button onClick={() => setValue(null)}>Clear</button>
        </>
      );
    }

    it("follows value and calls onChange once for each pick", async () => {
      const user = userEvent.setup();
      const onPick = jest.fn();
      render(<Controlled onPick={onPick} />);
      expect(picked()).toEqual(["pawn"]);
      await user.click(radio("Knight"));
      await user.click(radio("Bishop"));
      // Picking the same one again isn't a change.
      await user.click(radio("Bishop"));
      expect(picked()).toEqual(["bishop"]);
      expect(onPick.mock.calls).toEqual([["knight"], ["bishop"]]);
    });

    it("null means nothing is picked, and it can go back to that", async () => {
      const user = userEvent.setup();
      render(<Controlled start={null} />);
      expect(picked()).toEqual([]);
      await user.click(radio("Knight"));
      expect(picked()).toEqual(["knight"]);
      await user.click(screen.getByRole("button", { name: "Clear" }));
      expect(picked()).toEqual([]);
    });

    it("doesn't change if the parent doesn't change value", async () => {
      const user = userEvent.setup();
      render(<Pieces value="pawn" onChange={() => {}} />);
      await user.click(radio("Knight"));
      expect(picked()).toEqual(["pawn"]);
    });

    it("runs a radio's own onChange too, before the group's", async () => {
      const user = userEvent.setup();
      const calls: string[] = [];
      render(
        <RadioGroup legend="Favorite piece" onChange={() => calls.push("group")}>
          <Radio value="pawn" label="Pawn" onChange={() => calls.push("radio")} />
        </RadioGroup>
      );
      await user.click(radio());
      expect(calls).toEqual(["radio", "group"]);
    });

    it("matches number values too, since the browser turns them into text", () => {
      render(
        <RadioGroup legend="Lesson length" value="60" onChange={() => {}}>
          <Radio value={30} label="30 minutes" />
          <Radio value={60} label="1 hour" />
        </RadioGroup>
      );
      expect(radio("1 hour")).toBeChecked();
    });

    it("doesn't pick an option that has no value", () => {
      render(
        <RadioGroup legend="Favorite piece" value="undefined" onChange={() => {}}>
          <Radio label="No value" />
        </RadioGroup>
      );
      expect(radio()).not.toBeChecked();
    });
  });

  describe("keyboard", () => {
    it("Tab goes to the picked radio, and the next Tab leaves the group", async () => {
      const user = userEvent.setup();
      render(
        <>
          <Pieces defaultValue="knight" />
          <button>Next</button>
        </>
      );
      await user.tab();
      expect(radio("Knight")).toHaveFocus();
      await user.tab();
      expect(screen.getByRole("button", { name: "Next" })).toHaveFocus();
    });

    it("the arrow keys move and pick, and wrap around at the ends", async () => {
      const user = userEvent.setup();
      render(<Pieces defaultValue="knight" />);
      await user.tab();
      await user.keyboard("{ArrowDown}");
      expect(radio("Bishop")).toHaveFocus();
      expect(picked()).toEqual(["bishop"]);
      await user.keyboard("{ArrowRight}");
      expect(picked()).toEqual(["pawn"]);
      await user.keyboard("{ArrowUp}");
      expect(picked()).toEqual(["bishop"]);
      await user.keyboard("{ArrowLeft}");
      expect(radio("Knight")).toHaveFocus();
      expect(picked()).toEqual(["knight"]);
    });

    it("the arrow keys skip a disabled option", async () => {
      const user = userEvent.setup();
      render(
        <RadioGroup legend="Favorite piece" defaultValue="pawn">
          <Radio value="pawn" label="Pawn" />
          <Radio value="knight" label="Knight" disabled />
          <Radio value="bishop" label="Bishop" />
        </RadioGroup>
      );
      await user.tab();
      await user.keyboard("{ArrowDown}");
      expect(picked()).toEqual(["bishop"]);
    });

    it("Space picks the first one when nothing is picked", async () => {
      const user = userEvent.setup();
      render(<Pieces />);
      await user.tab();
      expect(radio("Pawn")).toHaveFocus();
      expect(picked()).toEqual([]);
      await user.keyboard(" ");
      expect(picked()).toEqual(["pawn"]);
    });
  });

  describe("disabled", () => {
    it("turns off every radio and fades the question and the labels", async () => {
      const user = userEvent.setup();
      const onChange = jest.fn();
      render(<Pieces disabled defaultValue="pawn" onChange={onChange} />);
      expect(group()).toBeDisabled();
      radios().forEach((r) => {
        expect(r).toBeDisabled();
        expect(hoverClassesOf(r)).toEqual([]);
      });
      expect(screen.getByText("Favorite piece")).toHaveClass("opacity-50");
      expect(screen.getByText("Knight")).toHaveClass("opacity-50", "cursor-not-allowed");
      await user.click(screen.getByText("Knight"));
      expect(picked()).toEqual(["pawn"]);
      expect(onChange).not.toHaveBeenCalled();
    });

    it("can't be turned back on by one radio", () => {
      render(<Pieces disabled options={{ disabled: false }} />);
      radios().forEach((r) => expect(r).toBeDisabled());
    });
  });

  describe("required", () => {
    it("puts one * on the question and none on the options", () => {
      render(<Pieces required />);
      expect(screen.getByTestId("legend-required")).toHaveAttribute("aria-hidden", "true");
      expect(screen.queryByTestId("label-required")).not.toBeInTheDocument();
      expect(group()).toHaveAttribute("aria-required", "true");
      expect(screen.getByText(/^Favorite piece/)).toHaveTextContent(/^Favorite piece \*$/);
    });

    it("stops the form until one is picked", async () => {
      const user = userEvent.setup();
      render(
        <form data-testid="form">
          <Pieces required name="piece" />
        </form>
      );
      const form = screen.getByTestId<HTMLFormElement>("form");
      expect(form.checkValidity()).toBe(false);
      await user.click(radio("Knight"));
      expect(form.checkValidity()).toBe(true);
    });
  });

  describe("helper and error text", () => {
    it("reads the helper text with the group", () => {
      render(<Pieces helperText="Pick the one you like most" aria-describedby="tip" />);
      expect(describedIds(group())[0]).toBe("tip");
      expect(group()).toHaveAccessibleDescription("Pick the one you like most");
    });

    it("an error makes the group invalid and every circle red", () => {
      render(<Pieces helperText="Pick the one you like most" errorText="Pick a piece" />);
      expect(group()).toHaveAttribute("aria-invalid", "true");
      expect(group()).toHaveAccessibleDescription("Pick a piece");
      expect(screen.queryByText("Pick the one you like most")).not.toBeInTheDocument();
      radios().forEach((r) => {
        expect(classesOf(r)).toContain("border-red");
        expect(hoverClassesOf(r)).toEqual([]);
        expect(r).not.toHaveAttribute("aria-invalid");
      });
    });

    it("shows one message for the whole group", () => {
      render(<Pieces errorText="Pick a piece" />);
      expect(screen.getAllByText("Pick a piece")).toHaveLength(1);
      expect(screen.getByTestId("radio-group-error")).toHaveTextContent("Pick a piece");
      screen.getAllByTestId("radio-error").forEach((message) => expect(message).toBeEmptyDOMElement());
    });

    it("can be invalid without a message, like when the form shows one error at the top", () => {
      render(<Pieces invalid aria-describedby="form-error" />);
      expect(group()).toHaveAttribute("aria-invalid", "true");
      expect(describedIds(group())).toEqual(["form-error"]);
      radios().forEach((r) => expect(classesOf(r)).toContain("border-red"));
    });

    it("isn't invalid or required by default, and has the live region ready", () => {
      render(<Pieces />);
      ["aria-invalid", "aria-required", "aria-describedby"].forEach((a) => expect(group()).not.toHaveAttribute(a));
      expect(screen.getByTestId("radio-group-error")).toHaveAttribute("aria-live", "polite");
      expect(screen.getByTestId("radio-group-error")).toBeEmptyDOMElement();
    });

    it("keeps the pick and the focus when the error goes away", async () => {
      const user = userEvent.setup();
      function Form() {
        const [value, setValue] = useState<string | null>(null);
        return (
          <Pieces
            value={value}
            onChange={(e) => setValue(e.target.value)}
            errorText={value ? undefined : "Pick a piece"}
          />
        );
      }
      render(<Form />);
      const pawn = radio("Pawn");
      await user.tab();
      await user.keyboard(" ");
      expect(screen.queryByText("Pick a piece")).not.toBeInTheDocument();
      expect(group()).not.toHaveAttribute("aria-invalid");
      expect(radio("Pawn")).toBe(pawn);
      expect(pawn).toHaveFocus();
      expect(pawn).toBeChecked();
    });
  });

  describe("forms", () => {
    it("sends the picked value under the group's name", async () => {
      const user = userEvent.setup();
      render(
        <form data-testid="form">
          <Pieces name="piece" />
        </form>
      );
      const sent = () => new FormData(screen.getByTestId<HTMLFormElement>("form")).getAll("piece");
      expect(sent()).toEqual([]);
      await user.click(radio("Knight"));
      expect(sent()).toEqual(["knight"]);
    });

    it("goes back to defaultValue when the form is reset", async () => {
      const user = userEvent.setup();
      render(
        <form>
          <Pieces defaultValue="pawn" />
          <button type="reset">Reset</button>
        </form>
      );
      await user.click(radio("Bishop"));
      await user.click(screen.getByRole("button", { name: "Reset" }));
      expect(picked()).toEqual(["pawn"]);
    });
  });

  describe("props", () => {
    it("forwards its ref and other props to the fieldset", () => {
      const ref = createRef<HTMLFieldSetElement>();
      render(
        <RadioGroup legend="Favorite piece" ref={ref} id="piece" data-testid="pieces" title="Pieces">
          <Radio value="pawn" label="Pawn" />
        </RadioGroup>
      );
      expect(ref.current).toBe(group());
      expect(group()).toHaveAttribute("id", "piece");
      expect(group()).toHaveAttribute("data-testid", "pieces");
      expect(group()).toHaveAttribute("title", "Pieces");
      expect(group()).not.toHaveAttribute("name");
    });

    it("has no React warnings, controlled or not, in strict mode", () => {
      const error = jest.spyOn(console, "error").mockImplementation(() => {});
      render(
        <StrictMode>
          <Pieces legend="One" defaultValue="pawn" />
          <Pieces legend="Two" value={null} onChange={() => {}} />
          <Pieces legend="Three" value="knight" onChange={() => {}} errorText="Wrong" required />
          <Radio label="Alone" />
        </StrictMode>
      );
      expect(error).not.toHaveBeenCalled();
      error.mockRestore();
    });

    it("still gets React's warning for a value with no onChange", () => {
      const error = jest.spyOn(console, "error").mockImplementation(() => {});
      render(<Pieces value="pawn" />);
      expect(error.mock.calls.flat().join(" ")).toMatch(/without an `onChange` handler/);
      error.mockRestore();
    });
  });
});

describe("Radio and RadioGroup", () => {
  it("export everything from the barrel, with display names for React DevTools", () => {
    expect(Object.keys(barrel).sort()).toEqual(["Radio", "RadioGroup", "radioVariants"]);
    expect(Radio.displayName).toBe("Radio");
    expect(RadioGroup.displayName).toBe("RadioGroup");
  });

  it("use brand tokens only: no inline styles, hex values or bracket classes", () => {
    // Everything they put on the page: the circle, dot, labels, legend, *,
    // icons and messages.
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
        for (const state of [{}, { errorText: "Wrong" }, { disabled: true }, { defaultValue: "pawn" }]) {
          const { container, unmount } = render(
            <>
              <Pieces variant={variant} size={size} required helperText="Hint" options={{ helperText: "Hint" }} {...state} />
              <Radio variant={variant} size={size} label="On its own" required errorText="Wrong" />
            </>
          );
          check(container.innerHTML);
          unmount();
        }
      }
    }
  });
});
