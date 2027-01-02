import { createContext, forwardRef, useContext, useId } from "react";
import type { ChangeEventHandler, InputHTMLAttributes, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../core/utils/cn";
import { Label } from "../Input";

// The circle is a real <input type="radio">, so the arrow keys, forms, form
// resets and screen readers work on their own. appearance-none hides the
// browser's own circle so ours can look like Input and Checkbox: the same
// edges, fills and focus ring.
//
// Contrast notes (WCAG AA: 3:1 for the edge and the dot):
// - Checked is bg-primary with a dark edge and a dark dot (8.3:1). A light dot,
//   or no dark edge, would only be 1.9:1.
// - An error is bg-redLight with a red edge and a dark dot (13.9:1), so it
//   isn't red on green.
//
// The look comes from :checked and not from React state, so it's right when the
// radio changes without a change event (picking another one in the group, or a
// form reset).
const radioStyles = cva(
  [
    "peer block shrink-0 cursor-pointer appearance-none rounded-full border-2",
    "checked:border-dark checked:bg-primary",
    "transition-colors duration-200 motion-reduce:transition-none",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark focus-visible:ring-offset-2 focus-visible:ring-offset-light",
    "disabled:cursor-not-allowed disabled:opacity-50",
  ],
  {
    variants: {
      variant: {
        default: "border-muted bg-light",
        // Input's soft green fill. bg-none drops the chess pattern image that
        // bg-soft brings (index.css). The gray goes all the way around, like
        // Checkbox.
        filled: "border-gray bg-soft bg-none",
      },
      // The same height as the first line of the label, so they line up
      // (sm is a little smaller, see circleOffset).
      size: {
        sm: "h-4 w-4",
        md: "h-5 w-5",
        lg: "h-6 w-6",
      },
      invalid: {
        true: "border-red checked:border-red checked:bg-redLight",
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

// The edge darkens on hover, like Input. Radio only adds it while you can pick
// it (not disabled or showing an error).
const hoverStyles = "hover:border-dark";

type RadioStyleProps = VariantProps<typeof radioStyles>;
export type RadioSize = NonNullable<RadioStyleProps["size"]>;

// The circle classes on their own, for an <input type="radio"> you lay out
// yourself. The dot is an icon on top of the circle, so add your own mark (it
// can use peer-checked).
export function radioVariants(props: RadioStyleProps = {}): string {
  return cn(radioStyles(props), !props.invalid && hoverStyles);
}

// What a RadioGroup hands down to the Radios inside it.
export interface RadioGroupContextValue {
  name: string;
  // undefined means the group is uncontrolled, null means nothing is picked.
  value?: string | null;
  defaultValue?: string | null;
  onChange?: ChangeEventHandler<HTMLInputElement>;
  variant?: RadioStyleProps["variant"];
  size?: RadioSize | null;
  disabled: boolean;
  required: boolean;
  invalid: boolean;
}

export const RadioGroupContext = createContext<RadioGroupContextValue | null>(null);

// Helper and error text, same sizes as Input.
export const messageText: Record<RadioSize, string> = {
  sm: "text-xs",
  md: "text-sm",
  lg: "text-sm",
};

// Centers the small circle on the label's first line.
const circleOffset: Record<RadioSize, string> = {
  sm: "mt-0.5",
  md: "",
  lg: "",
};

// The dot sits on top of the circle, so clicks go through it to the radio. It
// shows and fades with it (peer-checked, peer-disabled). It's an svg and not a
// background color, because Windows high contrast mode drops those.
function Dot() {
  return (
    <svg
      data-testid="radio-dot"
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="currentColor"
      className={cn(
        "pointer-events-none invisible absolute inset-0 h-full w-full scale-50 text-dark",
        "transition-transform duration-200 motion-reduce:transition-none",
        "peer-checked:visible peer-checked:scale-100 peer-disabled:opacity-50"
      )}
    >
      <circle cx="10" cy="10" r="4" />
    </svg>
  );
}

export function ErrorIcon() {
  return (
    <svg
      data-testid="radio-error-icon"
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red"
      fill="currentColor"
    >
      <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm-.75 3.5h1.5v5h-1.5v-5ZM8 12.25a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z" />
    </svg>
  );
}

export const shown = (node: ReactNode) => node !== undefined && node !== null && node !== false && node !== "";

// "size" on an <input> is its width in characters, which a radio doesn't use.
// Ours picks how big the circle is.
export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "type"> {
  // Inside a RadioGroup, variant and size come from the group unless you set
  // them here.
  variant?: RadioStyleProps["variant"];
  size?: RadioSize | null;
  // Red edge. On by itself when there's errorText. When the whole question has
  // an error, put it on the RadioGroup instead, which also sets aria-invalid.
  invalid?: boolean;
  // A label next to the circle, linked to it, so clicking the text picks it.
  // Without one, give the radio an aria-label or use Label with htmlFor.
  label?: ReactNode;
  // A hint under the label, read out with the radio. Hidden while there's an
  // error.
  helperText?: ReactNode;
  // What's wrong, under the label. Read out with the radio and announced when
  // it shows up.
  errorText?: ReactNode;
  // Classes for the box that holds the radio, label and messages. className
  // goes on the <input>.
  containerClassName?: string;
}

// One option. Put it in a RadioGroup and give it a value: the group handles
// name, which one is picked, and onChange. On its own it's a plain radio, so
// set name, checked or defaultChecked yourself.
export const Radio = forwardRef<HTMLInputElement, RadioProps>(function Radio(
  {
    variant,
    size,
    invalid = false,
    label,
    helperText,
    errorText,
    containerClassName,
    className,
    id,
    name,
    value,
    checked,
    defaultChecked,
    onChange,
    disabled = false,
    required = false,
    "aria-describedby": ariaDescribedBy,
    ...rest
  },
  ref
) {
  const group = useContext(RadioGroupContext);

  const generatedId = useId();
  const radioId = id ?? `radio${generatedId.replace(/:/g, "-")}`;
  const helperId = `${radioId}-helper`;
  const errorId = `${radioId}-error`;

  const variantKey = variant ?? group?.variant;
  const sizeKey: RadioSize = size ?? group?.size ?? "md";
  const isDisabled = disabled || !!group?.disabled;

  const hasError = shown(errorText);
  // No aria-invalid here: ARIA doesn't allow it on a radio, only on the group,
  // so RadioGroup sets it. An error on the group turns every circle red.
  const isInvalid = invalid || hasError || !!group?.invalid;
  const showHelper = shown(helperText) && !hasError;
  const describedBy = [ariaDescribedBy, showHelper && helperId, hasError && errorId].filter(Boolean).join(" ");

  // In a group, the group decides what's picked. Uncontrolled leaves it to the
  // browser (defaultChecked), so a form reset goes back to defaultValue.
  const isThis = (picked?: string | null) => value !== undefined && String(value) === picked;
  const picked = !group
    ? { checked, defaultChecked }
    : group.value !== undefined
      ? { checked: isThis(group.value) }
      : { defaultChecked: isThis(group.defaultValue) };

  const groupOnChange = group?.onChange;
  const handleChange: ChangeEventHandler<HTMLInputElement> = (event) => {
    onChange?.(event);
    groupOnChange?.(event);
  };

  return (
    <div data-testid="radio-field" className={cn("flex min-w-0 items-start", containerClassName)}>
      <span data-testid="radio-circle" className={cn("relative block shrink-0", circleOffset[sizeKey])}>
        <input
          ref={ref}
          id={radioId}
          type="radio"
          name={group?.name ?? name}
          value={value}
          {...picked}
          // Nothing to call means no onChange at all, so React still warns
          // about checked with no onChange.
          onChange={onChange || groupOnChange ? handleChange : undefined}
          disabled={isDisabled}
          required={required || group?.required}
          aria-describedby={describedBy || undefined}
          className={cn(
            radioStyles({ variant: variantKey, size: sizeKey, invalid: isInvalid }),
            !isDisabled && !isInvalid && hoverStyles,
            className
          )}
          {...rest}
        />
        <Dot />
      </span>
      {/* The space next to the circle is padding on the label and not a gap, so
          a click there picks it too. */}
      <div className="flex min-w-0 flex-col items-start">
        {shown(label) && (
          // block, because Label's inline-flex would split a label with a link
          // or bold text in it into columns.
          <Label
            htmlFor={radioId}
            size={sizeKey}
            // In a group the * goes on the question, not on every option.
            required={required && !group}
            className={cn(
              "block max-w-full break-words pl-2 font-normal",
              isDisabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
            )}
          >
            {label}
            {/* Keeps the * on the same line as the last word. */}
            {required && !group && "\u00A0"}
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
          data-testid="radio-error"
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

Radio.displayName = "Radio";
