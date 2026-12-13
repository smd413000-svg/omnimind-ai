import type { ModelId } from "@/lib/models";

export type SmartRouteKind = "code" | "creative" | "general";

export type SmartRoute = {
  kind: SmartRouteKind;
  label: string;
  order: ModelId[];
};

const CODE_PATTERNS: RegExp[] = [
  /```/,
  /\b(?:const|let|var|function|class|def|import|export|async|await|return|interface|enum|struct|impl|public|private|protected)\b/,
  /\b(?:javascript|typescript|python|rust|golang|java|c\+\+|c#|php|ruby|swift|kotlin|sql|html|css|react|next\.?js|node\.?js|vue|svelte|tailwind|django|flask)\b/i,
  /\b(?:code|debug|bug|stack trace|exception|compile|compiler|refactor|regex|algorithm|endpoint|database|sql query|docker|kubernetes|git|npm|pip|bash|powershell)\b/i,
  /\b(?:solve|calculate|compute|equation|derivative|integral|proof|prove|logic puzzle|math problem)\b/i,
  /=>|`[a-z]+\(|[\w$]+\([^)]*\)\s*[{;]/,
];

const CREATIVE_PATTERNS: RegExp[] = [
  /\b(?:story|poem|lyrics?|song|screenplay|novel|fiction|blog|article|post|caption|slogan|tagline|brand|marketing|advert|newsletter|headline|hook|copy)\b/i,
  /\b(?:brainstorm|imagine|creative|design|logo|thumbnail|image prompt|video prompt|write a|draft a)\b/i,
  /\b(?:analy[sz]e|compare|contrast|explain|evaluate|critique|strategy|strategic|trade-?offs?|pros and cons|reason(?:ing)?|step[- ]by[- ]step|think through|why|how does|what if)\b/i,
];

const CREATIVE_SIGNALS =
  "creative, reasoning, analysis, writing, and planning requests";
const CODE_SIGNALS = "coding, debugging, math, and logic requests";

function score(patterns: RegExp[], text: string) {
  return patterns.reduce(
    (total, pattern) => total + (pattern.test(text) ? 1 : 0),
    0,
  );
}

/**
 * Picks the best provider for an OmniMind-1 request. Code and logic get the
 * ultra-fast Groq model, creative and reasoning work goes to OpenRouter free,
 * and everything else (including research) starts on Gemini.
 */
export function resolveSmartRoute(text: string): SmartRoute {
  const sample = text.slice(0, 4000);

  if (score(CODE_PATTERNS, sample) > 0) {
    return {
      kind: "code",
      label: `Groq · ${CODE_SIGNALS}`,
      order: ["groq", "qwen", "gemini", "muse", "nemotron"],
    };
  }

  if (score(CREATIVE_PATTERNS, sample) > 0) {
    return {
      kind: "creative",
      label: `Muse Ember · ${CREATIVE_SIGNALS}`,
      order: ["muse", "nemotron", "gemini", "groq"],
    };
  }

  return {
    kind: "general",
    label: "Gemini · general and research",
    order: ["gemini", "muse", "nemotron", "groq"],
  };
}
