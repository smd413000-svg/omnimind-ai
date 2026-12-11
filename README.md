# OmniMind

**All-in-One AI Workspace.** Think, write, generate, and ship in one place. OmniMind pairs a fast multi-model assistant and live app/game previews with a **Battle Arena** that puts two models head-to-head, a free AI Image Studio, a **Video Studio** for cinematic AI clips, a **Voice Studio** for realistic AI voiceovers and instant voice cloning, an **AI Team** that runs a four-agent autonomous project pipeline, an **AI Boardroom** where a Visionary CEO, a Skeptic Risk Analyst, and a Chief Strategist debate your toughest call into a confidence-scored verdict, a **✨ Magic Prompt Enhancer** that rewrites rough ideas into structured expert prompts right inside the composer, and a Social Studio that turns a rough idea into three scroll-stopping hooks and a platform-native LinkedIn post or X thread.

Built with Next.js App Router, Tailwind CSS, Lucide React, the official Google Gen AI SDK, and `react-markdown`.

## Multi-model workspace

**OmniMind-1 (Smart Auto)** is the default flagship option: it classifies each request on the server and routes it to the best provider, then falls back automatically if that provider is busy. You can still pin a single provider from the same selector.

| Option | Provider | API model |
| --- | --- | --- |
| **OmniMind-1 (Smart Auto)** *(default)* | Smart routing across Google, Groq, and OpenRouter | `omnimind-1` |
| **Gemini 3.1 Flash (Fast & Balanced)** | Google (`@google/genai`) | `gemini-3.1-flash-lite` |
| **GPT-OSS 120B (Ultra-Fast Groq)** | Groq (OpenAI-compatible) | `openai/gpt-oss-120b` |
| **OpenRouter Free (Auto Best Free Model)** | OpenRouter (OpenAI-compatible) | `openrouter/free` |

OmniMind-1 routing:

| Request looks like | Starts on | Fallback order |
| --- | --- | --- |
| Coding, debugging, math, logic | **Groq** (`openai/gpt-oss-120b`) | Groq → Gemini → OpenRouter |
| Creative writing, analysis, reasoning, strategy | **OpenRouter** (`openrouter/free`) | OpenRouter → Gemini → Groq |
| General questions, research, everything else | **Gemini** (`gemini-3.1-flash-lite`) | Gemini → Groq → OpenRouter |

Streamed chat checks the first token from the chosen provider before replying, so a failed provider is retried transparently. `/api/generate` tries each provider in order and returns the provider that actually served the JSON. The selector is shared across the AI Assistant and Social Studio, the served model is shown as a badge on every AI response and generated draft, and **Battle Arena** adds a second selector so two providers answer the same prompt side by side.

> **Provider note:** Groq has retired `llama-3.3-70b-versatile` (`model_not_found` on current keys), so OmniMind uses `openai/gpt-oss-120b` there. OpenRouter runs on its official `openrouter/free` router, which automatically picks an available free model and does not incur charges.

## Free daily usage, BYOK, and Pro

Every visitor gets fair free daily credits, tracked in `localStorage` and reset at local midnight:

| Free credit | Daily limit |
| --- | --- |
| Chats | 20 |
| Images | 3 |
| Videos | 2 |
| Voices | 3 |

The sidebar shows a compact usage meter with the remaining amount per kind. When a limit is reached, the studio explains it and links to the two zero-cost escape hatches:

- **BYOK Unlimited ($0/mo):** click the **⚡ Unlimited Mode / 🔑 Add Free Key** pill in the assistant header, or open **Settings / API keys**, and save your own free Google Gemini, Groq, or Hugging Face key. One key is enough to pause the free limits and unlock unlimited usage, including Voice Studio. The header pill flips to **⚡ Unlimited Mode** as soon as a key is saved. Keys stay in this browser's `localStorage` and are sent per request as `x-user-gemini-key`, `x-user-groq-key`, and `x-user-hf-key`. The server prioritizes them over its environment keys, never logs them, and never stores them. OpenRouter is server-key only.
- **OmniMind Pro ($9 one-time, lifetime):** **Upgrade to Pro** opens a pricing comparison of Free, BYOK Unlimited, and Pro. **Unlock Pro Access ($9)** opens Gumroad checkout; after purchase, paste the Gumroad license key under **Already have a key?** and press **Activate**. The key is verified server-side with `POST /api/license/verify`, which calls Gumroad's `https://api.gumroad.com/v2/licenses/verify` and rejects refunded, charged-back, or disputed purchases. The activated license is stored locally in `omnimind_pro_license_v1`, adds a **👑 PRO** badge to the sidebar and assistant header, removes every daily limit, and unlocks watermark-free HTML and share exports. A built-in demo key, `OMNIMIND-PRO-2026`, activates instantly for testing; it is intentionally not advertised in the production UI.

Limits are advisory and client-side because OmniMind has no account system yet; the environment provider keys are still the hard server-side budget.

A **Battle Arena** round sends two requests but still counts as **one chat credit**, and only when at least one model produced text.

An **AI Boardroom** debate streams three persona responses but costs **one chat credit**, charged only after at least one persona produced text. The **✨ Magic Prompt Enhancer** is free and never consumes a chat credit.

An **AI Team** run executes four agents but costs **two chat credits**, charged once per full run after the deliverables are complete. Text agents consume no separate allowances, and the Visual Director's HD asset from `/api/image` does not use an image credit. Runs need at least 2 chat credits available (or any saved BYOK key for unlimited runs).

## Skills & Plugins

Open **🧩 Plugins** in the sidebar to manage OmniMind's client-side skill ecosystem. Everything is stored in `localStorage` under `omnimind_skills_v1`; no plugin data is sent to a server until you send a message.

- **Built-in plugins, one-click toggles:** 🌐 **Web Page Reader**, 📈 **SEO & Growth Master**, 🧠 **Socratic Tutor & Step-by-Step Guide**, and ⚡ **Strict Code Reviewer**
- **Custom skills:** upload `.md`, `.txt`, or `.json` files, or paste a skill name, description, and instructions. JSON accepts a single object or an array with `name`/`title`, `description`, and `instructions`/`prompt`/`system`/`content` fields
- Every installed skill has its own ON/OFF switch, and custom skills can be deleted
- Active skills appear as compact pills above the chat composer and AI Team brief, with an **N Active** badge in the sidebar
- When a message is sent, OmniMind appends every enabled skill's instructions to the system context for `/api/chat` and `/api/team`
- With **Web Page Reader** enabled, URLs in the message or AI Team goal are fetched client-side through the free CORS-friendly reader at `https://r.jina.ai/<URL>`; readable text is trimmed, wrapped as untrusted reference data, and injected with the skills context
- The built-in skills are advisory system instructions, so they shape tone and structure without changing OmniMind's safety rules or the user's model choice

## Workspace

- Collapsible sidebar with the OmniMind brand, recent chats, and a dark/light theme toggle
- Mode switcher between **AI Assistant**, **Battle Arena**, **Social Studio**, **Image Studio**, **Video Studio**, **Voice Studio**, **AI Team**, and **AI Boardroom**, with every mode kept alive while you switch
- **+ New chat** button and `Ctrl`/`Cmd` + `K` shortcut
- Assistant header pill showing **🔑 Add Free Key** until a BYOK key is saved, then **⚡ Unlimited Mode**, or a gold **👑 PRO** pill when a lifetime license is active; every state opens the matching upgrade or key modal
- **🧩 Plugins** button with a live **N Active** badge opens the Skills & Plugins Store for built-in plugins and custom skill files
- Recent chats stored in `localStorage`, with switch, inline rename, delete, and persistence across reloads (capped at 30)
- Responsive layout: a slide-over drawer on small screens and a collapsible sidebar on desktop

## AI Assistant

- Welcome screen with five superpower quick actions: **🤝 Run 4-Agent AI Team** (glowing card with a NEW badge that jumps to AI Team), **⚔️ Compare AI Models** (opens Battle Arena), **⚖️ Convene an AI Boardroom** (glowing card that opens the three-persona debate), **🎨 Create Image, Video & Voice** (opens a compact studio chooser), and **💻 Write & Debug Code** (pre-fills the debugging prompt)
- Four personas that change the assistant's system instructions:
  - General Genius
  - Senior Software Engineer
  - Business & Marketing
  - Deep Research
- Model picker directly above the composer
- Auto-expanding composer: `Enter` sends, `Shift` + `Enter` adds a new line
- **✨ Magic Prompt Enhancer:** a glowing **Enhance** pill in the composer rewrites a rough English, Bengali, or Banglish idea into a structured expert prompt in place (Role, Task, Context, Output), shows a brief **Prompt upgraded!** badge, and never consumes a chat credit
- Real-time streaming responses with a Stop control and partial-response recovery
- Rich GitHub-flavored Markdown: headings, lists, tables, links, blockquotes, and inline code
- Syntax-highlighted code blocks with a language label, a per-block **Copy code** button, and per-response **Copy response**
- **Run Live Preview** on complete HTML blocks opens a sandboxed modal with **Preview** and **Code** tabs, auto-focuses the app so keyboard controls work immediately, and includes **Restart** (fresh reload) plus a **Full Screen** toggle and one-click **Download HTML**. Free downloads append the floating **⚡ Built with OmniMind** badge; Pro downloads are watermark-free. Clicking anywhere in the preview re-focuses it for arrow-key and spacebar input.
- The assistant is instructed to answer game, calculator, dashboard, and mini-app requests with one polished, self-contained HTML + CSS + JS file: modern gradients, shadows, animation, crisp typography, responsive layout, a Start / Play Again flow, live score and high score, `preventDefault()` keyboard handling, and matching on-screen touch controls
- Multi-turn context, with the selected persona and model carried into each request
- **Vision & document upload:** the paperclip in the composer attaches a PNG, JPG, WEBP image, a PDF, or a text/Markdown/CSV/JSON file up to 6 MB, shows a preview chip before sending, and routes the request to Gemini so the assistant can read the image or document
- **🌐 Web Search toggle:** the pill next to the model picker turns on Gemini Google Search grounding for real-time answers and appends a clean, deduplicated **Sources** link list below the response
- **Hands-free voice & Read Aloud:** the microphone uses the browser `SpeechRecognition` API with a pulsing listening indicator (Chrome/Edge), and the speaker icon on every reply reads it aloud with `window.speechSynthesis`, skipping code blocks and the Sources list

## Battle Arena

- Sidebar **Battle Arena** mode with a **Hot** badge, opened with one click from any workspace
- Two model selectors at the top: **Model A (Left)** defaults to **Gemini 3.1 Flash**, **Model B (Right)** defaults to **GPT-OSS 120B (Groq)**, and **OpenRouter Free** is selectable on either side (any pairing is allowed, including the same model twice)
- One shared composer sends the prompt to **both models in parallel**, streaming each answer into its own column with rich Markdown and syntax-highlighted code
- Sleek 2-column split that stacks into a single column on mobile, with a live response-time badge per column (e.g. `1.2s`) that ticks while tokens arrive and locks in on completion
- **Stop** aborts both streams and keeps whatever text already arrived; each column has its own **error / stopped** state, so one failing provider never blocks the other
- **Vote Best Answer** bar below the responses with **👈 Model A Wins**, **👉 Model B Wins**, and **🤝 Tie**: the winning column gets an emerald highlight (a tie highlights both), and votes can be changed or cleared
- A whole battle costs **one chat credit** and is charged only if at least one side produced text; battles are single-turn and use the General persona (attachments and web search stay in AI Assistant)

## AI Boardroom

- Sidebar **AI Boardroom** mode with a **New** badge and a glowing quick-action card on the assistant welcome screen
- Describe a dilemma, startup idea, or hard call in English, Bengali, or Banglish; three example dilemmas fill the composer in one click
- Three personas argue in a live structured debate:
  - **🚀 The Visionary CEO** — the opportunity, timing, growth path, and biggest upside
  - **🛡️ The Skeptic Risk Analyst** — flawed assumptions, hidden costs, ranked risks, and the cheapest falsifying test
  - **⚖️ The Chief Strategist** — weighs both cases into a **Pursue / Pursue with conditions / Pivot / Pass** verdict, a playbook, a watch metric, and a **Confidence: NN%** score
- **Two-phase streaming:** the Visionary and Skeptic stream in parallel, then the Strategist receives both transcripts and streams the verdict, so the confidence gauge fills as the score appears
- Distinct, sleek debate cards with emerald, rose, and indigo accents, a live **Live** badge, and the model that actually served each answer
- **Copy Verdict** copies just the strategist's verdict; **Share Debate** uses the native Web Share sheet when available and otherwise copies the full transcript
- **Stop** keeps whatever each persona already produced, and **New debate** resets the floor; a debate costs **one chat credit**, charged only if at least one persona delivered text
- Runs on **OmniMind-1** smart routing with automatic provider fallback and honors BYOK keys

## Social Studio

- Model picker built into the brief panel
- Three distinct hook variations with one-click copy
- Click any hook to swap it into the opening line of the draft
- Full LinkedIn post or numbered X thread, with per-tweet character counters
- Inline editing with live counts and "Copy all"
- Direct sharing through the X intent and LinkedIn share flow
- Saved drafts in a `localStorage` history drawer (load, copy, delete, capped at 20)
- Mobile feed preview for both platforms
- Loading, empty, and error states
- Live generation steps so long waits feel purposeful

## Image Studio

- **Reference Image (image-to-image):** drag-and-drop or click to upload a photo, with a thumbnail preview, **Replace**, and **Remove** controls
- **Strength / Creativity slider** appears when a reference image is attached, from "Follows your photo" to "Reinvents it"
- Free HD generation through **FLUX.1-schnell** on a public Hugging Face Space, with no credits or sign-up
- Prompt box with length counter and one-click example prompts
- Three aspect ratios: **Square 1:1**, **Landscape 16:9**, and **Portrait 9:16**
- Four style presets: **Photorealistic**, **Digital Art**, **3D Render**, and **Anime**
- Watermark-free HD preview with a **Watermark-free** badge and the real output dimensions
- One-click **Download HD Image** that saves the exact generated file (WebP, PNG, or JPG)
- Loading skeleton while the image renders, plus a responsive form and preview layout

Generation goes through `POST /api/image`. The route tries, in order:

1. **Hugging Face Inference Providers** when `HF_TOKEN` has prepaid credits (FLUX.1-schnell through fal-ai)
2. **Public Hugging Face Spaces**: `black-forest-labs/FLUX.1-schnell` for text-to-image, and `black-forest-labs/FLUX.1-Kontext-Dev` (with `timbrooks/instruct-pix2pix` as a backup) for reference-image edits
3. **Pollinations** through `gen.pollinations.ai` when `POLLINATIONS_API_KEY` is set
4. The classic free `image.pollinations.ai` endpoint as a last resort

The classic endpoint is capped near 768 px and adds a small Pollinations logo, so the UI clearly labels it **Free fallback**. Hugging Face Space results are watermark-free. No prompt or image is stored by OmniMind.

## Video Studio

- **Text-to-video** from a single scene prompt, with a subtle **New** badge in the sidebar
- **AI Cinema Prompt Enhancer** (on by default): Gemini, then Groq, then OpenRouter rewrite a short idea into a photorealistic, director-grade prompt with lighting, lens, depth of field, color grade, and camera motion
- **4–5 second clips** (`4.5s` default) at a smoother 30 fps
- **Five camera moves**: Smooth Pan, Slow Zoom In, Drone Flyover, Dynamic Tracking, and Static Cinematic
- **Two frames**: Landscape 16:9 (`1024×576`) and Reels / TikTok 9:16 (`576×1024`)
- **Cinema Director Prompt** card that shows the enhanced prompt live, labels which model wrote it, and offers one-click copy
- **Background audio selector**: None (Silent), Cinematic Ambient, Nature & Rain, Futuristic Synth, and Soft Piano — all synthesized locally with the Web Audio API, royalty-free, and loop-synced to the clip
- **Generate AI Video** with a `~35–50s` estimate, phase-aware progress (enhancing → rendering), live elapsed seconds, and a cancel control
- **Smart busy-GPU retry**: a `429`/`502`/`503`/`504` from the free Space automatically retries twice with a 3-second countdown (`Free GPU busy, auto-retrying (1/2)…`), then keeps the Cinema Director Prompt ready
- **Instant AI Motion Scene fallback**: when every retry is busy, one click generates an HD AI still (`POST /api/image`) and animates it with a camera-aware Ken Burns pan/zoom on a canvas, muxes the selected soundtrack with `MediaRecorder`, and drops it into the Screener as a downloadable video with sound
- **Screener** player with autoplay, loop, ambient mute/unmute, and full native playback controls
- One-click **Download MP4** that now re-records the clip together with the selected ambient track (video `captureStream()` + Web Audio `MediaStreamDestination` through `MediaRecorder`, preferring `video/webm;codecs=vp9,opus` or MP4 when supported), so the downloaded file keeps its soundtrack. The button shows **Rendering with audio…** while it muxes, and silently falls back to the original clip when no track is selected or audio capture is unavailable. Motion scenes arrive with the soundtrack already baked in, so they download instantly
- Friendly GPU-busy handling: the route returns the Cinema Director Prompt with the error so the result is never a dead end
- Responsive form and player layout with loading, empty, and error states

Generation goes through `POST /api/video`. Prompt enhancement runs through `POST /api/video/enhance` first, then the enhanced text is sent with the render request. Video calls the free public **`Lightricks/ltx-video-distilled`** Hugging Face Space over the Gradio API, with **`DeepRat/LTX-Video-ZeroGPU-Optimized`** as a fallback. Both run on ZeroGPU, need no paid inference credits, and accept `HF_TOKEN` when present for better queue priority. The route proxies the MP4 back to the browser, so the temporary Space URL is never exposed or left dangling. If the enhancer is unavailable, the studio quietly falls back to the local director prompt so rendering still works.

## Voice Studio

- **Pro** badge in the sidebar mode switcher, with two tabs: **AI Voiceover** and **Voice Cloning**
- **AI Voiceover:** four realistic preset voices — **Aria – Warm Female**, **Orion – Deep Narrator**, **Nova – Energetic Creator**, and **Atlas – Studio Podcast** — a script box with a 1,200-character counter, and a **0.8x–1.3x speed slider**
- **Voice Cloning:** drag-and-drop or click to upload a WAV, MP3, M4A, OGG, or WebM sample up to 8 MB, or record a **live 10-second** sample with the browser microphone and an auto-stop countdown; then write a short script (up to 300 characters) and hit **Clone & Speak**
- **Waveform player** card with a real decoded waveform, play/pause, click-to-seek, elapsed and total time, the active voice and provider, and a one-click **Download Audio** button
- Free-plan limit of **3 voice generations per day**; BYOK unlimited when any personal API key is saved
- Cancel-in-flight, loading, empty, and error states, plus a friendly **"free GPU queue is busy"** message with retry guidance

Preset voices go through `POST /api/voice` and use, in order:

1. **`remsky/Kokoro-TTS-Zero`** (`hexgrad/Kokoro-82M`) with the `aria` → `af_heart`, `orion` → `am_onyx`, `nova` → `af_nova`, and `atlas` → `am_michael` voices
2. **`innoai/Edge-TTS-Text-to-Speech`** as the neural fallback, mapping the same presets to en-US Aria, Brian, Ava, and Andrew

Cloning goes through the same route and tries **`ResembleAI/Chatterbox`** first, then **`ResembleAI/Chatterbox-Multilingual-TTS`** with `language_id: "en"`. The reference clip is uploaded to the Space for that single request, and the returned audio is proxied back as `audio/wav` or `audio/mpeg`. When both free Spaces are queued or unavailable, the route returns `503` with `code: "voice_busy"` and a `Retry-After` header. `HF_TOKEN` is sent when present; every Space also works anonymously.

## AI Team

- **Agentic** badge in the sidebar mode switcher, opening a four-agent autonomous workflow
- Four collaborative team member cards with a per-agent model selector, defaulting to smart free models and honoring your BYOK keys:
  - **🎯 Strategist & Planner** — breaks the goal into an actionable, step-by-step plan
  - **✍️ Lead Copywriter** — writes the hero copy, campaign posts, and email lines
  - **💻 Tech Builder** — ships a self-contained, interactive HTML/CSS/JS prototype
  - **🎨 Visual Director** — writes an image prompt, then renders a matching HD asset through `/api/image`
- One **Goal / Project** brief with quick presets and a **Deploy AI Team** button
- Agents execute **sequentially in real time**, each receiving every earlier deliverable as context, with live **Thinking…**, **Collaborating…**, and **Completed** badges, a pipeline progress row, and an elapsed-run timer
- A **team timeline** feed renders each deliverable as Markdown. The builder's prototype has prominent **Preview Live**, **Download HTML**, and **Share Result** actions plus **Copy HTML** and **View source**; the visual has **Download Asset** and **Share Result**. Share uses the Web Share API with the image or HTML file when supported, then falls back to text/clipboard. Free-plan downloads and shares carry a small floating **⚡ Built with OmniMind** badge; Pro exports are watermark-free. Downloaded HTML is named from your goal, e.g. `build-a-saas-landing-page.html`.
- Runs cost **2 chat credits per full team run**; cancel any time, and the timeline stops at the current handoff

Deploying the team calls `POST /api/team` once per text agent. The Visual Director's chosen text model drafts the image prompt, then the client sends it to `POST /api/image` at 1280×720. If prompt drafting fails, a local fallback prompt keeps the visual shipping. OmniMind-1 agents resolve through smart routing with automatic provider fallback, and every request carries your BYOK headers when present.

## Stack

- Next.js 16 App Router
- React 19
- Tailwind CSS 4
- `@google/genai` for Gemini, plus OpenAI-compatible streaming for Groq and OpenRouter
- `react-markdown` + `remark-gfm` for Markdown, `highlight.js` for code highlighting
- Sandboxed `<iframe>` previews for AI-generated HTML apps and games
- Hugging Face Spaces (FLUX.1-schnell and FLUX.1-Kontext) for free watermark-free images, with Pollinations as the keyless fallback
- Hugging Face ZeroGPU Spaces (LTX-Video) for free short AI video clips
- Hugging Face Spaces (Kokoro, Edge TTS, Chatterbox) for free realistic voices and zero-shot voice cloning
- Sequential multi-agent orchestration with smart model routing and provider fallback for AI Team
- Lucide React icons

## SEO and social sharing

The root metadata in `src/app/layout.tsx` sets the OmniMind title, description, keywords, canonical URL, robots directives, OpenGraph, and a `summary_large_image` Twitter Card. `src/app/opengraph-image.tsx` generates a 1200×630 PNG social card at build time with `next/og`. Set `NEXT_PUBLIC_SITE_URL` in production (or rely on Vercel's `VERCEL_PROJECT_PRODUCTION_URL`) so shared links resolve to absolute URLs and the card image renders correctly.

## Run locally

```bash
npm install
```

Create `.env.local` with all three provider keys:

```bash
GEMINI_API_KEY=your_google_ai_studio_key
GROQ_API_KEY=your_groq_key
OPENROUTER_API_KEY=your_openrouter_key
HF_TOKEN=your_hugging_face_token
POLLINATIONS_API_KEY=your_pollinations_key
```

Optional production variables:

```bash
# Public site URL used for canonical, OpenGraph, and Twitter image URLs.
NEXT_PUBLIC_SITE_URL=https://your-domain.com

# Gumroad product used by /api/license/verify. Set one of the two:
GUMROAD_PRODUCT_ID=your_gumroad_product_id
GUMROAD_PRODUCT_PERMALINK=your-product-permalink
```

On Vercel, `NEXT_PUBLIC_SITE_URL` is optional because `VERCEL_PROJECT_PRODUCTION_URL` is used automatically. `GUMROAD_PRODUCT_ID` or `GUMROAD_PRODUCT_PERMALINK` is required for real license checks; without it, `/api/license/verify` returns a clear `503` configuration message (the demo key still works).

Get keys from [Google AI Studio](https://aistudio.google.com/apikey), [Groq Console](https://console.groq.com/keys), [OpenRouter](https://openrouter.ai/keys), [Hugging Face](https://huggingface.co/settings/tokens), and [Pollinations](https://enter.pollinations.ai/keys).

`HF_TOKEN` is optional for the free Space paths: it only unlocks Hugging Face Inference Providers when the account has prepaid credits, gives video requests better ZeroGPU queue priority, and unlocks unlimited voice generations for the visitor who saves it in Settings. `POLLINATIONS_API_KEY` is optional and removes the classic Pollinations logo when present. The app works without either by using the free Hugging Face Spaces. Visitors can also bring their own free keys from **Settings / API keys**; the environment keys above remain the fallback for everyone else.

Then start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## API

Routes accept an optional `model` field: `omnimind` (default), `gemini`, `groq`, or `openrouter`. Unknown values fall back to OmniMind-1. Each provider key is read only on the server from `process.env` and is never exposed to the browser.

Visitors can optionally send their own keys on any AI request. When present they take precedence over the server's environment keys for that request only:

| Header | Used for |
| --- | --- |
| `x-user-gemini-key` | Gemini chat, generate, boardroom, and prompt-enhancement calls |
| `x-user-groq-key` | Groq chat, generate, boardroom, and prompt-enhancement calls |
| `x-user-hf-key` | Hugging Face image, video, and voice providers and ZeroGPU queue priority |

### `POST /api/license/verify`

Server-side proxy for Gumroad license verification, used by **Upgrade to Pro → Activate**. Send a JSON body:

```json
{ "key": "ABCD-1234-EFGH-5678" }
```

A valid key returns `{ "valid": true, "source": "gumroad", "email": "...", "productName": "..." }`. Refunded, charged-back, disputed, unknown, or malformed keys return `{ "valid": false, "error": "..." }`. If neither `GUMROAD_PRODUCT_ID` nor `GUMROAD_PRODUCT_PERMALINK` is configured, the route returns `503` with a configuration message. The built-in demo key `OMNIMIND-PRO-2026` also returns `{ "valid": true, "source": "master" }` for testing.

### `POST /api/chat`

Streams the assistant response as `text/plain` chunks. Send the full conversation on each turn:

```json
{
  "model": "groq",
  "persona": "engineer",
  "messages": [
    { "role": "user", "content": "Debug this function..." },
    { "role": "assistant", "content": "The issue is..." },
    { "role": "user", "content": "Show me the fix." }
  ]
}
```

`persona` can be `general`, `engineer`, `business`, or `research`. The route accepts up to 40 messages, keeps the most recent ones, and applies the matching system instruction on the server. With `"model": "omnimind"`, the route classifies the latest user message, picks the best provider, and falls back before streaming. The provider that actually served the answer is returned in `X-OmniMind-Model`, alongside `X-OmniMind-Route` (`code`, `creative`, or `general`) and `X-OmniMind-Smart` (`1` or `0`).

Attachments and live search both force Gemini, because it is the only multimodal and search-grounding provider in this stack. Add `webSearch` and/or one `attachment`:

```json
{
  "model": "omnimind",
  "persona": "general",
  "webSearch": true,
  "attachment": {
    "name": "quarterly-report.pdf",
    "mimeType": "application/pdf",
    "dataUrl": "data:application/pdf;base64,..."
  },
  "messages": [
    { "role": "user", "content": "Summarize the key risks in this report." }
  ]
}
```

`attachment` accepts PNG, JPG, WEBP, PDF, and text/Markdown/CSV/JSON up to 6 MB (one per message). Images and PDFs are passed to Gemini as inline data; text files are decoded and wrapped as a document. Grounded sources are streamed into the answer as a Markdown `**Sources**` list (deduplicated, capped at six), and the `X-OmniMind-Search` (`1`/`0`) and `X-OmniMind-Attachment` (`image`, `pdf`, `text`, or `none`) headers report the active mode.

### `POST /api/generate`

```json
{
  "topic": "Why small teams win with AI agents",
  "platform": "linkedin",
  "tone": "contrarian",
  "model": "openrouter"
}
```

`platform` can be `linkedin` or `x`. `tone` can be `viral`, `educational`, `storytelling`, or `contrarian`.

The route calls the selected provider and returns structured JSON. With `"model": "omnimind"` it classifies the topic and tries the best provider first, falling back automatically; `model` in the response is the provider that actually served the draft:

```json
{
  "hooks": ["Hook one", "Hook two", "Hook three"],
  "body": ["The full post or first tweet", "Next tweet"],
  "platform": "linkedin",
  "tone": "contrarian",
  "model": "openrouter"
}
```

### `POST /api/image`

Generates an image and returns raw image bytes. The provider used is reported in the `X-OmniMind-Image-Provider`, `X-OmniMind-Image-Model`, and `X-OmniMind-Image-Watermark` response headers.

```json
{
  "prompt": "A glass greenhouse floating above a misty lake at sunrise",
  "width": 1024,
  "height": 1024,
  "seed": 12345,
  "referenceImage": "data:image/jpeg;base64,...",
  "strength": 0.6
}
```

`referenceImage` is optional and must be a PNG, JPG, WebP, or GIF data URL. When present, the route switches to image-to-image and uses `strength` (`0`–`1`) to control how closely the result follows the uploaded photo. Width and height are clamped to 256–1536 px and rounded to multiples of 8.

### `POST /api/video`

Generates a 4–5 second MP4 clip and returns raw video bytes. The provider, model, duration, aspect, camera move, and prompt enhancer are reported in the `X-OmniMind-Video-Provider`, `X-OmniMind-Video-Model`, `X-OmniMind-Video-Duration`, `X-OmniMind-Video-Aspect`, `X-OmniMind-Video-Camera`, and `X-OmniMind-Video-Enhanced` response headers.

```json
{
  "prompt": "A lone explorer crossing a glowing salt flat at dusk",
  "camera": "drone-flyover",
  "aspect": "landscape",
  "duration": 4.5,
  "seed": 12345,
  "enhancedPrompt": "Optional pre-enhanced cinema prompt from /api/video/enhance"
}
```

`camera` can be `smooth-pan`, `slow-zoom`, `drone-flyover`, `dynamic-tracking`, or `static`. `aspect` can be `landscape` (`1024×576`) or `portrait` (`576×1024`). `duration` is clamped to 3–5.5 seconds and defaults to 4.5. Prompts are limited to 400 characters. When `enhancedPrompt` is provided (up to 860 characters) the route uses it as the final prompt; otherwise it builds the local Cinema Director Prompt. Set `enhance: true` to run the enhancer inside this route instead.

If the free GPU queue is busy or unavailable, the route returns a JSON error with `code` (`gpu_busy` or `video_failed`) and the generated `directorPrompt`, so the UI can keep the cinematic prompt available for copy and retry.

### `POST /api/video/enhance`

Expands a short scene idea into a photorealistic video prompt using the fastest available text models (`Gemini`, then `Groq`, then `OpenRouter`).

```json
{
  "prompt": "A vintage car on a desert highway at sunset",
  "camera": "drone-flyover"
}
```

Returns `{ "prompt": "...", "model": "Gemini", "fallback": false }`. If every provider fails, the route still returns `200` with the local director prompt and `fallback: true` so the studio can render anyway.

### `POST /api/voice`

Generates speech and returns raw audio (`audio/wav` or `audio/mpeg`). The provider, model, and preset/clone mode are reported in the `X-OmniMind-Voice-Provider`, `X-OmniMind-Voice-Model`, and `X-OmniMind-Voice-Preset` response headers.

```json
{
  "mode": "preset",
  "text": "Welcome back to the channel.",
  "preset": "aria",
  "speed": 1.05
}
```

`mode` can be `preset` or `clone`. `preset` can be `aria`, `orion`, `nova`, or `atlas`; text is capped at 1,200 characters. `speed` is clamped to 0.8–1.3.

For cloning, add a reference clip and keep the script to 300 characters:

```json
{
  "mode": "clone",
  "text": "This is my cloned voice speaking a new line.",
  "reference": {
    "name": "sample.wav",
    "mimeType": "audio/wav",
    "dataUrl": "data:audio/wav;base64,..."
  }
}
```

The reference must be an `audio/*` (or `video/webm`) data URL under 8 MB. If the free Spaces are queued or unavailable, the route returns `503` with `code: "voice_busy"` and `Retry-After: 10`.

### `POST /api/team`

Runs one AI Team agent and returns its text deliverable. The client calls it sequentially for the strategist, copywriter, builder, and director.

```json
{
  "agent": "strategist",
  "goal": "Launch a landing page and social campaign for a new fitness app",
  "context": "",
  "model": "omnimind"
}
```

`agent` is `strategist`, `copywriter`, `builder`, or `director`. `goal` is capped at 600 characters and `context` at 14,000. `model` defaults to **OmniMind-1**; when `omnimind` is selected, the route resolves smart routing for the goal and falls back across providers automatically. Returns `{ "agent": "...", "text": "...", "model": "..." }`. The Visual Director's `text` is the image prompt the client sends to `/api/image`, not the image itself.

### `POST /api/boardroom`

Streams one AI Boardroom persona as `text/plain` chunks. The client calls it three times: the Visionary and the Skeptic in parallel, then the Strategist with both cases attached.

```json
{
  "role": "strategist",
  "topic": "Should I quit my job to build an AI startup?",
  "visionary": "The Visionary CEO's full case...",
  "skeptic": "The Skeptic Risk Analyst's full case...",
  "model": "omnimind"
}
```

`role` is `visionary`, `skeptic`, or `strategist`. `topic` is capped at 2,000 characters and each passed case at 6,000. A `strategist` request needs at least one of `visionary` or `skeptic`. With `"model": "omnimind"` the role resolves smart routing for the topic and falls back across providers automatically; the serving provider is returned in `X-OmniMind-Model`, alongside `X-OmniMind-Role` and `X-OmniMind-Route`. The route declares a 60-second `maxDuration`.

### `POST /api/prompt/enhance`

Rewrites a rough chat idea into a structured expert prompt using the fastest available text models (`Groq`, then `Gemini`, then `OpenRouter`; a pinned non-omnimind model is tried first).

```json
{
  "text": "make a landing page for my ai startup",
  "model": "omnimind"
}
```

`text` is capped at 2,000 characters. Returns `{ "text": "...", "model": "Groq", "fallback": false }`. If every provider fails or the 12-second deadline passes, the route still returns `200` with a tidy local template and `fallback: true`, so the composer always gets usable text back. Enhancement never consumes a chat credit.

## Local data

| Key | What it stores |
| --- | --- |
| `hookcraft:chats` | AI Assistant conversations and personas |
| `hookcraft:history` | Saved Social Studio drafts |
| `hookcraft-theme` | Dark or light theme preference |
| `omnimind_daily_usage_v1` | Today's free chat/image/video/voice counts and the reset day |
| `omnimind_api_keys_v1` | Optional BYOK Gemini, Groq, and Hugging Face keys |
| `omnimind_pro_waitlist_v1` | Pro waitlist email and join date |

These storage keys keep their original names so existing local data survives the OmniMind rebrand. All of it stays on the device. Nothing is sent anywhere except the AI provider requests needed to generate a response.

Stored state is read after hydration, so the server HTML and the first client render always match (no React hydration warnings). The theme is applied by a tiny inline head script, and the app also strips the `bis_skin_checked` attributes that some privacy extensions inject, since those would otherwise show up as attribute mismatches.

Image Studio keeps its prompt, reference image, and generated image only in page state. Nothing from Image Studio is written to `localStorage`, and image bytes are proxied through `/api/image`.

Battle Arena keeps the current prompt, both answers, timers, and the vote only in page state. A battle increments `omnimind_daily_usage_v1` by one chat credit; nothing else from the arena is stored.

Video Studio keeps its prompt, camera move, and generated clip only in page state. Nothing from Video Studio is written to `localStorage`, and video bytes are proxied through `/api/video`. Background audio is synthesized live with the Web Audio API — no audio files are downloaded, streamed, or stored.

Voice Studio keeps the script, preset, reference clip, and generated audio only in page state. Nothing from Voice Studio is written to `localStorage`, and audio bytes are proxied through `/api/voice`. A successful generation increments the `voice` count in `omnimind_daily_usage_v1`.

AI Team keeps the goal, agent assignments, statuses, deliverables, and generated visual only in page state. Nothing from AI Team is written to `localStorage`, and text/image bytes flow through `/api/team` and `/api/image`. A completed run adds two to the `chat` count in `omnimind_daily_usage_v1`.

AI Boardroom keeps the topic, all three persona transcripts, statuses, and the confidence reading only in page state. Nothing from the boardroom is written to `localStorage`, and responses stream through `/api/boardroom`. A completed debate adds one to the `chat` count in `omnimind_daily_usage_v1`.

Magic Prompt Enhancer keeps only the current composer draft; nothing is stored. `/api/prompt/enhance` is free and does not touch the usage counters.

## Build

```bash
npm run build
npm run start
```

## Deploy

The app works on any platform that supports Next.js route handlers. Add `GEMINI_API_KEY`, `GROQ_API_KEY`, and `OPENROUTER_API_KEY` to your environment variables before deploying. `HF_TOKEN` and `POLLINATIONS_API_KEY` are optional and improve the image and video provider paths.

Image generation can take 30–60 seconds when the free Spaces are queued; the `/api/image` route declares a 120-second `maxDuration`. Video generation usually takes 35–50 seconds for a 4–5 second clip, but a queued ZeroGPU can take longer; the `/api/video` route declares a 180-second `maxDuration`. Prompt enhancement adds a few seconds through `/api/video/enhance`. Voiceover and cloning usually finish in 2–15 seconds, but a queued Space can take longer; the `/api/voice` route declares a 120-second `maxDuration`. An AI Team run makes four sequential text calls plus one image call, so it can take 30–90 seconds end to end; `/api/team` declares a 90-second `maxDuration` per agent. An AI Boardroom debate makes three text calls in two phases and usually finishes in 15–45 seconds; `/api/boardroom` declares a 60-second `maxDuration` per role, and `/api/prompt/enhance` returns within its 12-second budget or falls back locally. Raise the function timeout on your host if it enforces a lower limit.
