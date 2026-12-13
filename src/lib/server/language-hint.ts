/**
 * Server-side language detection used to reinforce the shared LANGUAGE_RULE.
 * Chat models (especially small, fast ones) sometimes guess wrong between
 * romanized languages, so every request gets an explicit, cheap hint based on
 * the user's latest message.
 */

type Hint = {
  label: string;
  directive: string;
};

const SCRIPT_HINTS: Array<{ pattern: RegExp; hint: Hint }> = [
  {
    pattern: /[\u0980-\u09FF]/,
    hint: {
      label: "Bengali",
      directive:
        "The user's latest message is in Bengali. Write the entire reply in Bengali (Bangla script) only.",
    },
  },
  {
    pattern: /[\u0900-\u097F]/,
    hint: {
      label: "Hindi",
      directive:
        "The user's latest message is in Hindi. Write the entire reply in Hindi (Devanagari) only.",
    },
  },
  {
    pattern: /[\u0600-\u06FF]/,
    hint: {
      label: "Arabic",
      directive:
        "The user's latest message is in Arabic. Write the entire reply in Arabic script only.",
    },
  },
  {
    pattern: /[\u0590-\u05FF]/,
    hint: {
      label: "Hebrew",
      directive:
        "The user's latest message is in Hebrew. Write the entire reply in Hebrew only.",
    },
  },
  {
    pattern: /[\u0400-\u04FF]/,
    hint: {
      label: "Russian",
      directive:
        "The user's latest message is in Russian. Write the entire reply in Russian only.",
    },
  },
  {
    pattern: /[\u0370-\u03FF]/,
    hint: {
      label: "Greek",
      directive:
        "The user's latest message is in Greek. Write the entire reply in Greek only.",
    },
  },
  {
    pattern: /[\u0E00-\u0E7F]/,
    hint: {
      label: "Thai",
      directive:
        "The user's latest message is in Thai. Write the entire reply in Thai only.",
    },
  },
  {
    pattern: /[\uAC00-\uD7AF]/,
    hint: {
      label: "Korean",
      directive:
        "The user's latest message is in Korean. Write the entire reply in Korean only.",
    },
  },
  {
    pattern: /[\u3040-\u30FF]/,
    hint: {
      label: "Japanese",
      directive:
        "The user's latest message is in Japanese. Write the entire reply in Japanese only.",
    },
  },
  {
    pattern: /[\u4E00-\u9FFF]/,
    hint: {
      label: "Chinese",
      directive:
        "The user's latest message is in Chinese. Write the entire reply in Chinese only.",
    },
  },
  {
    pattern: /[\u0B80-\u0BFF]/,
    hint: {
      label: "Tamil",
      directive:
        "The user's latest message is in Tamil. Write the entire reply in Tamil only.",
    },
  },
  {
    pattern: /[\u0C00-\u0C7F]/,
    hint: {
      label: "Telugu",
      directive:
        "The user's latest message is in Telugu. Write the entire reply in Telugu only.",
    },
  },
  {
    pattern: /[\u0A80-\u0AFF]/,
    hint: {
      label: "Gujarati",
      directive:
        "The user's latest message is in Gujarati. Write the entire reply in Gujarati only.",
    },
  },
  {
    pattern: /[\u0A00-\u0A7F]/,
    hint: {
      label: "Punjabi",
      directive:
        "The user's latest message is in Punjabi. Write the entire reply in Punjabi only.",
    },
  },
  {
    pattern: /[\u0D00-\u0D7F]/,
    hint: {
      label: "Malayalam",
      directive:
        "The user's latest message is in Malayalam. Write the entire reply in Malayalam only.",
    },
  },
  {
    pattern: /[\u0C80-\u0CFF]/,
    hint: {
      label: "Kannada",
      directive:
        "The user's latest message is in Kannada. Write the entire reply in Kannada only.",
    },
  },
  {
    pattern: /[\u0D80-\u0DFF]/,
    hint: {
      label: "Sinhala",
      directive:
        "The user's latest message is in Sinhala. Write the entire reply in Sinhala only.",
    },
  },
];

const BANGLISH_MARKERS: Record<string, number> = {
  ami: 3,
  amra: 3,
  amar: 2,
  amr: 2,
  tumi: 3,
  tomar: 2,
  tomr: 2,
  tui: 3,
  tor: 2,
  apni: 3,
  apnar: 2,
  kemon: 3,
  kemne: 3,
  acho: 3,
  achi: 3,
  ache: 3,
  achis: 3,
  achen: 3,
  korechi: 3,
  korchi: 3,
  korbo: 3,
  korte: 3,
  kore: 2,
  kori: 2,
  holo: 3,
  hobe: 3,
  hoye: 3,
  hoy: 2,
  kotha: 3,
  kothay: 3,
  keno: 3,
  kivabe: 3,
  bolbo: 3,
  bolen: 2,
  bolchi: 2,
  jinish: 3,
  bhalo: 3,
  valo: 3,
  khub: 2,
  onek: 2,
  ektu: 3,
  ekta: 2,
  dorkar: 3,
  lagbe: 3,
  parbo: 3,
  jani: 2,
  jano: 2,
  mone: 2,
  matha: 2,
  bari: 2,
  bondhu: 2,
  shotti: 3,
  obostha: 3,
  bhai: 1,
  ki: 1,
  na: 1,
  kal: 1,
  aj: 1,
  pani: 1,
  khabar: 1,
};

const HINGLISH_MARKERS: Record<string, number> = {
  hai: 3,
  hain: 3,
  kya: 3,
  kaise: 3,
  kaisa: 2,
  kaun: 2,
  kahan: 2,
  kab: 2,
  mein: 2,
  nahi: 3,
  nahin: 3,
  batao: 3,
  bataiye: 3,
  karo: 2,
  karna: 2,
  karte: 2,
  kar: 1,
  raha: 2,
  rahi: 2,
  rahe: 2,
  mujhe: 3,
  mera: 2,
  meri: 2,
  apna: 2,
  accha: 2,
  acha: 2,
  bahut: 3,
  bohot: 3,
  yaar: 2,
  kyun: 3,
  kyon: 3,
  kuch: 2,
  koi: 2,
  sab: 1,
  log: 1,
  paisa: 2,
  kitna: 2,
  jaldi: 2,
  dost: 2,
  matlab: 2,
  abhi: 2,
  phir: 2,
  lekin: 2,
  aur: 2,
  isliye: 2,
  wala: 2,
  bhai: 1,
  ki: 1,
  na: 1,
  kal: 1,
  aj: 1,
  pani: 1,
  khabar: 1,
};

const LATIN_LANGUAGES: Array<{
  label: string;
  words: Record<string, number>;
  example: string;
}> = [
  {
    label: "Spanish",
    example: "¿qué es la IA?",
    words: {
      que: 2,
      como: 2,
      esta: 2,
      estas: 2,
      para: 2,
      pero: 2,
      porque: 2,
      gracias: 3,
      hola: 3,
      buenos: 3,
      buenas: 3,
      cual: 2,
      donde: 2,
      cuando: 2,
      quien: 2,
      nosotros: 2,
      usted: 2,
      tienes: 2,
      puedes: 2,
      quiero: 2,
      una: 1,
      uno: 1,
      sola: 1,
      frase: 1,
      responde: 2,
      explica: 2,
      dime: 2,
    },
  },
  {
    label: "Portuguese",
    example: "olá, como você está?",
    words: {
      ola: 3,
      olá: 3,
      obrigado: 3,
      obrigada: 3,
      voce: 3,
      você: 3,
      nao: 2,
      não: 2,
      como: 1,
      esta: 1,
      está: 1,
      porque: 1,
      por: 1,
      favor: 2,
      bom: 1,
      dia: 1,
      tudo: 2,
      bem: 2,
      muito: 2,
      tambem: 2,
      também: 2,
      responde: 1,
      frase: 1,
      uma: 1,
    },
  },
  {
    label: "French",
    example: "bonjour, comment ça va ?",
    words: {
      bonjour: 3,
      merci: 3,
      comment: 2,
      pourquoi: 3,
      avec: 2,
      pour: 1,
      mais: 1,
      vous: 2,
      nous: 2,
      je: 1,
      tu: 1,
      est: 1,
      suis: 2,
      pas: 2,
      oui: 2,
      salut: 2,
      ca: 1,
      ça: 1,
      va: 1,
      bien: 1,
      une: 1,
      reponds: 2,
      réponds: 2,
      phrase: 1,
    },
  },
  {
    label: "German",
    example: "hallo, wie geht es dir?",
    words: {
      hallo: 3,
      danke: 3,
      wie: 2,
      warum: 3,
      nicht: 2,
      ich: 2,
      du: 1,
      wir: 2,
      ist: 1,
      und: 1,
      bitte: 2,
      geht: 2,
      dir: 2,
      mir: 2,
      eine: 1,
      antworte: 2,
      satz: 1,
      was: 1,
    },
  },
  {
    label: "Turkish",
    example: "merhaba, nasılsın?",
    words: {
      merhaba: 3,
      tesekkur: 3,
      teşekkür: 3,
      nasilsin: 3,
      nasılsın: 3,
      nedir: 3,
      nasil: 2,
      nasıl: 2,
      evet: 2,
      hayir: 2,
      hayır: 2,
      lutfen: 2,
      lütfen: 2,
      bir: 1,
      cok: 1,
      çok: 1,
    },
  },
  {
    label: "Indonesian",
    example: "halo, apa kabar?",
    words: {
      halo: 2,
      terima: 3,
      kasih: 3,
      apa: 2,
      kabar: 3,
      bagaimana: 3,
      tidak: 2,
      saya: 2,
      kamu: 2,
      anda: 2,
      dengan: 1,
      untuk: 1,
      boleh: 2,
      tolong: 2,
    },
  },
];

function tokens(text: string) {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .split(/[^a-z\u00C0-\u024F]+/)
    .filter((word) => word.length > 1);
}

function score(tokens: string[], marks: Record<string, number>) {
  let total = 0;

  for (const token of tokens) {
    total += marks[token] ?? 0;
  }

  return total;
}

function bengaliHint(): Hint {
  return {
    label: "Banglish",
    directive:
      "The user's latest message is written in Banglish (romanized Bengali, for example \"kemon acho bhai\", \"ami valo achi\", \"ki obostha\"). Write the entire reply in Banglish: romanized Bengali vocabulary and Bengali word order (ami, tumi, apni, kemon, acho, ache, kore, holo, hobe, bhalo, khub, kotha, keno, bolbo, dorkar, lagbe). Never answer in Hindi, Hinglish, Urdu, or English.",
  };
}

function hinglishHint(): Hint {
  return {
    label: "Hinglish",
    directive:
      "The user's latest message is written in Hinglish (romanized Hindi, for example \"kaise ho bhai\", \"kya haal hai\"). Write the entire reply in Hinglish: romanized Hindi vocabulary and Hindi word order (hai, hain, kya, kaise, mein, nahi, batao, karo, bahut, yaar, kyun). Never answer in Bengali, Banglish, or English.",
  };
}

/**
 * Returns a short prompt fragment that locks the reply to the detected
 * language, or an empty string when the language is unclear (English or too
 * little signal), so the model keeps the language of the conversation.
 */
export function languageDirective(text: string): string {
  const sample = text.slice(0, 4000);

  if (!sample.trim()) return "";

  for (const { pattern, hint } of SCRIPT_HINTS) {
    if (pattern.test(sample)) {
      return `## Confirmed reply language\n${hint.directive} Do not translate it into English.`;
    }
  }

  const words = tokens(sample);
  const bn = score(words, BANGLISH_MARKERS);
  const hi = score(words, HINGLISH_MARKERS);

  if (bn >= 3 && bn > hi) return wrap(bengaliHint().directive);
  if (hi >= 3 && hi > bn) return wrap(hinglishHint().directive);

  let best: { label: string; directive: string; score: number } | null = null;

  for (const language of LATIN_LANGUAGES) {
    const total = score(words, language.words);

    if (!best || total > best.score) {
      best = {
        label: language.label,
        score: total,
        directive: `The user's latest message is in ${language.label} (for example "${language.example}"). Write the entire reply in ${language.label} only.`,
      };
    }
  }

  if (best && best.score >= 3) return wrap(best.directive);

  return "";
}

function wrap(directive: string) {
  return `## Confirmed reply language\n${directive} Do not switch to English unless the user explicitly asks.`;
}
