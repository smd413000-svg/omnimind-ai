"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useHydrated } from "@/lib/hydration";
import type { Chat, PersonaId } from "@/lib/chat";
import {
  CHAT_LIMIT,
  getChatsSnapshot,
  getServerChatsSnapshot,
  subscribeChats,
  writeChats,
} from "@/lib/chat";
import { DEFAULT_MODEL, type ModelId } from "@/lib/models";
import { BattleArena } from "./battle-arena";
import { Boardroom } from "./boardroom";
import { ChatWorkspace } from "./chat-workspace";
import { ImageStudio } from "./image-studio";
import { PricingModal } from "./pricing-modal";
import { SettingsModal } from "./settings-modal";
import { Sidebar, type WorkspaceMode } from "./sidebar";
import { SkillsModal } from "./skills-modal";
import { Studio } from "./studio";
import { TeamStudio } from "./team-studio";
import { VideoStudio } from "./video-studio";
import { VoiceStudio } from "./voice-studio";

export function Workspace() {
  const chats = useSyncExternalStore(
    subscribeChats,
    getChatsSnapshot,
    getServerChatsSnapshot,
  );
  const hydrated = useHydrated();

  // Render the server snapshot until mount so the first client paint matches
  // SSR exactly; stored chats stream in immediately afterwards.
  const visibleChats = hydrated ? chats : getServerChatsSnapshot();

  const [mode, setMode] = useState<WorkspaceMode>("assistant");
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [persona, setPersona] = useState<PersonaId>("general");
  const [model, setModel] = useState<ModelId>(DEFAULT_MODEL);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [videoSeed, setVideoSeed] = useState<{
    prompt: string;
    nonce: number;
  } | null>(null);

  const openSettings = useCallback(() => {
    setMobileOpen(false);
    setPricingOpen(false);
    setSkillsOpen(false);
    setSettingsOpen(true);
  }, []);

  const openPricing = useCallback(() => {
    setMobileOpen(false);
    setSettingsOpen(false);
    setSkillsOpen(false);
    setPricingOpen(true);
  }, []);

  const openSkills = useCallback(() => {
    setMobileOpen(false);
    setSettingsOpen(false);
    setPricingOpen(false);
    setSkillsOpen(true);
  }, []);

  const createChat = useCallback((chat: Chat) => {
    writeChats([chat, ...getChatsSnapshot()].slice(0, CHAT_LIMIT));
  }, []);

  const mutateChat = useCallback(
    (id: string, updater: (chat: Chat) => Chat) => {
      const latest = getChatsSnapshot();
      writeChats(latest.map((chat) => (chat.id === id ? updater(chat) : chat)));
    },
    [],
  );

  const newChat = useCallback(() => {
    setActiveChatId(null);
    setDraft("");
    setPersona("general");
    setMode("assistant");
    setMobileOpen(false);
  }, []);

  const selectChat = useCallback((id: string) => {
    const chat = getChatsSnapshot().find((item) => item.id === id);

    setActiveChatId(id);
    setDraft("");
    if (chat) setPersona(chat.persona);
    setMode("assistant");
    setMobileOpen(false);
  }, []);

  const renameChat = useCallback(
    (id: string, title: string) => {
      const nextTitle = title.trim();
      if (!nextTitle) return;

      mutateChat(id, (chat) => ({ ...chat, title: nextTitle }));
    },
    [mutateChat],
  );

  const deleteChat = useCallback((id: string) => {
    writeChats(getChatsSnapshot().filter((chat) => chat.id !== id));
    setActiveChatId((current) => (current === id ? null : current));
  }, []);

  const changePersona = useCallback(
    (next: PersonaId) => {
      setPersona(next);

      if (activeChatId) {
        mutateChat(activeChatId, (chat) => ({ ...chat, persona: next }));
      }
    },
    [activeChatId, mutateChat],
  );

  const changeMode = useCallback((next: WorkspaceMode) => {
    setMode(next);
    setMobileOpen(false);
  }, []);

  const recreateVideo = useCallback((prompt: string) => {
    setVideoSeed({ prompt, nonce: Date.now() });
    setMode("video");
    setMobileOpen(false);
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        newChat();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [newChat]);

  return (
    <div className="flex h-dvh overflow-hidden bg-[#f7f7f4] text-zinc-950 dark:bg-[#08090b] dark:text-zinc-50">
      {mobileOpen ? (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-40 bg-zinc-950/40 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
          type="button"
        />
      ) : null}

      <Sidebar
        activeChatId={activeChatId}
        chats={visibleChats}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        mode={mode}
        onCloseMobile={() => setMobileOpen(false)}
        onDeleteChat={deleteChat}
        onModeChange={changeMode}
        onNewChat={newChat}
        onOpenPricing={openPricing}
        onOpenSettings={openSettings}
        onOpenSkills={openSkills}
        onRenameChat={renameChat}
        onSelectChat={selectChat}
        onToggleCollapsed={() => setCollapsed((value) => !value)}
      />

      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <div
          className={
            mode === "assistant"
              ? "flex h-full min-h-0 flex-col"
              : "hidden h-full min-h-0"
          }
        >
          <ChatWorkspace
            activeChatId={activeChatId}
            chats={visibleChats}
            draft={draft}
            onCreateChat={createChat}
            onDraftChange={setDraft}
            onMutateChat={mutateChat}
            onNewChat={newChat}
            onOpenPricing={openPricing}
            onOpenSettings={openSettings}
            onOpenSkills={openSkills}
            onOpenMode={changeMode}
            onOpenSidebar={() => setMobileOpen(true)}
            onPersonaChange={changePersona}
            onRecreateVideo={recreateVideo}
            onSelectChat={setActiveChatId}
            persona={persona}
            model={model}
            onModelChange={setModel}
          />
        </div>

        <div
          className={
            mode === "battle" ? "h-full min-h-0" : "hidden h-full min-h-0"
          }
        >
          <BattleArena
            onOpenPricing={openPricing}
            onOpenSettings={openSettings}
          />
        </div>

        <div
          className={mode === "social" ? "h-full overflow-y-auto" : "hidden"}
        >
          <Studio embedded model={model} onModelChange={setModel} />
        </div>

        <div
          className={mode === "image" ? "h-full overflow-y-auto" : "hidden"}
        >
          <ImageStudio
            onOpenPricing={openPricing}
            onOpenSettings={openSettings}
          />
        </div>

        <div
          className={mode === "video" ? "h-full overflow-y-auto" : "hidden"}
        >
          <VideoStudio
            onOpenPricing={openPricing}
            onOpenSettings={openSettings}
            seed={videoSeed}
          />
        </div>

        <div
          className={mode === "voice" ? "h-full overflow-y-auto" : "hidden"}
        >
          <VoiceStudio
            onOpenPricing={openPricing}
            onOpenSettings={openSettings}
          />
        </div>

        <div
          className={mode === "team" ? "h-full overflow-y-auto" : "hidden"}
        >
          <TeamStudio
            onOpenPricing={openPricing}
            onOpenSettings={openSettings}
            onOpenSkills={openSkills}
          />
        </div>

        <div
          className={
            mode === "boardroom" ? "h-full min-h-0" : "hidden h-full min-h-0"
          }
        >
          <Boardroom
            onOpenPricing={openPricing}
            onOpenSettings={openSettings}
          />
        </div>
      </main>

      {settingsOpen ? (
        <SettingsModal
          onClose={() => setSettingsOpen(false)}
          onOpenPricing={openPricing}
          open
        />
      ) : null}
      {pricingOpen ? (
        <PricingModal
          onClose={() => setPricingOpen(false)}
          onOpenSettings={openSettings}
          open
        />
      ) : null}
      {skillsOpen ? (
        <SkillsModal onClose={() => setSkillsOpen(false)} open />
      ) : null}
    </div>
  );
}
