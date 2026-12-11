import { ImageResponse } from "next/og";

export const alt = "OmniMind — All-in-One AI Workspace & 4-Agent AI Team";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const PILLS = [
  "Private workspace",
  "Free to start",
  "BYOK unlimited",
  "Lifetime PRO",
];

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: "100%",
          height: "100%",
          padding: "64px 72px",
          background:
            "linear-gradient(135deg, #08090b 0%, #0f1222 55%, #191029 100%)",
          color: "#fafafa",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 56,
                height: 56,
                marginRight: 18,
                borderRadius: 16,
                background: "linear-gradient(135deg, #6366f1, #22d3ee)",
                fontSize: 32,
                fontWeight: 700,
                letterSpacing: -1,
              }}
            >
              O
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div
                style={{
                  fontSize: 34,
                  fontWeight: 700,
                  letterSpacing: -1,
                  lineHeight: 1.1,
                }}
              >
                OmniMind
              </div>
              <div
                style={{
                  marginTop: 6,
                  fontSize: 14,
                  letterSpacing: 3,
                  color: "#a5b4fc",
                }}
              >
                ALL-IN-ONE AI WORKSPACE
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "10px 18px",
              borderRadius: 999,
              border: "1px solid rgba(251,191,36,0.45)",
              background: "rgba(251,191,36,0.12)",
              color: "#fcd34d",
              fontSize: 16,
              fontWeight: 700,
              letterSpacing: 1.5,
            }}
          >
            LIFETIME PRO · $9
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              fontSize: 58,
              fontWeight: 700,
              letterSpacing: -2,
              lineHeight: 1.08,
            }}
          >
            Think, write, generate.
          </div>
          <div
            style={{
              marginTop: 4,
              fontSize: 58,
              fontWeight: 700,
              letterSpacing: -2,
              lineHeight: 1.08,
              color: "#c7d2fe",
            }}
          >
            Then ship it in one place.
          </div>
          <div
            style={{
              marginTop: 24,
              maxWidth: 960,
              fontSize: 24,
              lineHeight: 1.45,
              color: "#a1a1aa",
            }}
          >
            Chat · Compare models · AI Boardroom · Images, videos & voice ·
            4-agent AI team
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center" }}>
          {PILLS.map((label) => (
            <div
              key={label}
              style={{
                display: "flex",
                alignItems: "center",
                marginRight: 10,
                padding: "9px 16px",
                borderRadius: 999,
                border: "1px solid rgba(255,255,255,0.14)",
                background: "rgba(255,255,255,0.06)",
                color: "#d4d4d8",
                fontSize: 16,
                fontWeight: 500,
              }}
            >
              {label}
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
    },
  );
}
