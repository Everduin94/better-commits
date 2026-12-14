/**
 * The demo video: the VHS recording in a terminal window, on the Kanagawa wallpaper. Nothing moves —
 * the window is placed once and only the terminal changes.
 *
 * The recording is opaque and in the Kanagawa palette, so the window is a frame around it: same
 * background colour, hairline border, shadow. Keying a terminal to transparency was tried and dropped
 * — it thins anti-aliased text and tints every glyph edge toward the key colour.
 *
 * Everything visual is in STYLE below.
 */
import { AbsoluteFill, Img, OffthreadVideo, staticFile } from "remotion";

/** Fallbacks only: render.sh passes the clip's real length and size. */
export const COMPOSITION = {
  id: "BetterCommitsDemo",
  width: 1920,
  height: 1080,
  fps: 30,
  durationInFrames: 1039,
};

/** What render.sh measures off the clip. */
export type DemoProps = {
  durationInFrames: number;
  terminalWidth: number;
  terminalHeight: number;
};

export const STYLE = {
  /** Hokusai's Great Wave of Kanagawa. `dim` is a black scrim over it, to keep the eye on the window. */
  background: { src: "bg.jpg", dim: 0.16 },
  /** The clip, drawn at its native size — never scaled, so the text stays sharp. */
  terminal: { src: "terminal.mp4" },
  window: {
    radius: 12,
    border: "1px solid rgba(220, 215, 186, 0.14)",
    shadow:
      "0 44px 100px rgba(0, 0, 0, 0.6), 0 12px 28px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(220, 215, 186, 0.1)",
    /** Kanagawa's sumiInk3 — the background the terminal itself draws, so the frame is invisible. */
    fill: "#1f1f28",
    titleBarHeight: 40,
    titleBarFill: "#16161d",
    dots: ["#ff5f56", "#ffbd2e", "#27c93f"],
    dotSize: 12,
    dotGap: 8,
    dotInset: 18,
  },
  /** A vignette over the whole frame, to keep the eye on the window. */
  vignette: "inset 0 0 220px rgba(0, 0, 0, 0.55)",
};

export const BetterCommitsDemo = ({
  terminalWidth,
  terminalHeight,
}: DemoProps) => {
  const { window: chrome } = STYLE;

  return (
    <AbsoluteFill style={{ backgroundColor: "#0b0d12" }}>
      <AbsoluteFill>
        <Img
          src={staticFile(STYLE.background.src)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
        <AbsoluteFill
          style={{ backgroundColor: `rgba(0, 0, 0, ${STYLE.background.dim})` }}
        />
      </AbsoluteFill>

      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div
          style={{
            width: terminalWidth,
            borderRadius: chrome.radius,
            overflow: "hidden",
            border: chrome.border,
            boxShadow: chrome.shadow,
            backgroundColor: chrome.fill,
          }}
        >
          <div
            style={{
              height: chrome.titleBarHeight,
              backgroundColor: chrome.titleBarFill,
              display: "flex",
              alignItems: "center",
              paddingLeft: chrome.dotInset,
              gap: chrome.dotGap,
            }}
          >
            {chrome.dots.map((color) => (
              <div
                key={color}
                style={{
                  width: chrome.dotSize,
                  height: chrome.dotSize,
                  borderRadius: chrome.dotSize / 2,
                  backgroundColor: color,
                }}
              />
            ))}
          </div>

          <OffthreadVideo
            muted
            src={staticFile(STYLE.terminal.src)}
            style={{
              display: "block",
              width: terminalWidth,
              height: terminalHeight,
            }}
          />
        </div>
      </AbsoluteFill>

      <AbsoluteFill
        style={{ pointerEvents: "none", boxShadow: STYLE.vignette }}
      />
    </AbsoluteFill>
  );
};
