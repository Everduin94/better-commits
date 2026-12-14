import { Composition } from "remotion";
import { COMPOSITION, BetterCommitsDemo, DemoProps } from "./Demo";

/**
 * Everything that depends on the recording — its length and its size — comes in as props, because
 * render.sh measures them off the clip it just recorded. The defaults are what a clean recording of
 * the tape produces, so the studio still plays.
 */
export const DEFAULT_PROPS: DemoProps = {
  durationInFrames: COMPOSITION.durationInFrames,
  terminalWidth: 1656,
  terminalHeight: 884,
};

export const RemotionRoot = () => (
  <Composition
    id={COMPOSITION.id}
    component={BetterCommitsDemo}
    defaultProps={DEFAULT_PROPS}
    durationInFrames={COMPOSITION.durationInFrames}
    fps={COMPOSITION.fps}
    width={COMPOSITION.width}
    height={COMPOSITION.height}
    calculateMetadata={({ props }) => ({
      durationInFrames: props.durationInFrames,
    })}
  />
);
