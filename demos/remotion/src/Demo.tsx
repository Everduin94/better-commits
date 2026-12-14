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
  /**
   * Hokusai's Great Wave of Kanagawa — the Kanagawa theme's wallpaper. `dim` is a black scrim over it:
   * the print is light, the window is dark, and a little dimming keeps the eye on the terminal.
   */
  background: { src: "bg.jpg", dim: 0.16, blur: 0 },
  /** The clip, drawn at its native size — never scaled, so the text stays sharp. */
  terminal: { width: 1782, height: 863, src: "terminal.mp4" },
  /**
   * The window is opaque — Kanagawa's sumiInk3, the same background the terminal itself draws — so the
   * frame and the clip read as one surface, outlined by a hairline and lifted off the print by the
   * shadow. No transparency and no backdrop blur: the paper shows around the window, not through it.
   */
  window: {
    radius: 12,
    border: "1px solid rgba(220, 215, 186, 0.14)",
    shadow: "0 44px 100px rgba(0, 0, 0, 0.6), 0 12px 28px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(220, 215, 186, 0.1)",
    fill: "#1f1f28",
    /** Room between the window edge and the clip. Zero: the fill matches the clip's background. */
    padding: 0,
    clipRadius: 0,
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

            {/* The clip fills the window: same background, so the frame and the terminal are one surface. */}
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
