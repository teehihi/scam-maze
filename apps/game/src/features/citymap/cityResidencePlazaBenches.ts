import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { BenchSeat } from "../testbus/openworld/simulation/benchSeats";
import type { CityRect } from "./cityGen";
import { RESIDENCE_PLAZA_TREES } from "./cityResidencePlazaPlan";

type Style = "teak-backrest" | "curved-stone";
const PAVING_Y = .0917;
const DIMENSIONS = {
  "teak-backrest": { width: 1.92, depth: .56, top: .4725 },
  "curved-stone": { width: 2.24, depth: .66, top: .456 },
} satisfies Record<Style, { width: number; depth: number; top: number }>;

export const RESIDENCE_PLAZA_BENCHES = ([
  [0, Math.PI + .20, "teak-backrest"],
  [2, -.54, "curved-stone"],
  [4, Math.PI - .13, "curved-stone"],
  [7, Math.PI / 2, "teak-backrest"],
] as const).map(([index, angle, style]) => {
  const tree = RESIDENCE_PLAZA_TREES[index];
  const { width, depth } = DIMENSIONS[style];
  const distance = tree.baseRadius + depth / 2 + .31;
  return {
    index, style, width, depth,
    x: tree.x + Math.cos(angle) * distance,
    z: tree.z + Math.sin(angle) * distance,
    // The local front is +Z: seats face out, with space to enter from the ends.
    yaw: Math.PI / 2 - angle,
  };
});

type Seat = typeof RESIDENCE_PLAZA_BENCHES[number];
export function plazaBenchPoint(seat: Seat, u: number, v: number) {
  const s = Math.sin(seat.yaw), c = Math.cos(seat.yaw);
  return [seat.x + c * u + s * v, seat.z - s * u + c * v] as const;
}

/** The walk-up strip is on the open side only; no sitting through the flowerbed or from upper floors. */
export function residencePlazaSeatAt(x: number, y: number, z: number): BenchSeat | null {
  if (Math.abs(y - .16) > .45) return null;
  for (const seat of RESIDENCE_PLAZA_BENCHES) {
    const dx = x - seat.x, dz = z - seat.z;
    const c = Math.cos(seat.yaw), s = Math.sin(seat.yaw);
    const u = c * dx - s * dz, v = s * dx + c * dz;
    if (Math.abs(u) > seat.width / 2 - .08 || v < seat.depth / 2 + .15 || v > 1.35) continue;
    const offset = u < 0 ? -.41 : .41;
    const [sitX, sitZ] = plazaBenchPoint(seat, offset, seat.style === "teak-backrest" ? .056 : 0);
    const [standX, standZ] = plazaBenchPoint(seat, offset, .89);
    return {
      id: `song-xanh-bench-${seat.index}-${offset < 0 ? "left" : "right"}`,
      x: sitX, z: sitZ, top: PAVING_Y + DIMENSIONS[seat.style].top,
      // Camera world forward is local -Z, opposite the bench geometry's +Z.
      pose: { yaw: seat.yaw + Math.PI, standX, standZ },
    };
  }
  return null;
}

export function plazaBenchSolids(): CityRect[] {
  return RESIDENCE_PLAZA_BENCHES.flatMap(seat => Array.from({ length: 4 }, (_, i) => {
    const left = seat.width * (i / 4 - .5), right = left + seat.width / 4;
    const points = [left, right].flatMap(u => [-seat.depth / 2, seat.depth / 2].map(v => plazaBenchPoint(seat, u, v)));
    return {
      x0: Math.min(...points.map(([x]) => x)), x1: Math.max(...points.map(([x]) => x)),
      z0: Math.min(...points.map(([, z]) => z)), z1: Math.max(...points.map(([, z]) => z)),
    };
  }));
}

export function mountPlazaBenches(root: THREE.Group, materials: {
  wood: THREE.Material; steel: THREE.Material; stone: THREE.Material;
}, software: boolean) {
  for (const style of Object.keys(DIMENSIONS) as Style[]) {
    const pieces: Record<keyof typeof materials, THREE.BufferGeometry[]> = { wood: [], steel: [], stone: [] };
    const sites = RESIDENCE_PLAZA_BENCHES.filter(seat => seat.style === style);
    const curved = style === "curved-stone";
    const rounded = (w: number, h: number, d: number, r: number) =>
      new RoundedBoxGeometry(w, h, d, 1, r);
    const swept = (points: [number, number, number][], radius: number) =>
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), 12, radius, 6);
    const count = curved ? 5 : 4;
    for (let i = 0; i < count; i++) {
      const width = DIMENSIONS[style].width;
      if (curved) {
        const end = width / 2 - .007, halfDepth = .044, bend = .169, offset = -.05;
        const outline = new THREE.Shape();
        // Quadratic bows follow the side of the flowerbed. A small bevel catches
        // light on the timber edges without using separate caps or overlay meshes.
        outline.moveTo(-end, -(offset + bend + halfDepth));
        outline.quadraticCurveTo(0, -(offset - bend + halfDepth), end, -(offset + bend + halfDepth));
        outline.lineTo(end, -(offset + bend - halfDepth));
        outline.quadraticCurveTo(0, -(offset - bend - halfDepth), -end, -(offset + bend - halfDepth));
        outline.closePath();
        const plank = new THREE.ExtrudeGeometry(outline, {
          depth: .033, bevelEnabled: true, bevelThickness: .006, bevelSize: .006, bevelSegments: 1, curveSegments: 14,
        });
        // Default extrusion UVs are in metres; scale along the grain and repeat
        // across its width so each board shows wood rather than a flat color.
        const uv = plank.getAttribute("uv");
        for (let n = 0; n < uv.count; n++) uv.setXY(n, .5 + uv.getX(n) * .42, .5 + uv.getY(n) * 2.8);
        pieces.wood.push(plank.rotateX(-Math.PI / 2).translate(0, .417, (i - 2) * .102));
      } else pieces.wood.push(rounded(width, .047, .103, .013).translate(0, .445 + i * .004, (1.5 - i) * .112));
    }
    for (const side of [-1, 1]) {
      const x = side * (curved ? .69 : .67);
      if (curved) {
        pieces.stone.push(rounded(.24,.38,.46,.095).rotateY(side * -.18).translate(x,.19,.035));
        pieces.steel.push(rounded(.28,.05,.40,.012).translate(x,.392,.025));
      } else {
        pieces.steel.push(swept([[x,.02,.19],[x,.38,.19],[x,.425,.15],[x,.425,-.18],[x,.35,-.206],[x,.02,-.211]],.023));
        pieces.steel.push(swept([[x,.406,-.18],[x,.59,-.195],[x,.77,-.235],[x,.813,-.249]],.02));
        pieces.steel.push(swept([[x,.437,.178],[x,.621,.155],[x,.645,.10],[x,.645,-.10],[x,.63,-.19]],.019));
        pieces.steel.push(rounded(.10,.016,.34,.006).translate(x,.01,-.06));
      }
    }
    if (!curved) {
      for (let i = 0; i < 3; i++) {
        pieces.wood.push(rounded(1.92,.075,.036,.012).rotateX(-.20).translate(0,.625+i*.096,-.199-i*.021));
      }
    }
    for (const part of Object.keys(pieces) as (keyof typeof pieces)[]) {
      if (!pieces[part].length) continue;
      // Normalize indexing to merge rounded components, tubes and planks in one batch.
      const source = pieces[part].map(g => g.index ? g.toNonIndexed() : g);
      const geometry = mergeGeometries(source);
      for (const g of new Set([...source, ...pieces[part]])) g.dispose();
      if (!geometry) continue;
      const mesh = new THREE.InstancedMesh(geometry, materials[part], sites.length);
      const matrix = new THREE.Matrix4();
      for (const [i,{ x, z, yaw }] of sites.entries()) {
        mesh.setMatrixAt(i, matrix.makeRotationY(yaw).setPosition(x, PAVING_Y, z));
      }
      mesh.name = `residence-plaza-bench-${style}-${part}`;
      mesh.castShadow = mesh.receiveShadow = !software;
      mesh.computeBoundingSphere();
      root.add(mesh);
    }
  }
}
