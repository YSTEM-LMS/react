import { forwardRef } from "react";
import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../core/utils/cn";

// Contrast notes (WCAG AA needs 4.5:1 for text):
// - Green and yellow take dark text: 8.3:1 and 11.4:1. White on the green
//   (what .btn-green does) is 1.9:1.
// - The red token only gets 4.2:1 with light text, so danger is redLight with
//   a red border and dark text (13.9:1).
// - The focus ring is dark with a light gap, so it shows on every variant and
//   on the bg-soft page pattern.
const buttonStyles = cva(
  [
    "inline-flex max-w-full items-center justify-center whitespace-nowrap font-semibold",
    "transition duration-200 motion-reduce:transition-none",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark focus-visible:ring-offset-2 focus-visible:ring-offset-light",
    "disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none",
    "aria-busy:cursor-wait",
  ],
  {
    variants: {
      variant: {
        primary: "bg-primary text-dark shadow-md",
        secondary: "bg-secondary text-dark shadow-md",
        accent: "bg-accent text-dark shadow-md",
        dark: "bg-dark text-light shadow-md",
        outline: "border-2 border-dark bg-light text-dark shadow-md",
        ghost: "bg-transparent text-dark",
        danger: "border-2 border-red bg-redLight text-dark shadow-md",
        link: "bg-transparent text-dark underline decoration-primary decoration-2 underline-offset-4",
      },
      size: {
        sm: "h-8 gap-1.5 rounded-lg px-3 text-sm",
        md: "h-10 gap-2 rounded-xl px-5 text-base",
        lg: "h-12 gap-2.5 rounded-xl px-8 text-lg",
        // A square for an icon on its own. TypeScript asks for an aria-label.
        icon: "h-10 w-10 rounded-xl p-0 text-base",
      },
      fullWidth: {
        true: "w-full",
        false: "",
      },
    },
    compoundVariants: [
      // A link sits in a line of text: no box, just the underlined words.
      { variant: "link", className: "h-auto rounded px-0" },
    ],
    defaultVariants: {
      variant: "primary",
      size: "md",
      fullWidth: false,
    },
  }
);

// Solid buttons grow a little on hover and shrink when pressed, like the
// .btn-* classes in index.css, but only when motion is allowed.
const lift = "motion-safe:hover:scale-105 motion-safe:active:scale-95";
const shade = "hover:brightness-95 active:brightness-90";

// Hover and press styles. Button only adds them while it can be clicked (not
// disabled or loading). Links get them through buttonVariants.
const hoverStyles = cva("", {
  variants: {
    variant: {
      primary: `${shade} ${lift}`,
      secondary: `${shade} ${lift}`,
      accent: `${shade} ${lift}`,
      // Darker on hover, like .btn-primary.
      dark: `hover:bg-black ${lift}`,
      // bg-soft also brings the chess pattern image (index.css), so bg-none
      // keeps just the color.
      outline: `hover:bg-soft hover:bg-none active:bg-secondary ${lift}`,
      ghost: "hover:bg-dark/5 active:bg-dark/10",
      danger: `${shade} ${lift}`,
      link: "hover:decoration-dark",
    },
    fullWidth: {
      true: "",
      false: "",
    },
  },
  compoundVariants: [
    // Growing a full-width button would push it out of its container (and
    // make phones scroll sideways), so it only changes color.
    { fullWidth: true, className: "motion-safe:hover:scale-100 motion-safe:active:scale-100" },
  ],
  defaultVariants: {
    variant: "primary",
    fullWidth: false,
  },
});

type ButtonStyleProps = VariantProps<typeof buttonStyles>;
type ButtonSize = NonNullable<ButtonStyleProps["size"]>;

// The button classes on their own, for a link that should look like a button:
// <Link to="/lessons" className={buttonVariants({ variant: "outline" })}>
export function buttonVariants(props: ButtonStyleProps = {}): string {
  return cn(buttonStyles(props), hoverStyles({ variant: props.variant, fullWidth: props.fullWidth }));
}

// Icons and the spinner fill a box that matches the button size.
const iconBox: Record<ButtonSize, string> = {
  sm: "h-3.5 w-3.5",
  md: "h-4 w-4",
  lg: "h-5 w-5",
  icon: "h-5 w-5",
};

function Icon({ size, testId, children }: { size: ButtonSize; testId: string; children: ReactNode }) {
  return (
    <span
      data-testid={testId}
      aria-hidden="true"
      className={cn("inline-flex shrink-0 items-center justify-center *:h-full *:w-full", iconBox[size])}
    >
      {children}
    </span>
  );
}

function Spinner({ size }: { size: ButtonSize }) {
  return (
    <svg
      data-testid="button-spinner"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className={cn("shrink-0 motion-safe:animate-spin", iconBox[size])}
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" strokeOpacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

interface ButtonBaseProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  variant?: ButtonStyleProps["variant"];
  // Stretches the button to the width of its container.
  fullWidth?: boolean;
  // Shows a spinner, sets aria-busy and ignores clicks. Unlike disabled, the
  // button keeps its focus.
  loading?: boolean;
  // What the button says while loading, e.g. "Saving…". Without it the label
  // stays the same.
  loadingText?: string;
  // Icons before and after the label. They're decorative, so screen readers
  // skip them.
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  children: ReactNode;
}

type TextButtonProps = { size?: Exclude<ButtonSize, "icon"> | null };

// An icon-only button has no words, so it needs an aria-label.
type IconButtonProps = {
  size: "icon";
  "aria-label": string;
  leftIcon?: never;
  rightIcon?: never;
  loadingText?: never;
};

export type ButtonProps = ButtonBaseProps & (TextButtonProps | IconButtonProps);

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant,
    size,
    fullWidth = false,
    loading = false,
    loadingText,
    leftIcon,
    rightIcon,
    type = "button",
    disabled,
    onClick,
    className,
    children,
    "aria-busy": ariaBusy,
    "aria-disabled": ariaDisabled,
    ...rest
  },
  ref
) {
  const sizeKey: ButtonSize = size ?? "md";
  const iconOnly = sizeKey === "icon";

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    // A loading button still gets clicks (it keeps its focus), so they stop
    // here, the way a disabled button's would: no onClick, no form submit and
    // nothing passed on to a clickable parent.
    if (loading) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onClick?.(event);
  }

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      aria-busy={loading ? true : ariaBusy}
      aria-disabled={loading ? true : ariaDisabled}
      onClick={handleClick}
      className={cn(
        buttonStyles({ variant, size, fullWidth }),
        !disabled && !loading && hoverStyles({ variant, fullWidth }),
        className
      )}
      {...rest}
    >
      {loading ? (
        <Spinner size={sizeKey} />
      ) : (
        leftIcon && (
          <Icon size={sizeKey} testId="button-left-icon">
            {leftIcon}
          </Icon>
        )
      )}
      {iconOnly ? (
        !loading && (
          <Icon size={sizeKey} testId="button-icon">
            {children}
          </Icon>
        )
      ) : (
        // A long label ends in "…" instead of pushing out of its container.
        // Links skip this so their underline isn't cut off.
        <span data-testid="button-label" className={variant === "link" ? undefined : "min-w-0 truncate"}>
          {loading && loadingText ? loadingText : children}
        </span>
      )}
      {rightIcon && !loading && (
        <Icon size={sizeKey} testId="button-right-icon">
          {rightIcon}
        </Icon>
      )}
    </button>
  );
});

Button.displayName = "Button";
