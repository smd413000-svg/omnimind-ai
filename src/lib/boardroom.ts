export type BoardroomRoleId = "visionary" | "skeptic" | "strategist";

export const BOARDROOM_ROLE_IDS: BoardroomRoleId[] = [
  "visionary",
  "skeptic",
  "strategist",
];

export type BoardroomRoleMeta = {
  id: BoardroomRoleId;
  emoji: string;
  name: string;
  shortName: string;
  tagline: string;
};

export const BOARDROOM_ROLES: BoardroomRoleMeta[] = [
  {
    id: "visionary",
    emoji: "🚀",
    name: "The Visionary CEO",
    shortName: "Visionary CEO",
    tagline: "Opportunity, growth & upside",
  },
  {
    id: "skeptic",
    emoji: "🛡️",
    name: "The Skeptic Risk Analyst",
    shortName: "Risk Analyst",
    tagline: "Flaws, hidden costs & risks",
  },
  {
    id: "strategist",
    emoji: "⚖️",
    name: "The Chief Strategist",
    shortName: "Chief Strategist",
    tagline: "Final verdict & confidence",
  },
];

export const MAX_BOARDROOM_TOPIC = 2000;
export const MAX_BOARDROOM_CASE = 6000;

export function boardroomRole(id: BoardroomRoleId): BoardroomRoleMeta {
  return BOARDROOM_ROLES.find((role) => role.id === id) ?? BOARDROOM_ROLES[0];
}

export function isBoardroomRoleId(value: unknown): value is BoardroomRoleId {
  return BOARDROOM_ROLE_IDS.includes(value as BoardroomRoleId);
}

/**
 * Reads the confidence score the Chief Strategist appends to the verdict.
 * Returns `null` until a score appears so the UI can hide the gauge while the
 * strategist is still streaming.
 */
export function parseConfidence(text: string): number | null {
  if (!text) return null;

  const labelled = [
    ...text.matchAll(/confidence[^0-9]{0,24}(\d{1,3})\s*%/gi),
  ];

  if (labelled.length > 0) {
    const value = Number(labelled[labelled.length - 1][1]);
    if (Number.isFinite(value)) return Math.min(100, Math.max(0, value));
  }

  const trailing = text.match(/(\d{1,3})\s*%\s*(?:confidence|conviction|sure)/i);

  if (trailing) {
    const value = Number(trailing[1]);
    if (Number.isFinite(value)) return Math.min(100, Math.max(0, value));
  }

  const bare = [...text.matchAll(/confidence[^0-9]{0,24}(\d{1,3})\b/gi)];

  if (bare.length > 0) {
    const value = Number(bare[bare.length - 1][1]);
    if (Number.isFinite(value)) return Math.min(100, Math.max(0, value));
  }

  return null;
}
