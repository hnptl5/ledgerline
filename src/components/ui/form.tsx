"use client";

import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { Checkbox as RCheckbox, Switch as RSwitch } from "radix-ui";
import { Check, ChevronDown, Minus } from "lucide-react";
import { cn } from "@/lib/cn";

/** Shared look of every text field; for bare inputs that label themselves with aria-label. */
export const control =
  "w-full rounded-md bg-surface-sunken text-fg border border-border-input placeholder:text-subtle " +
  "hover:border-muted transition-colors duration-[var(--ll-duration-fast)] " +
  "disabled:opacity-50 disabled:cursor-not-allowed read-only:bg-surface " +
  "aria-[invalid=true]:border-loss";

type FieldProps = {
  label: string;
  hint?: string;
  error?: string;
  children: (ids: { id: string; describedBy?: string; invalid: boolean }) => ReactNode;
};

/** Label + control + hint/error, wired with aria-describedby. */
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label suppressHydrationWarning htmlFor={id} className="text-xs text-muted">
        {label}
      </label>
      {children({ id, describedBy, invalid: !!error })}
      {hint && !error && (
        <p id={hintId} className="text-xs text-subtle">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} className="text-xs text-loss">
          {error}
        </p>
      )}
    </div>
  );
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string;
  prefix?: string;
  suffix?: string;
};

export function Input({ label, hint, error, prefix, suffix, className, ...rest }: InputProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {({ id, describedBy, invalid }) => (
        <div className="relative flex items-center">
          {prefix && <span className="pointer-events-none absolute left-3 text-subtle num">{prefix}</span>}
          <input suppressHydrationWarning
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            className={cn(control, "h-10 px-3 text-sm", prefix && "pl-7", suffix && "pr-8", className)}
            {...rest}
          />
          {suffix && <span className="pointer-events-none absolute right-3 text-subtle num">{suffix}</span>}
        </div>
      )}
    </Field>
  );
}

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; error?: string };

export function Textarea({ label, hint, error, className, ...rest }: TextareaProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {({ id, describedBy, invalid }) => (
        <textarea suppressHydrationWarning
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className={cn(control, "min-h-24 px-3 py-2 text-sm [field-sizing:content]", className)}
          {...rest}
        />
      )}
    </Field>
  );
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  hint?: string;
  error?: string;
  options: { value: string; label: string }[];
};

/** Native select: best keyboard + mobile behaviour, styled with tokens. */
export function Select({ label, hint, error, options, className, ...rest }: SelectProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {({ id, describedBy, invalid }) => (
        <div className="relative">
          <select suppressHydrationWarning
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            className={cn(control, "h-10 appearance-none pl-3 pr-9 text-sm", className)}
            {...rest}
          >
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-3 size-4 text-muted" />
        </div>
      )}
    </Field>
  );
}

type CheckboxProps = {
  label: string;
  checked?: boolean | "indeterminate";
  defaultChecked?: boolean;
  onCheckedChange?: (v: boolean | "indeterminate") => void;
  disabled?: boolean;
  /** For use inside a <form>: submitted as name=value when checked. */
  name?: string;
  value?: string;
};

export function Checkbox({ label, ...rest }: CheckboxProps) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <RCheckbox.Root
        id={id}
        className={cn(
          "grid size-5 place-items-center rounded-sm border border-border-input bg-surface-sunken",
          "data-[state=checked]:bg-accent data-[state=checked]:border-accent",
          "data-[state=indeterminate]:bg-accent data-[state=indeterminate]:border-accent",
          "disabled:opacity-50",
        )}
        {...rest}
      >
        <RCheckbox.Indicator className="text-on-accent">
          {rest.checked === "indeterminate" ? <Minus className="size-3.5" /> : <Check className="size-3.5" />}
        </RCheckbox.Indicator>
      </RCheckbox.Root>
      <label suppressHydrationWarning htmlFor={id} className="text-sm text-fg select-none">
        {label}
      </label>
    </div>
  );
}

type SwitchProps = {
  label: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (v: boolean) => void;
  disabled?: boolean;
};

export function Switch({ label, ...rest }: SwitchProps) {
  const id = useId();
  return (
    <div className="flex items-center gap-3">
      <RSwitch.Root
        id={id}
        className={cn(
          "relative h-6 w-10 rounded-pill border border-border-input bg-surface-sunken transition-colors",
          "data-[state=checked]:bg-accent data-[state=checked]:border-accent disabled:opacity-50",
        )}
        {...rest}
      >
        <RSwitch.Thumb
          className={cn(
            "block size-4 translate-x-1 rounded-pill bg-muted transition-transform duration-[var(--ll-duration-fast)]",
            "data-[state=checked]:translate-x-5 data-[state=checked]:bg-on-accent",
          )}
        />
      </RSwitch.Root>
      <label suppressHydrationWarning htmlFor={id} className="text-sm text-fg select-none">
        {label}
      </label>
    </div>
  );
}
