import { forwardRef, useCallback, useId, useLayoutEffect, useReducer, useRef } from "react";
import type { ChangeEvent, InputHTMLAttributes, MutableRefObject, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../core/utils/cn";
import { Label } from "../Input";

// The box is a real <input type="checkbox">, so Space, forms, form resets and
// screen readers work on their own. appearance-none hides the browser's own
// box so ours can look like Input: the same edges, fills and focus ring.
//
// Contrast notes (WCAG AA: 3:1 for the edge and the mark):
// - Checked is bg-primary with a dark edge and a dark mark (8.3:1). A light
//   mark, or no dark edge, would only be 1.9:1.
// - An error is bg-redLight with a red edge and a dark mark (13.9:1), like
//   Button's danger variant, so it isn't red on green.
//
// The look comes from :checked and :indeterminate and not from React state, so
// it's right when the box changes without a change event (a form reset, or a
// ref setting checked). A box that's checked and indeterminate shows the dash:
// Tailwind puts indeterminate after checked.
const checkboxStyles = cva(
  [
    "peer block shrink-0 cursor-pointer appearance-none border-2",
    "checked:border-dark checked:bg-primary indeterminate:border-dark indeterminate:bg-primary",
    "transition-colors duration-200 motion-reduce:transition-none",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark focus-visible:ring-offset-2 focus-visible:ring-offset-light",
    "disabled:cursor-not-allowed disabled:opacity-50",
  ],
  {
    variants: {
      variant: {
        default: "border-muted bg-light",
        // Input's soft green fill. bg-none drops the chess pattern image that
        // bg-soft brings (index.css). Input only has a line underneath, but on
        // something this small that doesn't look like a box to tick, so the
        // gray goes all the way around.
        filled: "border-gray bg-soft bg-none",
      },
      // The same height as the first line of the label, so they line up
      // (sm is a little smaller, see boxOffset).
      size: {
        sm: "h-4 w-4 rounded",
        md: "h-5 w-5 rounded-md",
        lg: "h-6 w-6 rounded-lg",
      },
      invalid: {
        true: "border-red checked:border-red checked:bg-redLight indeterminate:border-red indeterminate:bg-redLight",
        false: "",
      },
    },
    compoundVariants: [{ variant: "filled", invalid: true, className: "bg-redLight" }],
    defaultVariants: {
      variant: "default",
      size: "md",
      invalid: false,
    },
  }
);

// The edge darkens on hover, like Input. Checkbox only adds it while you can
// tick the box (not disabled or showing an error).
const hoverStyles = "hover:border-dark";

type CheckboxStyleProps = VariantProps<typeof checkboxStyles>;
type CheckboxSize = NonNullable<CheckboxStyleProps["size"]>;

// The box classes on their own, for an <input type="checkbox"> you lay out
// yourself. The check and the dash are icons on top of the box, so add your
// own mark (it can use peer-checked).
export function checkboxVariants(props: CheckboxStyleProps = {}): string {
  return cn(checkboxStyles(props), !props.invalid && hoverStyles);
}

// Helper and error text under the label, same sizes as Input.
const messageText: Record<CheckboxSize, string> = {
  sm: "text-xs",
  md: "text-sm",
  lg: "text-sm",
};

// Centers the small box on the label's first line.
const boxOffset: Record<CheckboxSize, string> = {
  sm: "mt-0.5",
  md: "",
  lg: "",
};

// The marks sit on top of the box, so clicks go through them to it. They show
// and fade with it (peer-checked, peer-disabled).
const markStyles = "pointer-events-none invisible absolute inset-0 h-full w-full text-dark peer-disabled:opacity-50";

function CheckIcon() {
  return (
    <svg
      data-testid="checkbox-check"
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn(markStyles, "peer-checked:visible peer-indeterminate:invisible")}
    >
      <path d="m5.75 10.5 3 3 5.5-6.5" />
    </svg>
  );
}

function DashIcon() {
  return (
    <svg
      data-testid="checkbox-dash"
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      className={cn(markStyles, "peer-indeterminate:visible")}
    >
      <path d="M6 10h8" />
    </svg>
  );
}

function ErrorIcon() {
  return (
    <svg
      data-testid="checkbox-error-icon"
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red"
      fill="currentColor"
    >
      <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm-.75 3.5h1.5v5h-1.5v-5ZM8 12.25a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z" />
    </svg>
  );
}

// "size" on an <input> is its width in characters, which a checkbox doesn't
// use. Ours picks how big the box is.
export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "type"> {
  variant?: CheckboxStyleProps["variant"];
  size?: CheckboxSize | null;
  // The dash, for a "select all" box when only some are picked. It's only a
  // look: the form still sends what checked says. Like checked, it stays how
  // you set it until you change it. Leave it out to set it with the ref.
  indeterminate?: boolean;
  // Red edge and aria-invalid. On by itself when there's errorText.
  invalid?: boolean;
  // A label next to the box, linked to it, so clicking the text ticks the box.
  // Without one, give the box an aria-label or use Label with htmlFor.
  label?: ReactNode;
  // A hint under the label, read out with the box. Hidden while there's an
  // error.
  helperText?: ReactNode;
  // What's wrong, under the label. Read out with the box and announced when it
  // shows up.
  errorText?: ReactNode;
  // Classes for the box that holds the checkbox, label and messages. className
  // goes on the <input>.
  containerClassName?: string;
}

const shown = (node: ReactNode) => node !== undefined && node !== null && node !== false && node !== "";

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  {
    variant,
    size,
    indeterminate,
    invalid = false,
    label,
    helperText,
    errorText,
    containerClassName,
    className,
    id,
    onChange,
    disabled,
    required,
    "aria-describedby": ariaDescribedBy,
    "aria-invalid": ariaInvalid,
    ...rest
  },
  ref
) {
  const generatedId = useId();
  const checkboxId = id ?? `checkbox${generatedId.replace(/:/g, "-")}`;
  const helperId = `${checkboxId}-helper`;
  const errorId = `${checkboxId}-error`;
  const sizeKey: CheckboxSize = size ?? "md";

  const hasError = shown(errorText);
  const isInvalid = invalid || hasError;
  const showHelper = shown(helperText) && !hasError;
  const describedBy = [ariaDescribedBy, showHelper && helperId, hasError && errorId].filter(Boolean).join(" ");

  const checkboxRef = useRef<HTMLInputElement | null>(null);
  const setRefs = useCallback(
    (node: HTMLInputElement | null) => {
      checkboxRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) (ref as MutableRefObject<HTMLInputElement | null>).current = node;
    },
    [ref]
  );

  // Indeterminate can't be set in HTML, only on the element. The browser turns
  // it off on every click, so this runs after each render, and a click with
  // the prop set always renders again. Before paint, so it doesn't flash.
  const [, renderAgain] = useReducer((count: number) => count + 1, 0);
  useLayoutEffect(() => {
    if (indeterminate !== undefined && checkboxRef.current) checkboxRef.current.indeterminate = indeterminate;
  });
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    onChange?.(event);
    renderAgain();
  };

  return (
    <div data-testid="checkbox-field" className={cn("flex min-w-0 items-start", containerClassName)}>
      <span data-testid="checkbox-box" className={cn("relative block shrink-0", boxOffset[sizeKey])}>
        <input
          ref={setRefs}
          id={checkboxId}
          type="checkbox"
          // Without the prop, onChange goes straight on the input, so React
          // still warns about checked with no onChange.
          onChange={indeterminate === undefined ? onChange : handleChange}
          disabled={disabled}
          required={required}
          aria-invalid={isInvalid ? true : ariaInvalid}
          aria-describedby={describedBy || undefined}
          className={cn(
            checkboxStyles({ variant, size, invalid: isInvalid }),
            !disabled && !isInvalid && hoverStyles,
            className
          )}
          {...rest}
        />
        <CheckIcon />
        <DashIcon />
      </span>
      {/* The space next to the box is padding on the label and not a gap, so
          a click there ticks the box too. */}
      <div className="flex min-w-0 flex-col items-start">
        {shown(label) && (
          // block, because these labels can be a sentence with a link in it,
          // and Label's inline-flex would split that into columns.
          <Label
            htmlFor={checkboxId}
            size={sizeKey}
            required={required}
            className={cn(
              "block max-w-full break-words pl-2 font-normal",
              disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
            )}
          >
            {label}
            {/* Keeps the * on the same line as the last word. */}
            {required && "\u00A0"}
          </Label>
        )}
        {showHelper && (
          <p id={helperId} className={cn("max-w-full break-words pl-2 text-gray", messageText[sizeKey], shown(label) && "mt-0.5")}>
            {helperText}
          </p>
        )}
        {/* Always on the page, so screen readers notice the error when it's
            filled in. Empty, it takes no space. */}
        <p
          id={errorId}
          data-testid="checkbox-error"
          aria-live="polite"
          className={cn(
            "flex max-w-full items-start gap-1.5 text-dark",
            messageText[sizeKey],
            hasError && "pl-2",
            hasError && shown(label) && "mt-0.5"
          )}
        >
          {hasError && (
            <>
              <ErrorIcon />
              <span className="min-w-0 break-words">{errorText}</span>
            </>
          )}
        </p>
      </div>
    </div>
  );
});

Checkbox.displayName = "Checkbox";
