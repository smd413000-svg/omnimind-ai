"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  Check,
  FileText,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import {
  BUILTIN_SKILLS,
  addCustomSkill,
  countActiveSkills,
  deleteCustomSkill,
  skillDraftsFromFile,
  toggleBuiltinSkill,
  toggleCustomSkill,
  useSkills,
  type BuiltinSkillId,
} from "@/lib/skills";
import {
  MAX_CUSTOM_SKILLS,
  MAX_SKILL_DESCRIPTION,
  MAX_SKILL_FILE_BYTES,
  MAX_SKILL_INSTRUCTIONS,
  MAX_SKILL_NAME,
} from "@/lib/skill-limits";
import { Modal } from "./modal";

type SkillsModalProps = {
  open: boolean;
  onClose: () => void;
};

type Tab = "builtin" | "custom";

function Switch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <button
      aria-checked={checked}
      aria-label={label}
      className={cn(
        "relative h-5 w-9 shrink-0 rounded-full border transition-colors",
        checked
          ? "border-emerald-500/70 bg-emerald-500"
          : "border-zinc-300 bg-zinc-200 dark:border-white/15 dark:bg-white/[0.12]",
      )}
      onClick={onChange}
      role="switch"
      type="button"
    >
      <span
        className={cn(
          "absolute top-0.5 size-3.5 rounded-full bg-white shadow-sm transition-transform",
          checked ? "translate-x-[18px]" : "translate-x-0.5",
        )}
      />
    </button>
  );
}

export function SkillsModal({ open, onClose }: SkillsModalProps) {
  const skills = useSkills();
  const activeCount = countActiveSkills(skills);
  const [tab, setTab] = useState<Tab>("builtin");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fileBusy, setFileBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function switchTab(next: Tab) {
    setTab(next);
    setError(null);
    setNotice(null);
  }

  function toggleBuiltin(id: BuiltinSkillId) {
    toggleBuiltinSkill(id);
    setError(null);
    setNotice(null);
  }

  function submitCustom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const result = addCustomSkill({ name, description, instructions });

    if (!result.ok) {
      setError(result.error);
      setNotice(null);
      return;
    }

    setName("");
    setDescription("");
    setInstructions("");
    setError(null);
    setNotice(`“${result.skill.name}” is installed and active.`);
  }

  async function importFiles(fileList: FileList | null) {
    const files = fileList ? Array.from(fileList) : [];

    if (!files.length) return;

    setFileBusy(true);
    setError(null);
    setNotice(null);

    let added = 0;
    const failures: string[] = [];

    for (const file of files) {
      if (!/\.(md|txt|json)$/i.test(file.name)) {
        failures.push(`${file.name}: use a .md, .txt, or .json file.`);
        continue;
      }

      if (file.size > MAX_SKILL_FILE_BYTES) {
        failures.push(`${file.name}: file is too large.`);
        continue;
      }

      try {
        const text = await file.text();
        const drafts = skillDraftsFromFile(file.name, text);

        for (const draft of drafts) {
          const result = addCustomSkill(draft);

          if (result.ok) {
            added += 1;
          } else {
            failures.push(`${file.name}: ${result.error}`);
            break;
          }
        }
      } catch (caught) {
        failures.push(
          caught instanceof Error ? caught.message : `${file.name}: import failed.`,
        );
      }
    }

    setFileBusy(false);

    if (added > 0) {
      setNotice(`Installed ${added} skill${added === 1 ? "" : "s"}.`);
    }

    if (failures.length > 0) {
      setError(failures.slice(0, 2).join(" "));
    }
  }

  return (
    <Modal
      className="sm:max-w-[760px]"
      description="Install built-in plugins or add your own skill files. Everything runs in your browser and is injected into the AI's system context only when enabled."
      onClose={onClose}
      open={open}
      title="🧩 Skills & Plugins Store"
    >
      <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg border text-[15px]",
              activeCount > 0
                ? "border-emerald-300/70 bg-emerald-50 dark:border-emerald-400/25 dark:bg-emerald-400/10"
                : "border-zinc-200/80 bg-white dark:border-white/[0.08] dark:bg-white/[0.04]",
            )}
          >
            🧩
          </span>
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold text-zinc-800 dark:text-zinc-100">
              {activeCount > 0
                ? `${activeCount} plugin${activeCount === 1 ? "" : "s"} active`
                : "No plugins active yet"}
            </p>
            <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              Active skills shape every chat and AI Team run.
            </p>
          </div>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.09em]",
            activeCount > 0
              ? "border-emerald-300/70 bg-emerald-50 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              : "border-zinc-200/80 bg-white text-zinc-500 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-zinc-400",
          )}
        >
          {activeCount} Active
        </span>
      </div>

      <div
        aria-label="Plugin tabs"
        className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-zinc-200/80 bg-zinc-100/70 p-1 dark:border-white/[0.08] dark:bg-white/[0.03]"
        role="tablist"
      >
        <button
          aria-selected={tab === "builtin"}
          className={cn(
            "flex h-9 items-center justify-center gap-1.5 rounded-lg text-[12px] font-semibold transition",
            tab === "builtin"
              ? "bg-white text-zinc-900 shadow-sm dark:bg-white/[0.12] dark:text-white"
              : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white",
          )}
          onClick={() => switchTab("builtin")}
          role="tab"
          type="button"
        >
          Built-in Plugins
          <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300">
            {BUILTIN_SKILLS.length}
          </span>
        </button>
        <button
          aria-selected={tab === "custom"}
          className={cn(
            "flex h-9 items-center justify-center gap-1.5 rounded-lg text-[12px] font-semibold transition",
            tab === "custom"
              ? "bg-white text-zinc-900 shadow-sm dark:bg-white/[0.12] dark:text-white"
              : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white",
          )}
          onClick={() => switchTab("custom")}
          role="tab"
          type="button"
        >
          Custom Skills
          <span className="rounded-full bg-zinc-200 px-1.5 py-0.5 text-[9px] font-bold text-zinc-600 dark:bg-white/[0.1] dark:text-zinc-300">
            {skills.custom.length}
          </span>
        </button>
      </div>

      {tab === "builtin" ? (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {BUILTIN_SKILLS.map((skill) => {
            const enabled = skills.builtins.includes(skill.id);

            return (
              <div
                className={cn(
                  "flex flex-col rounded-xl border p-3 transition",
                  enabled
                    ? "border-emerald-300/70 bg-emerald-50/50 dark:border-emerald-400/25 dark:bg-emerald-400/[0.06]"
                    : "border-zinc-200/80 bg-white/70 dark:border-white/[0.08] dark:bg-white/[0.025]",
                )}
                key={skill.id}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-lg border text-[18px]",
                      enabled
                        ? "border-emerald-200/80 bg-white dark:border-emerald-400/25 dark:bg-white/[0.06]"
                        : "border-zinc-200/80 bg-zinc-50 dark:border-white/[0.08] dark:bg-white/[0.04]",
                    )}
                  >
                    {skill.emoji}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-semibold text-zinc-800 dark:text-zinc-100">
                      {skill.name}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                      {skill.description}
                    </p>
                  </div>
                  <Switch
                    checked={enabled}
                    label={`${enabled ? "Disable" : "Enable"} ${skill.name}`}
                    onChange={() => toggleBuiltin(skill.id)}
                  />
                </div>
                <span
                  className={cn(
                    "mt-2.5 inline-flex w-fit items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em]",
                    enabled
                      ? "border-emerald-300/70 bg-emerald-50 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                      : "border-zinc-200/80 bg-white text-zinc-400 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-500",
                  )}
                >
                  {enabled ? (
                    <>
                      <Check className="size-2.5" strokeWidth={3} />
                      Active
                    </>
                  ) : (
                    "Off"
                  )}
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-dashed border-indigo-300/70 bg-indigo-50/40 p-3.5 dark:border-indigo-400/25 dark:bg-indigo-400/[0.05]">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-[12.5px] font-semibold text-zinc-800 dark:text-zinc-100">
                  Upload a skill file
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  .md, .txt, or .json — one skill or an array of skills.
                </p>
              </div>
              <button
                className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-indigo-200/80 bg-white px-2.5 text-[11.5px] font-semibold text-indigo-700 transition hover:border-indigo-300 hover:bg-indigo-50 disabled:opacity-60 dark:border-indigo-400/25 dark:bg-white/[0.06] dark:text-indigo-200 dark:hover:border-indigo-400/45"
                disabled={fileBusy || skills.custom.length >= MAX_CUSTOM_SKILLS}
                onClick={() => fileInputRef.current?.click()}
                type="button"
              >
                {fileBusy ? (
                  <Loader2 className="size-3.5 animate-spin" strokeWidth={2.2} />
                ) : (
                  <Upload className="size-3.5" strokeWidth={2.1} />
                )}
                {fileBusy ? "Reading..." : "Choose files"}
              </button>
            </div>
            <input
              accept=".md,.txt,.json,text/markdown,text/plain,application/json"
              className="hidden"
              multiple
              onChange={(event) => {
                void importFiles(event.target.files);
                event.target.value = "";
              }}
              ref={fileInputRef}
              type="file"
            />
          </div>

          {skills.custom.length > 0 ? (
            <div className="space-y-2">
              {skills.custom.map((skill) => (
                <div
                  className={cn(
                    "flex items-start gap-2.5 rounded-xl border p-3",
                    skill.enabled
                      ? "border-emerald-300/60 bg-emerald-50/40 dark:border-emerald-400/20 dark:bg-emerald-400/[0.05]"
                      : "border-zinc-200/80 bg-white/70 dark:border-white/[0.08] dark:bg-white/[0.025]",
                  )}
                  key={skill.id}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-white text-[15px] dark:border-white/[0.08] dark:bg-white/[0.05]">
                    🧩
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-zinc-800 dark:text-zinc-100">
                      {skill.name}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                      {skill.description || "Custom skill instructions."}
                    </p>
                    <p className="mt-0.5 font-mono text-[9.5px] text-zinc-400 dark:text-zinc-500">
                      {skill.instructions.length.toLocaleString()} chars
                    </p>
                  </div>
                  <Switch
                    checked={skill.enabled}
                    label={`${skill.enabled ? "Disable" : "Enable"} ${skill.name}`}
                    onChange={() => toggleCustomSkill(skill.id)}
                  />
                  <button
                    aria-label={`Delete ${skill.name}`}
                    className="flex size-7 shrink-0 items-center justify-center rounded-md text-zinc-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-400/10 dark:hover:text-red-300"
                    onClick={() => deleteCustomSkill(skill.id)}
                    title="Delete skill"
                    type="button"
                  >
                    <Trash2 className="size-3.5" strokeWidth={1.9} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-zinc-200/80 bg-white/60 px-3 py-6 text-center dark:border-white/[0.08] dark:bg-white/[0.02]">
              <FileText
                className="mx-auto size-5 text-zinc-400 dark:text-zinc-500"
                strokeWidth={1.7}
              />
              <p className="mt-2 text-[12px] font-medium text-zinc-600 dark:text-zinc-300">
                No custom skills yet
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-400 dark:text-zinc-500">
                Upload a file below, or paste instructions to create one.
              </p>
            </div>
          )}

          <form
            className="rounded-xl border border-zinc-200/80 bg-white/70 p-3.5 dark:border-white/[0.08] dark:bg-white/[0.025]"
            onSubmit={submitCustom}
          >
            <p className="text-[12.5px] font-semibold text-zinc-800 dark:text-zinc-100">
              Create a custom skill
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              Give it a name, a short description, and the instructions the AI
              should follow.
            </p>

            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <input
                aria-label="Skill name"
                className="h-9 w-full rounded-lg border border-zinc-200/90 bg-white px-2.5 text-[12px] text-zinc-800 outline-none transition placeholder:text-zinc-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-indigo-400/60"
                maxLength={MAX_SKILL_NAME}
                onChange={(event) => setName(event.target.value)}
                placeholder="Skill name, e.g. Brand Voice"
                value={name}
              />
              <input
                aria-label="Skill description"
                className="h-9 w-full rounded-lg border border-zinc-200/90 bg-white px-2.5 text-[12px] text-zinc-800 outline-none transition placeholder:text-zinc-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-indigo-400/60"
                maxLength={MAX_SKILL_DESCRIPTION}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Short description (optional)"
                value={description}
              />
            </div>

            <textarea
              aria-label="Skill instructions"
              className="mt-2 block min-h-[110px] w-full resize-y rounded-lg border border-zinc-200/90 bg-white px-2.5 py-2 text-[12px] leading-relaxed text-zinc-800 outline-none transition placeholder:text-zinc-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-indigo-400/60"
              maxLength={MAX_SKILL_INSTRUCTIONS}
              onChange={(event) => setInstructions(event.target.value)}
              placeholder="Example: Always write in a warm, concise brand voice. Use short sentences, concrete examples, and finish with one clear next step."
              value={instructions}
            />

            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[10px] text-zinc-400 dark:text-zinc-500">
                {instructions.length.toLocaleString()} /{" "}
                {MAX_SKILL_INSTRUCTIONS.toLocaleString()}
              </span>
              <button
                className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 text-[11.5px] font-semibold text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                disabled={
                  !name.trim() ||
                  !instructions.trim() ||
                  skills.custom.length >= MAX_CUSTOM_SKILLS
                }
                type="submit"
              >
                <Plus className="size-3.5" strokeWidth={2.4} />
                Add skill
              </button>
            </div>
          </form>
        </div>
      )}

      {error ? (
        <div
          className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11.5px] leading-relaxed text-red-700 dark:border-red-400/20 dark:bg-red-400/[0.08] dark:text-red-300"
          role="alert"
        >
          <X className="mt-0.5 size-3.5 shrink-0" strokeWidth={2.2} />
          <p className="min-w-0 flex-1">{error}</p>
        </div>
      ) : null}

      {notice ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11.5px] leading-relaxed text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-400/[0.08] dark:text-emerald-300">
          <Check className="mt-0.5 size-3.5 shrink-0" strokeWidth={2.6} />
          <p className="min-w-0 flex-1">{notice}</p>
        </div>
      ) : null}

      <p className="mt-4 text-center text-[10px] leading-relaxed text-zinc-400 dark:text-zinc-500">
        Stored only in this browser · Installed skills are injected into chat and
        AI Team system context · Nothing is sent to a server until you send a
        message
      </p>
    </Modal>
  );
}