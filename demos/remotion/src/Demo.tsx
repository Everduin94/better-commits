/**
 * The styled demo video: the VHS recording (keyed to transparency, see ../terminal.tape and
 * ../render.sh) inside a floating terminal window, on a background image, with a slow camera.
 *
 * Everything visual is in STYLE and CAMERA below. Nothing else in this file should need editing to
 * change how the video looks.
 */
import {
  AbsoluteFill,
  Easing,
  Img,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

/** The composition, and the terminal clip that was recorded for it. */
export const COMPOSITION = {
  id: "BetterCommitsDemo",
  width: 1920,
  height: 1080,
  fps: 30,
  // 1039 frames at 30fps is the length of demos/remotion/public/terminal.webm (34.6s), so the video
  // plays end to end with nothing trimmed and nothing held.
  durationInFrames: 1039,
};

export const STYLE = {
  /** Background. `dim` is a black scrim over the image so terminal text keeps its contrast. */
  background: { src: "bg.jpg", dim: 0.32, blur: 0 },
  /** The terminal clip, drawn at its native size: 1458x706, the size VHS recorded. */
  terminal: { width: 1458, src: "terminal.webm" },
  /** The window: this is where the semi-transparency comes from — the clip is transparent, and the
   *  glass behind it is the surface the image shows through. */
  window: {
    radius: 14,
    border: "1px solid rgba(255, 255, 255, 0.2)",
    shadow: "0 30px 80px rgba(0, 0, 0, 0.5)",
    fill: "rgba(20, 20, 28, 0.55)",
    blur: 20,
    titleBarHeight: 44,
    titleBarFill: "rgba(255, 255, 255, 0.04)",
    dots: ["#ff5f56", "#ffbd2e", "#27c93f"],
    dotSize: 12,
    dotGap: 8,
    dotInset: 18,
  },
  /** The window floats in from slightly small and slightly transparent. */
  intro: { frames: 22, from: 0.985, fromOpacity: 0.35 },
};

export type CameraKeyframe = {
  /** Frame this keyframe starts moving from the previous one. */
  startFrame: number;
  /** Frame it arrives at `scale` / `x` / `y`. It holds there until the next keyframe. */
  endFrame: number;
  scale: number;
  x: number;
  y: number;
};

/**
 * Camera: a keyframe per beat of the session. Positive `y` pushes the window up the frame, which is
 * how the commit preview and the `git log` at the bottom get their moment.
 *
 * Frame reference (30fps): staging 200-270, commit type 270-350, title 480-610, preview 810-900,
 * `git log` 950-1039.
 */
export const CAMERA: CameraKeyframe[] = [
  { startFrame: 0, endFrame: 90, scale: 1.0, x: 0, y: 0 },
  { startFrame: 90, endFrame: 300, scale: 1.06, x: 0, y: -20 },
  { startFrame: 300, endFrame: 520, scale: 1.04, x: 0, y: 0 },
  { startFrame: 520, endFrame: 800, scale: 1.05, x: 0, y: 0 },
  { startFrame: 800, endFrame: 950, scale: 1.12, x: 0, y: 70 },
  { startFrame: 950, endFrame: 1039, scale: 1.13, x: 0, y: 110 },
];

const CAMERA_EASING = Easing.bezier(0.33, 0, 0.2, 1);

/** Where the camera is at `frame`: eased from the previous keyframe, held after it arrives. */
const cameraAt = (frame: number): { scale: number; x: number; y: number } => {
  let current = { scale: CAMERA[0].scale, x: CAMERA[0].x, y: CAMERA[0].y };

  for (const [index, keyframe] of CAMERA.entries()) {
    if (frame < keyframe.startFrame) break;

    const previous = CAMERA[index - 1] ?? current;
    const progress = interpolate(
      frame,
      [keyframe.startFrame, keyframe.endFrame],
      [0, 1],
      {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: CAMERA_EASING,
      },
    );

    current = {
      scale: interpolate(progress, [0, 1], [previous.scale, keyframe.scale]),
      x: interpolate(progress, [0, 1], [previous.x, keyframe.x]),
      y: interpolate(progress, [0, 1], [previous.y, keyframe.y]),
    };
  }

  return current;
};

export const BetterCommitsDemo = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { window: chrome } = STYLE;

  const terminalHeight = Math.round((STYLE.terminal.width * 706) / 1458);
  const windowWidth = STYLE.terminal.width;
  const windowHeight = chrome.titleBarHeight + terminalHeight;

  const camera = cameraAt(frame);

  const entrance = spring({
    frame,
    fps,
    config: { damping: 200 },
    durationInFrames: STYLE.intro.frames,
  });
  const windowScale =
    camera.scale * interpolate(entrance, [0, 1], [STYLE.intro.from, 1]);
  const windowOpacity = interpolate(
    entrance,
    [0, 1],
    [STYLE.intro.fromOpacity, 1],
  );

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
        {/* Camera: the whole window is transformed, so the chrome and the clip move together. */}
        <div
          style={{
            transform: `translate(${camera.x}px, ${camera.y}px) scale(${windowScale})`,
            transformOrigin: "center center",
            opacity: windowOpacity,
            width: windowWidth,
          }}
        >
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

            <OffthreadVideo
              transparent
              muted
              src={staticFile(STYLE.terminal.src)}
              style={{
                display: "block",
                width: windowWidth,
                height: terminalHeight,
              }}
            />
          </div>
        </div>
      </AbsoluteFill>

      <AbsoluteFill
        style={{
          pointerEvents: "none",
          boxShadow: "inset 0 0 220px rgba(0, 0, 0, 0.55)",
        }}
      />
    </AbsoluteFill>
  );
};
