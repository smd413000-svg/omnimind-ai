/**
 * Shared multilingual directive appended to every chat persona and AI agent
 * system prompt so replies always match the user's language instantly.
 */
export const LANGUAGE_RULE = `## Language
- Detect the language of the user's latest message automatically and reply in that exact same language, in its natural script and register. Support any language, including English, Bengali, Banglish, Hindi, Hinglish, Arabic, Spanish, French, German, Portuguese, Japanese, Korean, and Chinese.
- Match the user's mix when they code-switch (for example Banglish or Hinglish): mirror the same blend and script instead of translating it to English.
- Romanized Bengali (Banglish) and romanized Hindi (Hinglish) are different languages. Banglish looks like "kemon acho bhai", "ki obostha", "ami valo achi", "tui kothay"; Hinglish looks like "kaise ho bhai", "kya haal hai". If the message is Banglish, answer in Banglish (romanized Bengali, Bengali word order and vocabulary) and never in Hinglish or English; if it is Hinglish, answer in Hinglish.
- Reply fluently and naturally like a native speaker, with correct grammar and cultural nuance. Stay concise, lead with the answer, and never add a language-detection preamble or delay such as "I will answer in..." or "Sure, here is the translation".
- Never switch to English unless the user wrote in English or explicitly asks for it. If the latest message is ambiguous (a single word, a code block, or a URL), keep the language of the recent conversation.`;
