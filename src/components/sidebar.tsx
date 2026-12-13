"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Clapperboard,
  Crown,
  Gauge,
  ImageIcon,
  KeyRound,
  MessageSquare,
  MessagesSquare,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Scale,
  Sparkles,
  Swords,
  Trash2,
  Users,
  WandSparkles,
  X,
} from "lucide-react";
import type { Chat } from "@/lib/chat";
import { cn } from "@/lib/cn";
import { usePro } from "@/lib/pro";
import { countActiveSkills, useSkills } from "@/lib/skills";
import { useDailyUsage } from "@/lib/usage";
import { BrandMark } from "./brand-icons";
import { ThemeToggle } from "./theme-toggle";

export type WorkspaceMode =
  | "assistant"
  | "battle"
  | "social"
  | "image"
  | "video"
  | "voice"
  | "team"
  | "boardroom";

type SidebarProps = {
  mode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
  chats: Chat[];
  activeChatId: string | null;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onRenameChat: (id: string, title: string) => void;
  onDeleteChat: (id: string) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenSettings: () => void;
  onOpenPricing: () => void;
  onOpenSkills: () => void;
};

const USAGE_ROWS = [
  { kind: "chat", label: "Chats" },
  { kind: "image", label: "Images" },
  { kind: "video", label: "Videos" },
  { kind: "voice", label: "Voices" },
] as const;

function ModeButton({
  active,
  collapsed,
  icon: Icon,
  label,
  badge,
  onClick,
}: {
  active: boolean;
  collapsed: boolean;
  icon: typeof Sparkles;
  label: string;
  badge?: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        "relative flex h-9 items-center gap-2 rounded-lg text-[12.5px] font-semibold transition",
        collapsed ? "justify-center px-0" : "justify-start px-2.5",
        active
          ? "bg-white text-zinc-900 shadow-sm dark:bg-white/[0.1] dark:text-white"
          : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white",
      )}
      onClick={onClick}
      title={badge ? `${label} (${badge})` : label}
      type="button"
    >
      <Icon className="size-4 shrink-0" strokeWidth={1.9} />
      {collapsed ? null : (
        <>
          <span className="truncate">{label}</span>
          {badge ? (
            <span className="ml-auto shrink-0 rounded-full border border-cyan-200/80 bg-gradient-to-r from-cyan-50 to-indigo-50 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-cyan-700 dark:border-cyan-400/25 dark:from-cyan-400/10 dark:to-indigo-400/10 dark:text-cyan-300">
              {badge}
            </span>
          ) : null}
        </>
      )}
      {collapsed && badge ? (
        <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-gradient-to-r from-cyan-400 to-indigo-500 shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
      ) : null}
    </button>
  );
}

export function Sidebar({
  mode,
  onModeChange,
  chats,
  activeChatId,
  onNewChat,
  onSelectChat,
  onRenameChat,
  onDeleteChat,
  collapsed,
  onToggleCollapsed,
  mobileOpen,
  onCloseMobile,
  onOpenSettings,
  onOpenPricing,
  onOpenSkills,
}: SidebarProps) {
  const usage = useDailyUsage();
  const pro = usePro();
  const skills = useSkills();
  const activeSkillCount = countActiveSkills(skills);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const renameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId) {
      renameRef.current?.select();
    }
  }, [editingId]);

  function startRename(chat: Chat) {
    setEditingId(chat.id);
    setTitleDraft(chat.title);
  }

  function commitRename() {
    if (!editingId) return;

    const nextTitle = titleDraft.trim();
    if (nextTitle) onRenameChat(editingId, nextTitle);

    setEditingId(null);
  }

  return (
    <aside
      aria-label="Workspace navigation"
      className={cn(
        "fixed inset-y-0 left-0 z-50 flex h-dvh w-[284px] flex-col overflow-hidden border-r border-zinc-200/70 bg-[#fbfbf9] text-zinc-900 transition-[transform,width] duration-300 dark:border-white/[0.07] dark:bg-[#0b0c10] dark:text-zinc-100",
        "lg:static lg:z-auto lg:translate-x-0",
        mobileOpen ? "translate-x-0" : "-translate-x-full",
        collapsed ? "lg:w-[84px]" : "lg:w-[284px]",
      )}
    >
      <div
        className={cn(
          "flex shrink-0 items-center gap-2.5 px-3.5 pb-3 pt-4",
          collapsed && "lg:justify-center lg:px-2",
        )}
      >
        <BrandMark className="size-8 shrink-0 shadow-[0_6px_18px_-8px_rgba(99,102,241,0.75)]" />
        {collapsed ? null : (
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[16px] font-semibold tracking-[-0.035em]">
                OmniMind
              </span>
              <span className="rounded-[5px] border border-indigo-200/80 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.09em] text-indigo-600 dark:border-indigo-400/20 dark:bg-indigo-400/10 dark:text-indigo-300">
                AI
              </span>
              {pro.active ? (
                <span
                  className="flex items-center gap-1 rounded-[5px] border border-amber-300/70 bg-gradient-to-r from-amber-100 via-yellow-50 to-amber-100 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.09em] text-amber-700 shadow-[0_0_12px_-4px_rgba(251,191,36,0.8)] dark:border-amber-400/35 dark:from-amber-400/20 dark:via-amber-300/10 dark:to-amber-400/20 dark:text-amber-200"
                  title="OmniMind Pro — lifetime access active"
                >
                  <span aria-hidden="true">👑</span>
                  PRO
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
              All-in-One AI Workspace
            </p>
          </div>
        )}
        <button
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="hidden size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200/70 bg-white/70 text-zinc-500 transition hover:border-zinc-300 hover:text-zinc-900 lg:flex dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:border-white/[0.16] dark:hover:text-white"
          onClick={onToggleCollapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          type="button"
        >
          {collapsed ? (
            <PanelLeftOpen className="size-4" strokeWidth={1.9} />
          ) : (
            <PanelLeftClose className="size-4" strokeWidth={1.9} />
          )}
        </button>
        <button
          aria-label="Close navigation"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200/70 bg-white/70 text-zinc-500 transition hover:text-zinc-900 lg:hidden dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:text-white"
          onClick={onCloseMobile}
          type="button"
        >
          <X className="size-4" strokeWidth={1.9} />
        </button>
      </div>

      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
        <div className={cn("px-3 pb-2", collapsed && "lg:px-2")}>
        <button
          className={cn(
            "flex h-10 w-full items-center gap-2 rounded-xl bg-zinc-950 px-3 text-[13px] font-semibold text-white shadow-[0_10px_24px_-14px_rgba(24,24,27,0.8)] transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200",
            collapsed && "lg:justify-center lg:px-0",
          )}
          onClick={onNewChat}
          title="New chat (Ctrl+K)"
          type="button"
        >
          <Plus className="size-4 shrink-0" strokeWidth={2.4} />
          {collapsed ? null : (
            <>
              <span>New chat</span>
              <span className="ml-auto hidden rounded-md border border-white/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white/60 lg:inline dark:border-zinc-950/15 dark:text-zinc-950/50">
                Ctrl K
              </span>
            </>
          )}
        </button>
      </div>

      <div className={cn("px-3 pb-3", collapsed && "lg:px-2")}>
        {collapsed ? null : (
          <p className="px-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
            Workspace
          </p>
        )}
        <div className="flex flex-col gap-1 rounded-xl border border-zinc-200/70 bg-white/60 p-1 dark:border-white/[0.07] dark:bg-white/[0.03]">
          <ModeButton
            active={mode === "assistant"}
            collapsed={collapsed}
            icon={Sparkles}
            label="AI Assistant"
            onClick={() => onModeChange("assistant")}
          />
          <ModeButton
            active={mode === "battle"}
            badge="Hot"
            collapsed={collapsed}
            icon={Swords}
            label="Battle Arena"
            onClick={() => onModeChange("battle")}
          />
          <ModeButton
            active={mode === "social"}
            collapsed={collapsed}
            icon={WandSparkles}
            label="Social Studio"
            onClick={() => onModeChange("social")}
          />
          <ModeButton
            active={mode === "image"}
            collapsed={collapsed}
            icon={ImageIcon}
            label="Image Studio"
            onClick={() => onModeChange("image")}
          />
          <ModeButton
            active={mode === "video"}
            badge="New"
            collapsed={collapsed}
            icon={Clapperboard}
            label="Video Studio"
            onClick={() => onModeChange("video")}
          />
          <ModeButton
            active={mode === "voice"}
            badge="Pro"
            collapsed={collapsed}
            icon={Mic}
            label="Voice Studio"
            onClick={() => onModeChange("voice")}
          />
          <ModeButton
            active={mode === "team"}
            badge="Agentic"
            collapsed={collapsed}
            icon={Users}
            label="AI Team"
            onClick={() => onModeChange("team")}
          />
          <ModeButton
            active={mode === "boardroom"}
            badge="New"
            collapsed={collapsed}
            icon={Scale}
            label="AI Boardroom"
            onClick={() => onModeChange("boardroom")}
          />
        </div>
      </div>

      <div
        className={cn(
          "flex flex-col px-2",
          collapsed && "lg:hidden",
        )}
      >
        <div className="flex items-center justify-between px-2 pb-1.5">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
            Recent chats
          </span>
          {chats.length > 0 ? (
            <span className="rounded-full border border-zinc-200/70 bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-400 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-500">
              {chats.length}
            </span>
          ) : null}
        </div>

        <div className="pb-2">
          {chats.length === 0 ? (
            <p className="px-2 py-3 text-[12px] leading-relaxed text-zinc-400 dark:text-zinc-500">
              No chats yet. Ask anything to start one.
            </p>
          ) : (
            <ul className="space-y-0.5">
              {chats.map((chat) => {
                const active = chat.id === activeChatId;
                const editing = editingId === chat.id;

                return (
                  <li className="group relative" key={chat.id}>
                    {editing ? (
                      <div className="flex h-9 items-center gap-2 rounded-lg border border-indigo-300 bg-white px-2.5 dark:border-indigo-400/40 dark:bg-white/[0.06]">
                        <MessageSquare
                          className="size-3.5 shrink-0 text-indigo-500 dark:text-indigo-400"
                          strokeWidth={1.9}
                        />
                        <input
                          aria-label="Chat title"
                          className="min-w-0 flex-1 bg-transparent text-[12.5px] font-medium text-zinc-900 outline-none dark:text-white"
                          onBlur={commitRename}
                          onChange={(event) => setTitleDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              commitRename();
                            }
                            if (event.key === "Escape") {
                              event.preventDefault();
                              setEditingId(null);
                            }
                          }}
                          ref={renameRef}
                          value={titleDraft}
                        />
                      </div>
                    ) : (
                      <button
                        className={cn(
                          "flex h-9 w-full items-center gap-2 rounded-lg border px-2.5 pr-16 text-left transition",
                          active
                            ? "border-zinc-200/80 bg-white text-zinc-900 shadow-sm dark:border-white/[0.09] dark:bg-white/[0.07] dark:text-white"
                            : "border-transparent text-zinc-600 hover:border-zinc-200/70 hover:bg-white/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:border-white/[0.07] dark:hover:bg-white/[0.04] dark:hover:text-white",
                        )}
                        onClick={() => onSelectChat(chat.id)}
                        type="button"
                      >
                        <MessageSquare
                          className={cn(
                            "size-3.5 shrink-0",
                            active
                              ? "text-indigo-500 dark:text-indigo-400"
                              : "text-zinc-400 dark:text-zinc-500",
                          )}
                          strokeWidth={1.9}
                        />
                        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">
                          {chat.title}
                        </span>
                      </button>
                    )}

                    {editing ? null : (
                      <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
                        <button
                          aria-label={`Rename chat: ${chat.title}`}
                          className="flex size-6 items-center justify-center rounded-md text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-500 dark:hover:bg-white/[0.08] dark:hover:text-white"
                          onClick={() => startRename(chat)}
                          title="Rename chat"
                          type="button"
                        >
                          <Pencil className="size-3" strokeWidth={1.9} />
                        </button>
                        <button
                          aria-label={`Delete chat: ${chat.title}`}
                          className="flex size-6 items-center justify-center rounded-md text-zinc-400 transition hover:bg-red-50 hover:text-red-500 dark:text-zinc-500 dark:hover:bg-red-400/10 dark:hover:text-red-400"
                          onClick={() => onDeleteChat(chat.id)}
                          title="Delete chat"
                          type="button"
                        >
                          <Trash2 className="size-3" strokeWidth={1.9} />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      </div>

      <div
        className={cn(
          "max-h-[calc(100dvh-5rem)] shrink-0 overflow-y-auto border-t border-zinc-200/70 p-3 dark:border-white/[0.07]",
          collapsed && "lg:px-2",
        )}
      >
        {collapsed ? (
          <div className="mb-2 hidden flex-col items-center gap-1 lg:flex">
            <button
              aria-label="Daily usage and plans"
              className="flex size-9 items-center justify-center rounded-lg text-zinc-500 transition hover:bg-white hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
              onClick={onOpenPricing}
              title={
                pro.active
                  ? "OmniMind Pro — unlimited access active"
                  : usage.unlimited
                    ? "BYOK Unlimited active"
                    : `${usage.remaining.chat}/${usage.limits.chat} free chats left today`
              }
              type="button"
            >
              <Gauge className="size-4" strokeWidth={1.9} />
            </button>
          </div>
        ) : (
          <div className="mb-2.5 rounded-xl border border-zinc-200/70 bg-white/70 px-2.5 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.03]">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-zinc-400 dark:text-zinc-500">
                <Gauge className="size-3" strokeWidth={2.1} />
                {pro.active
                  ? "PRO Unlimited"
                  : usage.unlimited
                    ? "BYOK Unlimited"
                    : "Free daily credits"}
              </span>
              {usage.unlimited ? (
                <span
                  className={cn(
                    "rounded-full border px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.08em]",
                    pro.active
                      ? "border-amber-300/70 bg-amber-50 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-200"
                      : "border-emerald-200/80 bg-emerald-50 text-emerald-600 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300",
                  )}
                >
                  {pro.active ? "PRO" : "Active"}
                </span>
              ) : null}
            </div>

            {usage.unlimited ? (
              <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                {pro.active
                  ? "Lifetime Pro access — every daily limit is unlocked."
                  : "Your own API keys unlock unlimited chats, images, videos, and voices."}
              </p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {USAGE_ROWS.map(({ kind, label }) => {
                  const remaining = usage.remaining[kind];
                  const limit = usage.limits[kind];
                  const empty = remaining <= 0;

                  return (
                    <div key={kind}>
                      <div className="flex items-baseline justify-between gap-2 text-[10.5px]">
                        <span className="font-medium text-zinc-500 dark:text-zinc-400">
                          {label}
                        </span>
                        <span
                          className={cn(
                            "font-mono text-[10px] font-semibold",
                            empty
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-zinc-600 dark:text-zinc-300",
                          )}
                        >
                          {remaining}/{limit}
                        </span>
                      </div>
                      <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-zinc-200/70 dark:bg-white/[0.08]">
                        <div
                          className={cn(
                            "h-full rounded-full transition-[width] duration-300",
                            empty
                              ? "bg-amber-400"
                              : "bg-gradient-to-r from-cyan-500 to-indigo-500",
                          )}
                          style={{ width: `${(remaining / limit) * 100}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                <p className="pt-0.5 text-[9.5px] text-zinc-400 dark:text-zinc-500">
                  Resets every 24 hours
                </p>
              </div>
            )}
          </div>
        )}

        <button
          className={cn(
            "relative mb-1.5 flex h-9 w-full items-center gap-1.5 rounded-lg border px-2 text-[11.5px] font-semibold transition",
            activeSkillCount > 0
              ? "border-violet-300/70 bg-gradient-to-r from-violet-50 via-white to-indigo-50 text-violet-700 hover:border-violet-400/80 dark:border-violet-400/25 dark:from-violet-400/[0.1] dark:via-white/[0.02] dark:to-indigo-400/[0.08] dark:text-violet-200 dark:hover:border-violet-400/45"
              : "border-zinc-200/70 bg-white/70 text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white",
            collapsed ? "lg:justify-center lg:px-0" : "justify-start",
          )}
          onClick={onOpenSkills}
          title={
            activeSkillCount > 0
              ? `${activeSkillCount} active skill${activeSkillCount === 1 ? "" : "s"} — manage Skills & Plugins`
              : "Open Skills & Plugins"
          }
          type="button"
        >
          <span aria-hidden="true" className="shrink-0 text-[14px] leading-none">
            🧩
          </span>
          {collapsed ? null : (
            <>
              <span>Plugins</span>
              <span
                className={cn(
                  "ml-auto shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em]",
                  activeSkillCount > 0
                    ? "border-violet-300/70 bg-violet-50 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/10 dark:text-violet-300"
                    : "border-zinc-200/80 bg-white text-zinc-400 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-zinc-500",
                )}
              >
                {activeSkillCount} Active
              </span>
            </>
          )}
          {collapsed && activeSkillCount > 0 ? (
            <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-violet-500 shadow-[0_0_8px_rgba(139,92,246,0.9)]" />
          ) : null}
        </button>

        <div className={cn("mb-3 flex gap-1.5", collapsed && "lg:flex-col")}>
          <button
            className={cn(
              "flex h-9 flex-1 items-center gap-1.5 rounded-lg border border-zinc-200/70 bg-white/70 px-2 text-[11.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white",
              collapsed ? "lg:justify-center lg:px-0" : "justify-center",
            )}
            onClick={onOpenSettings}
            title="Settings / API keys"
            type="button"
          >
            <KeyRound className="size-3.5 shrink-0" strokeWidth={1.9} />
            {collapsed ? null : <span>Settings</span>}
          </button>
          <button
            className={cn(
              "group flex h-9 flex-1 items-center gap-1.5 rounded-lg border px-2 text-[11.5px] font-semibold transition",
              pro.active
                ? "border-amber-300/70 bg-gradient-to-r from-amber-50 via-white to-yellow-50 text-amber-700 hover:border-amber-400/80 dark:border-amber-400/25 dark:from-amber-400/[0.12] dark:via-white/[0.02] dark:to-yellow-400/[0.08] dark:text-amber-200 dark:hover:border-amber-400/45"
                : "border-indigo-200/80 bg-gradient-to-r from-indigo-50 via-white to-cyan-50/70 text-indigo-700 hover:border-indigo-300 hover:from-indigo-100 hover:to-cyan-50 dark:border-indigo-400/25 dark:from-indigo-400/[0.1] dark:via-white/[0.02] dark:to-cyan-400/[0.07] dark:text-indigo-200 dark:hover:border-indigo-400/40",
              collapsed ? "lg:justify-center lg:px-0" : "justify-center",
            )}
            onClick={onOpenPricing}
            title={pro.active ? "OmniMind Pro is active" : "Upgrade to Pro"}
            type="button"
          >
            <Crown className="size-3.5 shrink-0" strokeWidth={1.9} />
            {collapsed ? null : pro.active ? (
              <span>Pro active</span>
            ) : (
              <>
                <span>Upgrade</span>
                <ArrowUpRight
                  className="size-3 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  strokeWidth={2.2}
                />
              </>
            )}
          </button>
        </div>

        <div
          className={cn(
            "flex items-center gap-2.5",
            collapsed && "lg:flex-col lg:gap-2",
          )}
        >
          <ThemeToggle />
          {collapsed ? null : (
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-zinc-700 dark:text-zinc-200">
                Appearance
              </p>
              <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                Toggle dark mode
              </p>
            </div>
          )}
        </div>
        {collapsed ? null : (
          <p className="mt-3 flex items-center gap-1.5 px-0.5 text-[10.5px] text-zinc-400 dark:text-zinc-500">
            <MessagesSquare className="size-3" strokeWidth={1.8} />
            Chats and drafts stay on this device.
          </p>
        )}
      </div>
    </aside>
  );
}
