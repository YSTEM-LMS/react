import { forwardRef, useCallback, useEffect, useId, useRef, useState } from "react";
import type { ChangeEvent, MutableRefObject, ReactNode, SelectHTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../core/utils/cn";
import { Label } from "../Input";

// Looks like Input: the same edges, fills, heights, focus ring and contrast
// (see the notes at the top of Input.tsx). What's different for a dropdown:
// - appearance-none hides the browser's own arrow, so every browser shows the
//   same chevron. The right padding keeps long choices from running under it.
// - While the placeholder is picked, the text is gray like an Input's
//   placeholder. The choices in the list stay dark (*:text-dark), because
//   some browsers color the open list with the select's text color.
const selectStyles = cva(
  [
    "peer block w-full min-w-0 cursor-pointer appearance-none truncate border-2 font-sans text-dark *:text-dark",
    "transition-colors duration-200 motion-reduce:transition-none",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark focus-visible:ring-offset-2 focus-visible:ring-offset-light",
    "disabled:cursor-not-allowed disabled:opacity-50",
  ],
  {
    variants: {
      variant: {
        default: "border-muted bg-light",
        // Same as Input's filled: bg-none drops the chess pattern image that
        // bg-soft brings (index.css), and the faint green edge keeps the field
        // from disappearing into the bg-soft page.
        filled: "border-primary/20 border-b-gray bg-soft bg-none",
      },
      // Same heights as Input and Button, so they line up in a row. Small
      // fields stay at 16px text on phones, because iOS zooms in on anything
      // smaller when you tap it.
      size: {
        sm: "h-8 rounded-lg pl-3 pr-8 text-base sm:text-sm",
        md: "h-10 rounded-xl pl-4 pr-10 text-base",
        lg: "h-12 rounded-xl pl-4 pr-11 text-lg",
      },
      invalid: {
        true: "",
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
    },
  }
);

// The edge darkens on hover, like Input. Select only adds it while you can
// pick something (not disabled or showing an error).
const hoverStyles = {
  default: "hover:border-gray",
  filled: "hover:border-b-dark",
} as const;

type SelectStyleProps = VariantProps<typeof selectStyles>;
type SelectSize = NonNullable<SelectStyleProps["size"]>;

// The field classes on their own, for something that should look like a
// Select. Put a chevron next to it yourself, since appearance-none hides the
// browser's arrow.
export function selectVariants(props: SelectStyleProps = {}): string {
  return cn(selectStyles(props), !props.invalid && hoverStyles[props.variant ?? "default"]);
}

// The arrow sits on top of the select, so clicks go through it to the select.
// It fades with the select when it's disabled (peer-disabled).
const chevronStyles = cva(
  "pointer-events-none absolute top-1/2 -translate-y-1/2 text-gray peer-disabled:opacity-50",
  {
    variants: {
      size: {
        sm: "right-2.5 h-4 w-4",
        md: "right-3.5 h-4 w-4",
        lg: "right-3.5 h-5 w-5",
      },
    },
    defaultVariants: {
      size: "md",
    },
  }
);

// Helper and error text under the field, same sizes as Input.
const messageText: Record<SelectSize, string> = {
  sm: "text-xs",
  md: "text-sm",
  lg: "text-sm",
};

function ChevronIcon({ size }: { size: SelectSize }) {
  return (
    <svg
      data-testid="select-chevron"
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="currentColor"
      className={chevronStyles({ size })}
    >
      <path
        fillRule="evenodd"
        d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function ErrorIcon() {
  return (
    <svg
      data-testid="select-error-icon"
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red"
      fill="currentColor"
    >
      <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm-.75 3.5h1.5v5h-1.5v-5ZM8 12.25a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z" />
    </svg>
  );
}

export interface SelectOption {
  value: string | number;
  label: string;
  disabled?: boolean;
}

// "size" on a <select> is how many rows show at once, and "multiple" turns it
// into a list box. Both break the fixed heights, so this is a one-choice
// dropdown. value is one value, not a list.
export interface SelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size" | "multiple" | "value" | "defaultValue"> {
  variant?: SelectStyleProps["variant"];
  size?: SelectSize | null;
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
  // A first, empty choice like "Choose a level", with the value "". It's
  // picked until the user picks something, and shows in gray. On a required
  // field it can't be picked again, and the form won't send until there's a
  // real choice.
  placeholder?: string;
  // The choices. You can also pass <option> and <optgroup> as children; both
  // show, options first.
  options?: SelectOption[];
  value?: string | number;
  defaultValue?: string | number;
  // Classes for the box that holds the label, field and messages. className
  // goes on the <select>.
  containerClassName?: string;
}

const shown = (node: ReactNode) => node !== undefined && node !== null && node !== false && node !== "";

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    variant,
    size,
    invalid = false,
    label,
    helperText,
    errorText,
    placeholder,
    options,
    containerClassName,
    className,
    id,
    value,
    defaultValue,
    onChange,
    disabled,
    required,
    children,
    "aria-describedby": ariaDescribedBy,
    "aria-invalid": ariaInvalid,
    ...rest
  },
  ref
) {
  const generatedId = useId();
  const selectId = id ?? `select${generatedId.replace(/:/g, "-")}`;
  const helperId = `${selectId}-helper`;
  const errorId = `${selectId}-error`;
  const sizeKey: SelectSize = size ?? "md";

  const hasError = shown(errorText);
  const isInvalid = invalid || hasError;
  const showHelper = shown(helperText) && !hasError;
  const describedBy = [ariaDescribedBy, showHelper && helperId, hasError && errorId].filter(Boolean).join(" ");

  const hasPlaceholder = shown(placeholder);
  const isControlled = value !== undefined;
  // Without a value or a default, start on the placeholder. The browser
  // would otherwise pick the first choice it can, which skips a disabled
  // placeholder.
  const startValue = !isControlled && defaultValue === undefined && hasPlaceholder ? "" : defaultValue;

  // Whether nothing is picked yet, so the text can be gray. A controlled
  // select knows from value. An uncontrolled one keeps track here, and reads
  // the real select after each render, so it stays right when the choices
  // change or the form is reset.
  const [uncontrolledEmpty, setUncontrolledEmpty] = useState(String(startValue ?? "") === "");
  const selectRef = useRef<HTMLSelectElement | null>(null);
  const setRefs = useCallback(
    (node: HTMLSelectElement | null) => {
      selectRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) (ref as MutableRefObject<HTMLSelectElement | null>).current = node;
    },
    [ref]
  );

  // When the choices change, the browser may move to another choice without
  // a change event (if the picked one goes away, say), so look again.
  useEffect(() => {
    if (!isControlled && selectRef.current) setUncontrolledEmpty(selectRef.current.value === "");
  }, [isControlled, options, children, placeholder]);

  // A form reset puts the default choice back without a change event, so
  // look again once the reset is done.
  useEffect(() => {
    const form = selectRef.current?.form;
    if (isControlled || !form) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onReset = () => {
      timer = setTimeout(() => {
        if (selectRef.current) setUncontrolledEmpty(selectRef.current.value === "");
      });
    };
    form.addEventListener("reset", onReset);
    return () => {
      form.removeEventListener("reset", onReset);
      clearTimeout(timer);
    };
  }, [isControlled]);

  const handleChange = (event: ChangeEvent<HTMLSelectElement>) => {
    if (!isControlled) setUncontrolledEmpty(event.target.value === "");
    onChange?.(event);
  };

  const isEmpty = isControlled ? String(value) === "" : uncontrolledEmpty;
  const showingPlaceholder = hasPlaceholder && isEmpty;

  return (
    // The box is always there, so the field isn't swapped for a new one (and
    // doesn't lose focus) when an error shows up.
    <div data-testid="select-field" className={cn("flex w-full min-w-0 flex-col", containerClassName)}>
      {shown(label) && (
        <Label htmlFor={selectId} size={sizeKey} required={required} className="mb-1.5">
          {label}
        </Label>
      )}
      <div className="relative w-full min-w-0">
        <select
          ref={setRefs}
          id={selectId}
          {...(isControlled ? { value } : { defaultValue: startValue })}
          onChange={handleChange}
          disabled={disabled}
          required={required}
          aria-invalid={isInvalid ? true : ariaInvalid}
          aria-describedby={describedBy || undefined}
          className={cn(
            selectStyles({ variant, size, invalid: isInvalid }),
            showingPlaceholder && "text-gray",
            !disabled && !isInvalid && hoverStyles[variant ?? "default"],
            className
          )}
          {...rest}
        >
          {hasPlaceholder && (
            <option value="" disabled={required}>
              {placeholder}
            </option>
          )}
          {options?.map((option) => (
            <option key={String(option.value)} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
          {children}
        </select>
        <ChevronIcon size={sizeKey} />
      </div>
      {showHelper && (
        <p id={helperId} className={cn("mt-1.5 text-gray", messageText[sizeKey])}>
          {helperText}
        </p>
      )}
      {/* Always on the page, so screen readers notice the error when it's
          filled in. Empty, it takes no space. */}
      <p
        id={errorId}
        data-testid="select-error"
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

Select.displayName = "Select";
