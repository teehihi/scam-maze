import { MathUtils } from "three";

/** Balance directional light and skylight without adding any light or rendering pass. */
export function saigonLightBalance(sunY: number, cloud: number, night: number) {
  const overcast = MathUtils.smoothstep(cloud, .28, .84);
  const aboveHorizon = MathUtils.smoothstep(sunY, -.035, .12);
  const daylight = (1 - night) * aboveHorizon;
  return {
    key: MathUtils.lerp(1, MathUtils.lerp(1.19, .66, overcast), daylight),
    sky: MathUtils.lerp(1, MathUtils.lerp(.82, 1.06, overcast), daylight),
    shadow: MathUtils.lerp(.62, MathUtils.lerp(.94, .51, overcast), daylight),
  };
}
