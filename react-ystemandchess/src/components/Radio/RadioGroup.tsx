import { forwardRef, useId, useMemo } from "react";
import type { ChangeEventHandler, FieldsetHTMLAttributes, ReactNode } from "react";
import { cn } from "../../core/utils/cn";
import { ErrorIcon, messageText, RadioGroupContext, shown } from "./Radio";
import type { RadioProps, RadioSize } from "./Radio";

// The question above the options, in the same style as Input's Label. It can't
// be a Label because a <label> is for one field, and this names the whole
// group.
const legendText: Record<RadioSize, string> = {
  sm: "text-sm",
  md: "text-sm",
  lg: "text-base",
};

// onChange, defaultValue and name are for the radios and not the <fieldset>.
export interface RadioGroupProps
  extends Omit<FieldsetHTMLAttributes<HTMLFieldSetElement>, "onChange" | "defaultValue" | "name" | "role"> {
  // The question. Screen readers read it out with the options. Without one,
  // give the group an aria-label.
  legend?: ReactNode;
  // The name every radio shares. That's what makes them a group for the browser
  // (one pick, arrow keys), so there's always one. Set it when a form sends the
  // answer.
  name?: string;
  // Controlled: the value of the radio that's picked, or null for none. Use it
  // with onChange.
  value?: string | null;
  // Uncontrolled: the one that's picked at the start, and after a form reset.
  defaultValue?: string | null;
  // Runs when a radio is picked. event.target.value is its value.
  onChange?: ChangeEventHandler<HTMLInputElement>;
  // For every radio in the group. A Radio can still set its own.
  variant?: RadioProps["variant"];
  size?: RadioSize | null;
  // Adds a * after the question and makes the form ask for an answer.
  required?: boolean;
  // Red edges and aria-invalid on the group. On by itself when there's
  // errorText.
  invalid?: boolean;
  // A hint under the options, read out with the question. Hidden while there's
  // an error.
  helperText?: ReactNode;
  // What's wrong, under the options. Read out with the question and announced
  // when it shows up.
  errorText?: ReactNode;
  // The Radios. className goes on the <fieldset>.
  children?: ReactNode;
}

export const RadioGroup = forwardRef<HTMLFieldSetElement, RadioGroupProps>(function RadioGroup(
  {
    legend,
    name,
    value,
    defaultValue,
    onChange,
    variant,
    size,
    required = false,
    invalid = false,
    disabled = false,
    helperText,
    errorText,
    className,
    id,
    children,
    "aria-describedby": ariaDescribedBy,
    "aria-invalid": ariaInvalid,
    ...rest
  },
  ref
) {
  const generatedId = useId();
  const groupId = id ?? `radio-group${generatedId.replace(/:/g, "-")}`;
  const groupName = name ?? groupId;
  const helperId = `${groupId}-helper`;
  const errorId = `${groupId}-error`;
  const sizeKey: RadioSize = size ?? "md";

  const hasError = shown(errorText);
  const isInvalid = invalid || hasError;
  const showHelper = shown(helperText) && !hasError;
  const describedBy = [ariaDescribedBy, showHelper && helperId, hasError && errorId].filter(Boolean).join(" ");

  const context = useMemo(
    () => ({
      name: groupName,
      value,
      defaultValue,
      onChange,
      variant,
      size,
      disabled,
      required,
      invalid: isInvalid,
    }),
    [groupName, value, defaultValue, onChange, variant, size, disabled, required, isInvalid]
  );

  return (
    // radiogroup instead of a fieldset's own "group" role, because only
    // radiogroup can be required or invalid. min-w-0 because a fieldset won't
    // get narrower than its longest option, so long ones would run off a phone.
    <fieldset
      ref={ref}
      id={groupId}
      role="radiogroup"
      disabled={disabled}
      aria-required={required || undefined}
      aria-invalid={isInvalid ? true : ariaInvalid}
      aria-describedby={describedBy || undefined}
      className={cn("w-full min-w-0", className)}
      {...rest}
    >
      {shown(legend) && (
        <legend
          className={cn(
            "mb-2 max-w-full break-words font-bold text-dark",
            legendText[sizeKey],
            disabled && "opacity-50"
          )}
        >
          {legend}
          {required && (
            <>
              {/* Keeps the * on the same line as the last word. */}
              {"\u00A0"}
              <span data-testid="legend-required" aria-hidden="true">
                *
              </span>
            </>
          )}
        </legend>
      )}
      <div data-testid="radio-options" className="flex flex-col gap-2">
        <RadioGroupContext.Provider value={context}>{children}</RadioGroupContext.Provider>
      </div>
      {showHelper && (
        <p id={helperId} className={cn("mt-2 break-words text-gray", messageText[sizeKey])}>
          {helperText}
        </p>
      )}
      {/* Always on the page, so screen readers notice the error when it's
          filled in. Empty, it takes no space. */}
      <p
        id={errorId}
        data-testid="radio-group-error"
        aria-live="polite"
        className={cn("flex items-start gap-1.5 text-dark", messageText[sizeKey], hasError && "mt-2")}
      >
        {hasError && (
          <>
            <ErrorIcon />
            <span className="min-w-0 break-words">{errorText}</span>
          </>
        )}
      </p>
    </fieldset>
  );
});

RadioGroup.displayName = "RadioGroup";
