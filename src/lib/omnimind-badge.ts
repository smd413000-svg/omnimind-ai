const BADGE_MARKER = "built-with-omnimind";

const BADGE_MARKUP = `<div id="${BADGE_MARKER}" style="position:fixed;right:16px;bottom:16px;z-index:2147483647;display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border-radius:999px;background:rgba(9,9,11,0.82);color:#ffffff;font:600 12px/1 ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;letter-spacing:0.01em;box-shadow:0 8px 24px rgba(0,0,0,0.28);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);pointer-events:none;user-select:none">⚡ Built with OmniMind</div>`;

/** Adds the small floating “Built with OmniMind” badge to a standalone HTML document. */
export function withOmniMindBadge(html: string) {
  if (html.includes(BADGE_MARKER)) return html;

  if (/<\/body\s*>/i.test(html)) {
    return html.replace(/<\/body\s*>/i, `${BADGE_MARKUP}</body>`);
  }

  return `${html}\n${BADGE_MARKUP}`;
}

/** Saves a blob using a temporary object URL and cleans it up afterwards. */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function slugifyFilename(value: string, fallback: string) {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

  return slug || fallback;
}
