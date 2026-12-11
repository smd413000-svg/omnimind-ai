"use client";

import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  function toggleTheme() {
    const root = document.documentElement;
    const isDark = !root.classList.contains("dark");

    root.classList.toggle("dark", isDark);
    root.style.colorScheme = isDark ? "dark" : "light";

    try {
      window.localStorage.setItem("hookcraft-theme", isDark ? "dark" : "light");
    } catch {
      // The theme still works when storage is unavailable.
    }
  }

  return (
    <button
      aria-label="Toggle dark mode"
      className="group relative flex size-9 items-center justify-center rounded-full border border-zinc-200/80 bg-white/70 text-zinc-500 shadow-sm backdrop-blur transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:border-white/20 dark:hover:text-white"
      onClick={toggleTheme}
      title="Toggle dark mode"
      type="button"
    >
      <Moon
        className="size-[16px] transition-transform group-hover:-rotate-12 dark:hidden"
        strokeWidth={1.8}
      />
      <Sun
        className="hidden size-[16px] transition-transform group-hover:rotate-12 dark:block"
        strokeWidth={1.8}
      />
    </button>
  );
}
