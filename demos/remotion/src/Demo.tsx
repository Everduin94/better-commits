/**
 * The styled demo video: the VHS recording in a terminal window, on a background image. Nothing moves
 * except the terminal itself — no camera, no zoom, no scale.
 *
 * The recording is opaque — the theme's own background, no keying — so the window is a frame around an
 * opaque surface: the image shows around the window, and in its title bar and rim. Keying the terminal
 * to transparency was tried and dropped: it thins anti-aliased text and drags every glyph edge toward
 * the key colour, which is exactly the problem it was meant to solve.
 *
 * Everything visual is in STYLE below.
 */
import { AbsoluteFill, Img, OffthreadVideo, staticFile } from "remotion";

/** The composition. Every number here is a fallback: render.sh passes what it measured off the clip. */
export const COMPOSITION = {
  id: "BetterCommitsDemo",
  width: 1920,
  height: 1080,
  fps: 30,
  durationInFrames: 1039,
};

/** What render.sh measures off the clip it just recorded, so the edit and the recording never drift. */
export type DemoProps = {
  durationInFrames: number;
  terminalWidth: number;
  terminalHeight: number;
};

export const STYLE = {
  /** Background. `dim` is a black scrim over the image, so the window keeps its contrast. */
  background: { src: "bg.jpg", dim: 0.32, blur: 0 },
  /** The clip, drawn at its native size — never scaled, so the text stays sharp. */
  terminal: { width: 1782, height: 863, src: "terminal.mp4" },
  window: {
    radius: 14,
    border: "1px solid rgba(255, 255, 255, 0.2)",
    shadow: "0 30px 80px rgba(0, 0, 0, 0.5)",
    fill: "rgba(20, 20, 28, 0.55)",
    blur: 20,
    /** Room between the window edge and the clip, so the glass rim is visible. */
    padding: 14,
    clipRadius: 8,
    titleBarHeight: 44,
    titleBarFill: "rgba(255, 255, 255, 0.04)",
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
  const windowWidth = terminalWidth + chrome.padding * 2;

  return (
    <AbsoluteFill style={{ backgroundColor: "#0b0d12" }}>
      <AbsoluteFill>
        <Img
          src={staticFile(STYLE.background.src)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: STYLE.background.blur
              ? `blur(${STYLE.background.blur}px)`
              : undefined,
          }}
        />
        <AbsoluteFill
          style={{ backgroundColor: `rgba(0, 0, 0, ${STYLE.background.dim})` }}
        />
      </AbsoluteFill>

      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: windowWidth }}>
          <div
            style={{
              width: "100%",
              borderRadius: chrome.radius,
              overflow: "hidden",
              border: chrome.border,
              boxShadow: chrome.shadow,
              backgroundColor: chrome.fill,
              backdropFilter: `blur(${chrome.blur}px)`,
              WebkitBackdropFilter: `blur(${chrome.blur}px)`,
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

            {/* The clip is opaque, so it is inset to leave the glass rim visible. */}
            <div
              style={{
                padding: chrome.padding,
                paddingTop: chrome.padding / 2,
              }}
            >
              <OffthreadVideo
                muted
                src={staticFile(STYLE.terminal.src)}
                style={{
                  display: "block",
                  width: terminalWidth,
                  height: terminalHeight,
                  borderRadius: chrome.clipRadius,
                }}
              />
            </div>
          </div>
        </div>
      </AbsoluteFill>

      <AbsoluteFill
        style={{ pointerEvents: "none", boxShadow: STYLE.vignette }}
      />
    </AbsoluteFill>
  );
};
