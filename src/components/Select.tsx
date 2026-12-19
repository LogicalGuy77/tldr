"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SelectProps<T extends string> {
  label: string;
  /** Keep the label for screen readers only. */
  hideLabel?: boolean;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}

/** Dropdown drawn in the site's style. Native option lists cannot be styled. */
export function Select<T extends string>({
  label,
  hideLabel = false,
  value,
  options,
  onChange,
  className = "",
}: SelectProps<T>) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  useEffect(() => {
    if (!open) return;
    function closeOnOutsidePress(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOnOutsidePress);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsidePress);
  }, [open]);

  function openList() {
    setActiveIndex(selectedIndex);
    setOpen(true);
  }

  function choose(index: number) {
    onChange(options[index].value);
    setOpen(false);
    buttonRef.current?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        openList();
      }
      return;
    }
    const last = options.length - 1;
    switch (e.key) {
      case "ArrowDown":
        setActiveIndex((i) => Math.min(last, i + 1));
        break;
      case "ArrowUp":
        setActiveIndex((i) => Math.max(0, i - 1));
        break;
      case "Home":
        setActiveIndex(0);
        break;
      case "End":
        setActiveIndex(last);
        break;
      case "Enter":
      case " ":
        choose(activeIndex);
        break;
      case "Escape":
        setOpen(false);
        break;
      case "Tab":
        setOpen(false);
        return;
      default:
        return;
    }
    e.preventDefault();
  }

  return (
    <div ref={rootRef} className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <span
        id={`${id}-label`}
        className={hideLabel ? "sr-only" : "text-xs text-soft"}
      >
        {label}
      </span>
      <div className="relative">
        <button
          ref={buttonRef}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-labelledby={`${id}-label ${id}-value`}
          aria-activedescendant={open ? `${id}-${activeIndex}` : undefined}
          onClick={() => (open ? setOpen(false) : openList())}
          onKeyDown={handleKeyDown}
          className={`flex w-full items-center justify-between gap-2 border border-ink px-2.5 py-2 text-left text-xs text-ink transition hover:bg-sun ${
            open ? "bg-sun" : "bg-paper"
          }`}
        >
          <span id={`${id}-value`} className="truncate">
            {options[selectedIndex]?.label}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>

        {open && (
          <ul
            id={`${id}-list`}
            role="listbox"
            aria-labelledby={`${id}-label`}
            className="absolute left-0 top-full z-40 mt-1.5 w-full border-2 border-ink bg-card text-xs text-ink shadow-hard sm:w-max sm:min-w-full"
          >
            {options.map((option, index) => (
              <li
                key={option.value}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === selectedIndex}
                onPointerMove={() => setActiveIndex(index)}
                onClick={() => choose(index)}
                className={`flex cursor-pointer items-center gap-2 px-2.5 py-2 ${
                  index === activeIndex ? "bg-sun" : ""
                } ${index === selectedIndex ? "font-bold" : ""}`}
              >
                <Check
                  className={`h-3.5 w-3.5 shrink-0 text-berry ${
                    index === selectedIndex ? "" : "invisible"
                  }`}
                />
                {option.label}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
