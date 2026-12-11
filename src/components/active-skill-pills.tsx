"use client";

import { cn } from "@/lib/cn";
import { getEnabledSkills, useSkills } from "@/lib/skills";

/**
 * Compact pills that show which installed skills are currently shaping the
 * assistant. Clicking any pill opens the Skills & Plugins store.
 */
export function ActiveSkillPills({
  className,
  onOpen,
}: {
  className?: string;
  onOpen: () => void;
}) {
  const skills = useSkills();
  const active = getEnabledSkills(skills);

  if (!active.length) return null;

  const visible = active.slice(0, 4);
  const hidden = active.length - visible.length;

  return (
    <div
      className={cn(
        "no-scrollbar flex min-w-0 items-center gap-1.5 overflow-x-auto",
        className,
      )}
    >
      <button
        className="flex h-6 shrink-0 items-center gap-1 rounded-full border border-indigo-200/80 bg-indigo-50/80 px-2 text-[10.5px] font-semibold text-indigo-700 transition hover:border-indigo-300 hover:bg-indigo-100 dark:border-indigo-400/25 dark:bg-indigo-400/10 dark:text-indigo-300 dark:hover:border-indigo-400/40"
        onClick={onOpen}
        title="Manage Skills & Plugins"
        type="button"
      >
        <span aria-hidden="true">🧩</span>
        Plugins
      </button>
      {visible.map((skill) => (
        <button
          className="flex h-6 max-w-[190px] shrink-0 items-center gap-1 rounded-full border border-zinc-200/80 bg-white/75 px-2 text-[10.5px] font-medium text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
          key={skill.key}
          onClick={onOpen}
          title={skill.description}
          type="button"
        >
          <span aria-hidden="true">{skill.emoji}</span>
          <span className="truncate">{skill.name}</span>
        </button>
      ))}
      {hidden > 0 ? (
        <button
          className="flex h-6 shrink-0 items-center rounded-full border border-zinc-200/80 bg-white/75 px-2 text-[10.5px] font-semibold text-zinc-500 transition hover:text-zinc-900 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:text-white"
          onClick={onOpen}
          title={`${hidden} more active skill${hidden === 1 ? "" : "s"}`}
          type="button"
        >
          +{hidden}
        </button>
      ) : null}
    </div>
  );
}