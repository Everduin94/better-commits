import { Composition } from "remotion";
import { COMPOSITION, BetterCommitsDemo } from "./Demo";

/**
 * `durationInFrames` is a prop because render.sh knows the length of the clip it just keyed and passes
 * it in. The default is the length of a clean recording of the tape, so the studio still plays.
 */
export type DemoProps = { durationInFrames: number };

export const RemotionRoot = () => (
  <Composition
    id={COMPOSITION.id}
    component={BetterCommitsDemo}
    defaultProps={{ durationInFrames: COMPOSITION.durationInFrames }}
    durationInFrames={COMPOSITION.durationInFrames}
    fps={COMPOSITION.fps}
    width={COMPOSITION.width}
    height={COMPOSITION.height}
    calculateMetadata={({ props }) => ({
      durationInFrames: props.durationInFrames,
    })}
  />
);
