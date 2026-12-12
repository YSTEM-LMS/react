import { forwardRef, useId } from "react";
import type { InputHTMLAttributes, LabelHTMLAttributes, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../core/utils/cn";

// Contrast notes (WCAG AA: 4.5:1 for text, 3:1 for a field's edge):
// - The default border is muted (3.3:1 on bg-light), so you can see where the
//   field is. borderLight, which the sign up forms use now, is only 1.4:1.
// - Typed text is dark (15.7:1), placeholders are gray (6.4:1 on bg-light,
//   5.8:1 on bg-soft) so they still read but look different from an answer.
// - Red text is only 4.2:1 on bg-light, so the error message is dark text
//   with a red icon, like Button's danger variant. The red border is fine for
//   an edge (3:1).
// - The focus ring is dark with a light gap, like Button and Card, so it
//   shows on every variant and on the bg-soft chess pattern page.
const inputStyles = cva(
  [
    "block w-full min-w-0 border-2 font-sans text-dark caret-dark placeholder:text-gray",
    "transition-colors duration-200 motion-reduce:transition-none",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark focus-visible:ring-offset-2 focus-visible:ring-offset-light",
    "disabled:cursor-not-allowed disabled:opacity-50",
  ],
  {
    variants: {
      variant: {
        default: "border-muted bg-light",
        // A soft green fill with a line underneath. bg-soft also brings the
        // chess pattern image (index.css), so bg-none keeps just the color.
        // The page is bg-soft too, so a faint green edge (like Card's muted
        // variant) keeps the field from disappearing into it.
        filled: "border-primary/20 border-b-gray bg-soft bg-none",
      },
      // Same heights as Button's sizes, so a field and a button line up in a
      // row. Small fields stay at 16px text on phones, because iOS zooms in
      // on anything smaller when you tap it.
      size: {
        sm: "h-8 rounded-lg px-3 text-base sm:text-sm",
        md: "h-10 rounded-xl px-4 text-base",
        lg: "h-12 rounded-xl px-4 text-lg",
      },
      invalid: {
        true: "",
        false: "",
      },
      // Read-only fields can still be focused and copied, so they keep the
      // focus ring. The dashed edge says you can't type in them.
      readOnly: {
        true: "cursor-default border-dashed",
        false: "",
      },
    },
    compoundVariants: [
      { variant: "default", invalid: true, className: "border-red" },
      { variant: "filled", invalid: true, className: "border-red/30 border-b-red bg-redLight" },
      // The line under a filled field stays straight.
      { variant: "filled", className: "rounded-b-none" },
    ],
    defaultVariants: {
      variant: "default",
      size: "md",
      invalid: false,
      readOnly: false,
    },
  }
);

// The edge darkens on hover. Input only adds it while you can type in the
// field (not disabled, read-only or showing an error).
const hoverStyles = {
  default: "hover:border-gray",
  filled: "hover:border-b-dark",
} as const;

type InputStyleProps = VariantProps<typeof inputStyles>;
type InputSize = NonNullable<InputStyleProps["size"]>;

// The field classes on their own, for something that should look like an
// Input, like a <select> or a <textarea>:
// <select className={inputVariants({ size: "sm" })}>
export function inputVariants(props: InputStyleProps = {}): string {
  const editable = !props.invalid && !props.readOnly;
  return cn(inputStyles(props), editable && hoverStyles[props.variant ?? "default"]);
}

const labelStyles = cva("inline-flex items-baseline gap-1 font-bold text-dark", {
  variants: {
    size: {
      sm: "text-sm",
      md: "text-sm",
      lg: "text-base",
    },
  },
  defaultVariants: {
    size: "md",
  },
});

// Helper and error text under the field.
const messageText: Record<InputSize, string> = {
  sm: "text-xs",
  md: "text-sm",
  lg: "text-sm",
};

export interface LabelProps extends LabelHTMLAttributes<HTMLLabelElement> {
  size?: InputSize | null;
  // Adds a * after the text. Put required on the input too: that's what
  // screen readers announce, so the * is hidden from them.
  required?: boolean;
}

// A label for an Input (or any field) you lay out yourself. Point htmlFor at
// the field's id.
export const Label = forwardRef<HTMLLabelElement, LabelProps>(function Label(
  { size, required = false, className, children, ...rest },
  ref
) {
  return (
    <label ref={ref} className={cn(labelStyles({ size }), className)} {...rest}>
      {children}
      {required && (
        <span data-testid="label-required" aria-hidden="true">
          *
        </span>
      )}
    </label>
  );
});

Label.displayName = "Label";

function ErrorIcon() {
  return (
    <svg
      data-testid="input-error-icon"
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red"
      fill="currentColor"
    >
      <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm-.75 3.5h1.5v5h-1.5v-5ZM8 12.25a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z" />
    </svg>
  );
}

// "size" on an <input> is its width in characters. Ours picks the height, so
// the HTML one is htmlSize.
export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  variant?: InputStyleProps["variant"];
  size?: InputSize | null;
  // Red edge and aria-invalid. On by itself when there's errorText.
  invalid?: boolean;
  // A label above the field, linked to it. Without one, give the field an
  // aria-label or use Label with htmlFor.
  label?: ReactNode;
  // A hint under the field, read out with it. Hidden while there's an error.
  helperText?: ReactNode;
  // What's wrong, under the field. Read out with the field and announced
  // when it shows up.
  errorText?: ReactNode;
  // The HTML size attribute (width in characters).
  htmlSize?: number;
  // Classes for the box that holds the label, field and messages. className
  // goes on the <input>.
  containerClassName?: string;
}

const shown = (node: ReactNode) => node !== undefined && node !== null && node !== false && node !== "";

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    variant,
    size,
    invalid = false,
    label,
    helperText,
    errorText,
    htmlSize,
    containerClassName,
    className,
    id,
    type = "text",
    disabled,
    readOnly,
    required,
    "aria-describedby": ariaDescribedBy,
    "aria-invalid": ariaInvalid,
    ...rest
  },
  ref
) {
  const generatedId = useId();
  const inputId = id ?? `input${generatedId.replace(/:/g, "-")}`;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;
  const sizeKey: InputSize = size ?? "md";

  const hasError = shown(errorText);
  const isInvalid = invalid || hasError;
  const showHelper = shown(helperText) && !hasError;
  const describedBy = [ariaDescribedBy, showHelper && helperId, hasError && errorId].filter(Boolean).join(" ");

  return (
    // The box is always there, so the field isn't swapped for a new one (and
    // doesn't lose focus mid-typing) when an error shows up.
    <div data-testid="input-field" className={cn("flex w-full min-w-0 flex-col", containerClassName)}>
      {shown(label) && (
        <Label htmlFor={inputId} size={sizeKey} required={required} className="mb-1.5">
          {label}
        </Label>
      )}
      <input
        ref={ref}
        id={inputId}
        type={type}
        size={htmlSize}
        disabled={disabled}
        readOnly={readOnly}
        required={required}
        aria-invalid={isInvalid ? true : ariaInvalid}
        aria-describedby={describedBy || undefined}
        className={cn(
          inputStyles({ variant, size, invalid: isInvalid, readOnly: !!readOnly }),
          !disabled && !readOnly && !isInvalid && hoverStyles[variant ?? "default"],
          className
        )}
        {...rest}
      />
      {showHelper && (
        <p id={helperId} className={cn("mt-1.5 text-gray", messageText[sizeKey])}>
          {helperText}
        </p>
      )}
      {/* Always on the page, so screen readers notice the error when it's
          filled in. Empty, it takes no space. */}
      <p
        id={errorId}
        data-testid="input-error"
        aria-live="polite"
        className={cn("flex items-start gap-1.5 text-dark", messageText[sizeKey], hasError && "mt-1.5")}
      >
        {hasError && (
          <>
            <ErrorIcon />
            <span className="min-w-0 break-words">{errorText}</span>
          </>
        )}
      </p>
    </div>
  );
});

Input.displayName = "Input";
