"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  Brain,
  BrainCircuit,
  Check,
  ChevronDown,
  Cpu,
  Eye,
  Flame,
  Orbit,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  getModel,
  getModelSubtitle,
  MODELS,
  type ModelId,
} from "@/lib/models";
import { cn } from "@/lib/cn";
import { isCustomModelReady } from "@/lib/custom-model";

const MODEL_ICONS: Record<ModelId, typeof Sparkles> = {
  omnimind: Orbit,
  gemini: Sparkles,
  groq: Zap,
  openrouter: BrainCircuit,
  muse: Flame,
  nemotron: Cpu,
  "nemotron-vl": Eye,
  qwen: Brain,
  custom: SlidersHorizontal,
};

const MODEL_DOTS: Record<ModelId, string> = {
  omnimind: "bg-gradient-to-r from-cyan-500 to-indigo-500",
  gemini: "bg-indigo-500",
  groq: "bg-amber-500",
  openrouter: "bg-emerald-500",
  muse: "bg-gradient-to-r from-orange-500 to-rose-500",
  nemotron: "bg-lime-500",
  "nemotron-vl": "bg-teal-500",
  qwen: "bg-cyan-500",
  custom: "bg-gradient-to-r from-fuchsia-500 to-indigo-500",
};

const MENU_GAP = 8;
const MENU_WIDTH = 292;
const VIEWPORT_MARGIN = 8;

type ModelSelectorProps = {
  value: ModelId;
  onChange: (model: ModelId) => void;
  disabled?: boolean;
  align?: "left" | "right";
  className?: string;
  options?: ModelId[];
  /** Direction the menu opens. Defaults to upward for the composer. */
  placement?: "top" | "bottom";
  /** Opens API-key settings when the BYOK model is picked without setup. */
  onConfigureCustom?: () => void;
};

export function ModelSelector({
  value,
  onChange,
  disabled = false,
  align = "right",
  className,
  options,
  placement = "top",
  onConfigureCustom,
}: ModelSelectorProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const current = getModel(value);
  const CurrentIcon = MODEL_ICONS[value];
  const isOpen = open && !disabled;
  const isFlagship = value === "omnimind";
  const choices = options
    ? MODELS.filter((model) => options.includes(model.id))
    : MODELS;

  /**
   * Position the portaled menu against the trigger. Using a portal keeps the
   * menu above sibling cards and out of any `overflow` clipping context.
   */
  const positionMenu = useCallback(() => {
    const trigger = containerRef.current;
    const menu = menuRef.current;

    if (!trigger || !menu) return;

    const rect = trigger.getBoundingClientRect();
    const width = Math.min(MENU_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2);

    menu.style.width = `${width}px`;
    menu.style.maxHeight = `${window.innerHeight - VIEWPORT_MARGIN * 2}px`;

    const height = menu.offsetHeight;
    const belowTop = rect.bottom + MENU_GAP;
    const aboveTop = rect.top - height - MENU_GAP;
    const fitsBelow = belowTop + height <= window.innerHeight - VIEWPORT_MARGIN;
    const fitsAbove = aboveTop >= VIEWPORT_MARGIN;

    let left = align === "right" ? rect.right - width : rect.left;
    let top: number;

    if (placement === "bottom") {
      top = fitsBelow || !fitsAbove ? belowTop : aboveTop;
    } else {
      top = fitsAbove || !fitsBelow ? aboveTop : belowTop;
    }

    left = Math.min(
      Math.max(VIEWPORT_MARGIN, left),
      window.innerWidth - width - VIEWPORT_MARGIN,
    );
    top = Math.min(
      Math.max(VIEWPORT_MARGIN, top),
      window.innerHeight - height - VIEWPORT_MARGIN,
    );

    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.style.visibility = "visible";
  }, [align, placement]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;

      if (
        containerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }

      setOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!isOpen) return;

    positionMenu();

    const trigger = containerRef.current;
    const observer =
      trigger && typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              // Hidden modes stay mounted, so close the portaled menu when its
              // trigger leaves the view (e.g. after switching workspace modes).
              if (!entries[0]?.isIntersecting) setOpen(false);
            },
            { threshold: 0 },
          )
        : null;

    if (trigger && observer) observer.observe(trigger);

    function handleViewportChange() {
      positionMenu();
    }

    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [isOpen, positionMenu]);

  return (
    <div className={cn("relative", className)} ref={containerRef}>
      <button
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-label={`AI model: ${current.label}`}
        className={cn(
          "flex h-8 max-w-[236px] items-center gap-1.5 rounded-full border border-zinc-200/80 bg-white/70 pl-2.5 pr-2 text-[11.5px] font-semibold text-zinc-600 shadow-sm backdrop-blur transition hover:border-zinc-300 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.08] dark:bg-white/[0.035] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white",
          isFlagship &&
            "border-indigo-200/90 bg-gradient-to-r from-indigo-50/90 via-white/80 to-cyan-50/80 text-zinc-800 dark:border-indigo-400/25 dark:from-indigo-400/[0.1] dark:via-white/[0.03] dark:to-cyan-400/[0.08] dark:text-zinc-100",
          isOpen && "border-indigo-300 text-zinc-900 dark:border-indigo-400/35 dark:text-white",
        )}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
        title={current.label}
        type="button"
      >
        <CurrentIcon
          className="size-3.5 shrink-0 text-indigo-500 dark:text-indigo-400"
          strokeWidth={1.9}
        />
        <span className="truncate">{current.shortLabel}</span>
        <span className="hidden shrink-0 rounded-full bg-zinc-100 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.05em] text-zinc-400 sm:inline dark:bg-white/[0.06] dark:text-zinc-500">
          {current.provider}
        </span>
        <ChevronDown
          className={cn(
            "size-3 shrink-0 text-zinc-400 transition-transform dark:text-zinc-500",
            isOpen && "rotate-180",
          )}
          strokeWidth={2}
        />
      </button>

      {isOpen && typeof document !== "undefined"
        ? createPortal(
            <div
              aria-label="Choose AI model"
              className="fixed z-[100] scroll-smooth overflow-y-auto overscroll-contain rounded-xl border border-zinc-200/80 bg-white/95 p-1 shadow-[0_22px_60px_-24px_rgba(16,24,40,0.45)] backdrop-blur-xl dark:border-white/[0.1] dark:bg-[#14151b]/98 dark:shadow-[0_22px_60px_-24px_rgba(0,0,0,0.95)]"
              ref={menuRef}
              role="listbox"
              style={{ left: 0, top: 0, visibility: "hidden" }}
            >
              <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400 dark:text-zinc-500">
                Choose a model
              </p>
              {choices.map((model) => {
                const Icon = MODEL_ICONS[model.id];
                const selected = model.id === value;
                const configure =
                  model.custom &&
                  !isCustomModelReady() &&
                  Boolean(onConfigureCustom);

                return (
                  <Fragment key={model.id}>
                    {model.custom ? (
                      <div className="mx-1.5 my-1 h-px bg-zinc-100 dark:bg-white/[0.06]" />
                    ) : null}
                    <button
                      aria-selected={selected}
                      className={cn(
                        "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition",
                        selected
                          ? "bg-indigo-50/80 dark:bg-indigo-400/[0.09]"
                          : model.flagship
                            ? "bg-gradient-to-r from-indigo-50/60 via-transparent to-cyan-50/50 hover:from-indigo-50/90 hover:to-cyan-50/70 dark:from-indigo-400/[0.05] dark:via-transparent dark:to-cyan-400/[0.04] dark:hover:from-indigo-400/[0.08] dark:hover:to-cyan-400/[0.06]"
                            : "hover:bg-zinc-50 dark:hover:bg-white/[0.045]",
                      )}
                      onClick={() => {
                        onChange(model.id);
                        setOpen(false);

                        if (configure) onConfigureCustom?.();
                      }}
                      role="option"
                      type="button"
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border",
                          selected
                            ? "border-indigo-200 bg-white text-indigo-500 dark:border-indigo-400/25 dark:bg-white/[0.06] dark:text-indigo-300"
                            : "border-zinc-200/80 bg-zinc-50 text-zinc-500 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400",
                        )}
                      >
                        <Icon className="size-3.5" strokeWidth={1.9} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-semibold leading-tight text-zinc-800 dark:text-zinc-100">
                          {model.shortLabel}
                          {model.badge ? (
                            <span className="rounded-full border border-indigo-200/80 bg-white/80 px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.09em] text-indigo-500 dark:border-indigo-400/25 dark:bg-white/[0.06] dark:text-indigo-300">
                              {model.badge}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-zinc-500 dark:text-zinc-400">
                          <span
                            className={cn(
                              "size-1 rounded-full",
                              MODEL_DOTS[model.id],
                            )}
                          />
                          {getModelSubtitle(model)}
                        </span>
                      </span>
                      {selected ? (
                        <Check
                          className="mt-1 size-3.5 shrink-0 text-indigo-500 dark:text-indigo-400"
                          strokeWidth={2.6}
                        />
                      ) : null}
                    </button>
                  </Fragment>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export function ModelBadge({
  model,
  className,
}: {
  model: ModelId;
  className?: string;
}) {
  const option = getModel(model);

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-zinc-200/80 bg-white/70 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-500 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400",
        className,
      )}
      title={option.label}
    >
      <span className={cn("size-1 rounded-full", MODEL_DOTS[model])} />
      {option.shortLabel}
    </span>
  );
}
