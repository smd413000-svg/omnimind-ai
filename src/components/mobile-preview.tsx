"use client";

import {
  BarChart2,
  Bookmark,
  Globe2,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  Search,
  Send,
  ThumbsUp,
} from "lucide-react";
import type { GenerateResponse } from "@/lib/content";
import { cn } from "@/lib/cn";
import { LinkedInIcon, XIcon } from "./brand-icons";

type MobilePreviewProps = {
  result: GenerateResponse;
};

function PhoneStatusBar({ dark }: { dark: boolean }) {
  return (
    <div
      className={cn(
        "relative z-20 flex h-9 items-center justify-between px-5 pt-1 text-[10.5px] font-semibold tracking-[-0.02em]",
        dark ? "text-white" : "text-zinc-900",
      )}
    >
      <span className="w-10">9:41</span>
      <div className="absolute left-1/2 top-[7px] h-[22px] w-[82px] -translate-x-1/2 rounded-full bg-black" />
      <div className="flex w-10 items-center justify-end gap-1.5">
        <span className="flex items-end gap-[1.5px]">
          <span className="h-1 w-[2px] rounded-full bg-current" />
          <span className="h-1.5 w-[2px] rounded-full bg-current" />
          <span className="h-2 w-[2px] rounded-full bg-current" />
          <span className="h-2.5 w-[2px] rounded-full bg-current" />
        </span>
        <svg
          aria-hidden="true"
          className="h-2.5 w-3"
          fill="none"
          viewBox="0 0 14 10"
        >
          <path
            d="M1 3.3A8.8 8.8 0 0 1 13 3.3M3.4 5.7a5.4 5.4 0 0 1 7.2 0M5.6 8a2.2 2.2 0 0 1 2.8 0"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="1.25"
          />
        </svg>
        <span className="relative h-[10px] w-[18px] rounded-[3px] border border-current/50 p-[1.5px]">
          <span className="block h-full w-[72%] rounded-[1px] bg-current" />
          <span className="absolute -right-[3px] top-1/2 h-[4px] w-[2px] -translate-y-1/2 rounded-r-sm bg-current/50" />
        </span>
      </div>
    </div>
  );
}

function Avatar({ small = false }: { small?: boolean }) {
  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 font-semibold text-white shadow-sm",
        small ? "size-8 text-[11px]" : "size-10 text-[13px]",
      )}
    >
      <span className="relative z-10">Y</span>
      <span className="absolute inset-0 bg-[radial-gradient(circle_at_70%_15%,rgba(255,255,255,0.32),transparent_45%)]" />
    </div>
  );
}

function LinkedInPreview({ result }: MobilePreviewProps) {
  return (
    <div className="min-h-full bg-[#f4f2ee] pb-16 dark:bg-[#1b1b1b]">
      <div className="flex items-center justify-between border-b border-black/[0.06] bg-white px-4 py-2.5 dark:border-white/10 dark:bg-[#1d2226]">
        <span className="flex size-6 items-center justify-center rounded-[5px] bg-[#0A66C2] text-white">
          <LinkedInIcon className="size-3.5" />
        </span>
        <div className="flex items-center gap-3 text-zinc-500 dark:text-zinc-400">
          <Search className="size-[15px]" strokeWidth={2} />
          <MessageCircle className="size-[15px]" strokeWidth={2} />
        </div>
      </div>

      <article className="mt-2 bg-white dark:bg-[#1d2226]">
        <div className="flex items-start gap-2.5 px-3.5 pb-2.5 pt-3">
          <Avatar />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
              Your Name
            </p>
            <p className="truncate text-[11.5px] leading-4 text-zinc-500 dark:text-zinc-400">
              Your headline
            </p>
            <p className="flex items-center gap-1 text-[10.5px] text-zinc-400 dark:text-zinc-500">
              Now <span>·</span> <Globe2 className="size-2.5" strokeWidth={1.8} />
            </p>
          </div>
          <div className="flex items-center gap-2 pt-0.5 text-zinc-500 dark:text-zinc-400">
            <MoreHorizontal className="size-4" strokeWidth={1.8} />
            <span className="text-[16px] leading-none text-zinc-400">×</span>
          </div>
        </div>

        <div className="whitespace-pre-wrap px-3.5 pb-4 text-[13.5px] leading-relaxed text-zinc-800 dark:text-zinc-200">
          {result.body[0]}
        </div>

        <div className="flex items-center justify-between border-t border-black/[0.06] px-3.5 py-2 text-[10.5px] text-zinc-500 dark:border-white/10 dark:text-zinc-400">
          <span className="flex items-center gap-1">
            <span className="flex size-3.5 items-center justify-center rounded-full bg-[#0A66C2] text-white">
              <ThumbsUp className="size-2" strokeWidth={3} />
            </span>
            <span className="flex size-3.5 -translate-x-1 items-center justify-center rounded-full bg-rose-500 text-white">
              <Heart className="size-2 fill-current" strokeWidth={3} />
            </span>
            <span className="-translate-x-1">Your network</span>
          </span>
          <span>Be the first to comment</span>
        </div>

        <div className="flex items-center justify-around border-t border-black/[0.06] px-2 py-2.5 text-[11px] font-medium text-zinc-500 dark:border-white/10 dark:text-zinc-400">
          <span className="flex items-center gap-1.5">
            <ThumbsUp className="size-3.5" strokeWidth={1.8} /> Like
          </span>
          <span className="flex items-center gap-1.5">
            <MessageCircle className="size-3.5" strokeWidth={1.8} /> Comment
          </span>
          <span className="flex items-center gap-1.5">
            <Repeat2 className="size-3.5" strokeWidth={1.8} /> Repost
          </span>
          <span className="flex items-center gap-1.5">
            <Send className="size-3.5" strokeWidth={1.8} /> Send
          </span>
        </div>
      </article>
    </div>
  );
}

function XPreview({ result }: MobilePreviewProps) {
  return (
    <div className="min-h-full bg-black pb-16 text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <Avatar small />
        <XIcon className="size-4" />
        <div className="flex items-center gap-3 text-white/70">
          <Search className="size-4" strokeWidth={2} />
          <MoreHorizontal className="size-4" strokeWidth={2} />
        </div>
      </div>

      <div className="divide-y divide-white/10">
        {result.body.map((tweet, index) => (
          <article className="relative px-3.5 py-3" key={`${index}-${tweet.slice(0, 12)}`}>
            {index !== result.body.length - 1 ? (
              <span className="absolute bottom-0 left-[29px] top-[46px] w-px bg-white/15" />
            ) : null}
            <div className="flex gap-2.5">
              <Avatar small />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 text-[12px]">
                  <span className="font-semibold text-white">Your Name</span>
                  <span className="text-white/40">@yourhandle · now</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-[13.5px] leading-relaxed text-white/90">
                  {tweet}
                </p>
                <div className="mt-2.5 flex max-w-[230px] items-center justify-between text-white/35">
                  <MessageCircle className="size-3.5" strokeWidth={1.8} />
                  <Repeat2 className="size-3.5" strokeWidth={1.8} />
                  <Heart className="size-3.5" strokeWidth={1.8} />
                  <BarChart2 className="size-3.5" strokeWidth={1.8} />
                  <span className="flex items-center gap-1">
                    <Bookmark className="size-3.5" strokeWidth={1.8} />
                    <Send className="size-3.5" strokeWidth={1.8} />
                  </span>
                </div>
              </div>
              <MoreHorizontal className="size-3.5 shrink-0 text-white/30" />
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function MobilePreview({ result }: MobilePreviewProps) {
  const isX = result.platform === "x";

  return (
    <div className="flex flex-col items-center px-4 py-7 sm:py-9">
      <div className="mb-4 flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
        <span className="size-1.5 rounded-full bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.12)]" />
        Live feed preview
      </div>

      <div className="relative w-full max-w-[330px] rounded-[42px] border-[7px] border-zinc-950 bg-zinc-950 p-0 shadow-[0_32px_80px_-28px_rgba(0,0,0,0.45)] dark:border-[#27272a] dark:shadow-[0_32px_90px_-30px_rgba(0,0,0,0.9)]">
        <div className="absolute left-1/2 top-[9px] z-30 h-[21px] w-[82px] -translate-x-1/2 rounded-full bg-black" />
        <div
          className={cn(
            "relative overflow-hidden rounded-[34px]",
            isX ? "bg-black" : "bg-[#f4f2ee] dark:bg-[#1b1b1b]",
          )}
        >
          <PhoneStatusBar dark={isX} />
          <div className="no-scrollbar h-[535px] overflow-y-auto overscroll-contain sm:h-[590px]">
            {isX ? <XPreview result={result} /> : <LinkedInPreview result={result} />}
          </div>
        </div>
      </div>

      <p className="mt-4 text-center text-[12px] leading-5 text-zinc-500 dark:text-zinc-400">
        Approximate feed styling. Text and line breaks are exact.
      </p>
    </div>
  );
}
