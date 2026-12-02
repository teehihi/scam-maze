// Live rotating circular Saigon GPS radar for Chapter 1 & the open-world street mode.
// Fits identically inside the circular ring slot of `ChapterStatusCluster`, replacing the
// indoor "No Signal" disc the moment the player steps out of Room 6.07 onto Hẻm 462/14.
import React, { useEffect, useRef } from "react";
import type { StoryNpcRadarBlip } from "../../testbus/openworld/simulation/storyNpcs";
import type { SaigonRoute } from "./saigonRoutePlanner";
import { SAIGON_ROADS } from "./saigonRoads";
import { MAP_INK, MAP_POI_ART, type ArtPlace } from "./saigonMapPalette";
import type { MinimapLayer, SaigonMinimapMap } from "./saigonMinimapMap";

export interface SaigonRadarData {
  position: { x: number; z: number };
  /** Clockwise heading in degrees where 0 = north (-Z). */
  headingDeg: number;
  busPosition?: { x: number; z: number } | null;
  npcBlips?: readonly StoryNpcRadarBlip[];
  dogThreat?: { x: number; z: number } | null;
  questPin?: { x: number; z: number; label: string } | null;
  zone?: string | null;
  district?: string | null;
  /** Immutable street surface and building data for the current world mount. */
  map?: SaigonMinimapMap;
  navigation?: SaigonRoute | null;
}

export interface SaigonMinimapProps {
  radar: SaigonRadarData;
  /** Accessible label. */
  label: string;
  /** North compass letter (default "N"). */
  north?: string;
  /** Diameter in CSS px (matches `ChapterStatusHud` DISC = 148). */
  size?: number;
  /** Visible radar radius in metres. */
  radiusM?: number;
}

const LANDMARKS = [
  { id: "room", x: 22, z: -16.8, color: "#b9a5f5", label: "6.07" },
  { id: "bitexco", x: 94, z: -186, color: "#b9a5f5", label: "Q.1" },
  { id: "landmark81", x: 26, z: -356, color: "#38bdf8", label: "L81" },
] as const;

const COLORS = {
  bg: MAP_INK.ground,
  avenue: MAP_INK.road,
  boulevard: MAP_INK.road,
  alley: MAP_INK.sidewalk,
  centerline: "rgba(243, 239, 228, 0.14)",
  grid: "rgba(185, 165, 245, 0.06)",
};

const MAP_LAYERS = [
  ["park", MAP_INK.park],
  ["water", MAP_INK.water],
  ["island", MAP_INK.island],
  ["sidewalk", MAP_INK.sidewalk],
  ["road", MAP_INK.road],
  ["building", MAP_INK.building],
] as const satisfies readonly (readonly [MinimapLayer, string])[];

function lerpAngleRad(from: number, to: number, alpha: number): number {
  let diff = ((to - from + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * alpha;
}

export const SaigonMinimap: React.FC<SaigonMinimapProps> = ({
  radar,
  label,
  north = "N",
  size = 148,
  radiusM = 58,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveRef = useRef(radar);
  liveRef.current = radar;

  useEffect(() => {
    const cv = canvasRef.current;
    const ctx = cv?.getContext?.("2d");
    if (!cv || !ctx) return;
    const art=new Map<ArtPlace,HTMLImageElement>();
    for(const [key,src] of Object.entries(MAP_POI_ART)) {
      const icon=new Image();
      icon.src=src;
      art.set(key as ArtPlace,icon);
    }

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(size * dpr);
    cv.height = Math.round(size * dpr);

    const r = size / 2;
    const scale = r / radiusM;
    let smoothX = liveRef.current.position.x;
    let smoothZ = liveRef.current.position.z;
    let smoothYaw = (-liveRef.current.headingDeg * Math.PI) / 180;
    let raf = 0;
    let previousMap: ReturnType<SaigonMinimapMap["neighborhood"]> | undefined;
    const mapPaths = new Map<MinimapLayer, Path2D>();
    let routeRef: SaigonRoute|null = null;
    let routePath: Path2D | undefined;

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const cur = liveRef.current;
      const targetYaw = (-cur.headingDeg * Math.PI) / 180;
      // Smooth 60fps interpolation over 8Hz engine snapshots
      smoothX += (cur.position.x - smoothX) * 0.24;
      smoothZ += (cur.position.z - smoothZ) * 0.24;
      smoothYaw = lerpAngleRad(smoothYaw, targetYaw, 0.24);

      const fx = -Math.sin(smoothYaw);
      const fz = -Math.cos(smoothYaw);
      const rx = -fz;
      const rz = fx;
      const toScreen = (wx: number, wz: number): [number, number] => [
        r + ((wx - smoothX) * rx + (wz - smoothZ) * rz) * scale,
        r - ((wx - smoothX) * fx + (wz - smoothZ) * fz) * scale,
      ];

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      ctx.save();
      ctx.beginPath();
      ctx.arc(r, r, r - 1.5, 0, Math.PI * 2);
      ctx.clip();

      // Base dark urban surface
      ctx.fillStyle = COLORS.bg;
      ctx.fillRect(0, 0, size, size);

      if (cur.map) {
        // Transform one cached Path2D per material, not every street vertex on every frame.
        const view = cur.map.neighborhood(smoothX, smoothZ, radiusM);
        if (view !== previousMap) {
          previousMap = view;
          mapPaths.clear();
          for (const [layer] of MAP_LAYERS) {
            const path = new Path2D();
            for (const poly of view[layer]) {
              path.moveTo(poly[0][0], poly[0][1]);
              for (let i=1;i<poly.length;i++) path.lineTo(poly[i][0], poly[i][1]);
              path.closePath();
            }
            mapPaths.set(layer,path);
          }
        }
        ctx.save();
        ctx.transform(rx*scale, -fx*scale, rz*scale, -fz*scale,
          r - (smoothX*rx + smoothZ*rz)*scale, r + (smoothX*fx + smoothZ*fz)*scale);
        for (const [layer,color] of MAP_LAYERS) {
          const path = mapPaths.get(layer)!;
          ctx.fillStyle = color;
          ctx.fill(path);
          if (layer === "building") {
            ctx.strokeStyle = MAP_INK.roofEdge;
            ctx.lineWidth = .6 / scale;
            ctx.stroke(path);
          }
        }
        ctx.restore();
      } else {
        // Architectural street network
        ctx.lineCap = "round";
        for (const seg of SAIGON_ROADS) {
          const [x0, y0] = toScreen(seg.x0, seg.z0);
          const [x1, y1] = toScreen(seg.x1, seg.z1);
          ctx.strokeStyle =
            seg.kind === "avenue"
              ? COLORS.avenue
              : seg.kind === "alley"
                ? COLORS.alley
                : COLORS.boulevard;
          ctx.lineWidth = Math.max(2.6, seg.widthM * scale);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();

          if (seg.kind !== "alley") {
            ctx.strokeStyle = COLORS.centerline;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.stroke();
          }
        }

      }

      if (cur.navigation?.points.length) {
        if (routeRef!==cur.navigation || !routePath) {
          routeRef=cur.navigation;
          routePath=new Path2D();
          const [start,...rest]=routeRef.points;
          routePath.moveTo(start.x,start.z);
          for (const p of rest) routePath.lineTo(p.x,p.z);
        }
        ctx.save();
        ctx.transform(rx*scale,-fx*scale,rz*scale,-fz*scale,
          r-(smoothX*rx+smoothZ*rz)*scale,r+(smoothX*fx+smoothZ*fz)*scale);
        ctx.lineCap="round"; ctx.lineJoin="round";
        ctx.strokeStyle=MAP_INK.routeOutline; ctx.lineWidth=5.4/scale; ctx.stroke(routePath);
        ctx.strokeStyle=MAP_INK.route; ctx.lineWidth=2.9/scale; ctx.stroke(routePath);
        ctx.restore();
        const {x,z}=cur.navigation.destination;
        const [px,py]=toScreen(x,z);
        ctx.beginPath(); ctx.arc(px,py,3.4,0,Math.PI*2);
        ctx.fillStyle="#eefbff"; ctx.fill();
      }

      // Keep the former range rings faint and above the mapped surfaces.
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 1;
      for (const frac of [0.36, 0.7]) {
        ctx.beginPath();
        ctx.arc(r, r, r * frac, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Subtle forward camera sight cone
      const coneGrad = ctx.createRadialGradient(r, r, 2, r, r, r * 0.56);
      coneGrad.addColorStop(0, "rgba(205, 188, 255, 0.20)");
      coneGrad.addColorStop(1, "rgba(205, 188, 255, 0)");
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(r, r);
      ctx.arc(r, r, r * 0.56, -Math.PI * 0.72, -Math.PI * 0.28);
      ctx.closePath();
      ctx.fill();

      // The three illustrated stickers stay upright while radar geometry rotates.
      for(const poi of cur.map?.artworkPlaces??[]) {
        const icon=art.get(poi.key);
        if(!icon?.complete||!icon.naturalWidth)continue;
        const [x,y]=toScreen(poi.marker.x,poi.marker.z);
        const d=Math.hypot(x-r,y-r);
        if(d<18||d>r-13)continue;
        ctx.drawImage(icon,x-11,y-18,22,22);
      }

      // Clamped landmark markers (home 6.07, Bitexco, Landmark 81)
      const edgeR = r - 11;
      for (const lm of LANDMARKS) {
        let [lx, ly] = toScreen(lm.x, lm.z);
        const dx = lx - r;
        const dy = ly - r;
        const dist = Math.hypot(dx, dy);
        const clamped = dist > edgeR;
        if (clamped) {
          lx = r + (dx / dist) * edgeR;
          ly = r + (dy / dist) * edgeR;
        }
        ctx.fillStyle = lm.color;
        ctx.globalAlpha = clamped ? 0.55 : 0.92;
        ctx.beginPath();
        ctx.arc(lx, ly, clamped ? 2.4 : 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Live Bus 06 transit beacon
      if (cur.busPosition) {
        let [bx, by] = toScreen(cur.busPosition.x, cur.busPosition.z);
        const dx = bx - r;
        const dy = by - r;
        const dist = Math.hypot(dx, dy);
        const clamped = dist > edgeR;
        if (clamped) {
          bx = r + (dx / dist) * edgeR;
          by = r + (dy / dist) * edgeR;
        }
        ctx.fillStyle = "#34d399";
        ctx.strokeStyle = "#062b1f";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(bx - 3.5, by - 2.5, 7, 5, 1.5);
        ctx.fill();
        ctx.stroke();
      }

      // Live Story NPC diamonds (subtle lavender pulse when close)
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.004);
      if (cur.npcBlips) {
        for (const npc of cur.npcBlips) {
          const [nx, ny] = toScreen(npc.x, npc.z);
          const dist = Math.hypot(nx - r, ny - r);
          if (dist > r - 7) continue;
          if (dist < r * 0.48) {
            ctx.strokeStyle = `rgba(185, 165, 245, ${(0.22 + 0.22 * pulse).toFixed(2)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(nx, ny, 4.8 + pulse * 1.4, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.fillStyle = "#b9a5f5";
          ctx.strokeStyle = "#171521";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(nx, ny - 3.6);
          ctx.lineTo(nx + 3.2, ny);
          ctx.lineTo(nx, ny + 3.6);
          ctx.lineTo(nx - 3.2, ny);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }

      // Tracked objective is distinct from a moving bus/NPC. The edge arrow still points toward
      // the real anchor when the destination is outside the radar radius.
      if (cur.questPin) {
        let [x, y] = toScreen(cur.questPin.x, cur.questPin.z);
        const dx = x - r, dy = y - r, distance = Math.hypot(dx, dy);
        const edge = edgeR - 6;
        const far = distance > edge;
        if (far) { x = r + dx * edge / distance; y = r + dy * edge / distance; }
        ctx.save();
        ctx.translate(x, y);
        if (far) ctx.rotate(Math.atan2(dy, dx) + Math.PI / 2);
        ctx.fillStyle = "#d9c7ff";
        ctx.strokeStyle = "#30204f";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(5, far ? 5 : 0);
        if (far) ctx.lineTo(0, 2);
        else ctx.lineTo(0, 6);
        ctx.lineTo(-5, far ? 5 : 0);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
        ctx.restore();
      }

      // Red hostile dog beacon tracks the actual pursuit actor, then vanishes on settlement.
      if (cur.dogThreat) {
        let [x, y] = toScreen(cur.dogThreat.x, cur.dogThreat.z);
        const dx = x - r, dy = y - r, range = Math.hypot(dx, dy);
        if (range > edgeR) { x = r + dx / range * edgeR; y = r + dy / range * edgeR; }
        ctx.strokeStyle = "#ff8a82";
        ctx.lineWidth = .9;
        ctx.globalAlpha = .35 + pulse * .35;
        ctx.beginPath();
        ctx.arc(x, y, 7.8 + pulse * 1.4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#ff514d";
        ctx.strokeStyle = "#3a1113";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(x, y, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Player heading chevron (always points straight ahead / up)
      ctx.fillStyle = "#f3efe4";
      ctx.strokeStyle = "#171521";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(r, r - 7.5);
      ctx.lineTo(r + 5.5, r + 5.8);
      ctx.lineTo(r, r + 2.8);
      ctx.lineTo(r - 5.5, r + 5.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Subtle inner vignette shadow for depth
      const vig = ctx.createRadialGradient(r, r, r * 0.62, r, r, r);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(0,0,0,0.45)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, size, size);

      ctx.restore();

      // Cardinal North pip on the rim
      const nx = r - fx * (r - 10);
      const ny = r + fz * (r - 10);
      ctx.fillStyle = "#13121e";
      ctx.beginPath();
      ctx.arc(nx, ny, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f3efe4";
      ctx.font = "700 9.5px 'Barlow Condensed', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(north, nx, ny + 0.5);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [size, radiusM, north]);

  return (
    <div
      role="img"
      aria-label={radar.questPin ? `${label} · ${radar.questPin.label}` : label}
      data-quest-pin={radar.questPin?.label}
      data-testid="minimap-saigon-live"
      data-dog-chase={radar.dogThreat ? "true" : undefined}
      className="pointer-events-none relative shrink-0 rounded-full border-2 border-[#f3efe4]/75 bg-[#13121e] shadow-[0_0_0_3px_rgba(0,0,0,0.4),0_6px_22px_rgba(0,0,0,0.65)]"
      style={{ width: size, height: size }}
    >
      <canvas ref={canvasRef} aria-hidden="true" style={{ width: size, height: size }} className="rounded-full" />
    </div>
  );
};
