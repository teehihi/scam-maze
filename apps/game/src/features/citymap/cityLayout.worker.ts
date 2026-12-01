import type { CityRect } from "./cityGen";
import { buildSaigonLayout, type CityLayoutPhases, type CityLayoutReply } from "./cityLayoutData";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<readonly CityRect[]>) => void) | null;
  postMessage(reply: CityLayoutReply, transfer?: Transferable[]): void;
};

scope.onmessage = ({ data: protectedSolidRects }) => {
  try {
    const start = performance.now();
    const phases: CityLayoutPhases = {};
    const { urbanRoadPlan: _query, ...data } = buildSaigonLayout(protectedSolidRects,(label, ms) => { phases[label]=ms; });
    scope.postMessage({ data, computeMs: performance.now() - start, phases }, [data.walk.cells.buffer as ArrayBuffer]);
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
