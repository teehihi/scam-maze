export type GroupAnimal = "dove" | "sparrow" | "butterfly" | "ulysses-butterfly";
export interface WildlifeGroupSpot {
  x: number;
  z: number;
  radius: number;
  phase: number;
  altitude?: number;
}
export interface WildlifeGroupPose {
  x: number;
  z: number;
  y: number;
  yaw: number;
  pitch: number;
}

const DOVE_OFFSETS = [[0, 0], [-.43, -.46], [.50, -.73], [-.86, -1.08], [.68, -1.51]] as const;

/** Park flocks read clearly; the occasional little group out on the street stays sparse. */
export function wildlifeGroupSize(kind: GroupAnimal, park: boolean, software: boolean): number {
  if (!park) return 2;
  if (kind === "dove") return software ? 3 : 5;
  return 3;
}

export function updateWildlifeGroupPose(
  kind: GroupAnimal, spot: WildlifeGroupSpot, member: number, time: number, out: WildlifeGroupPose,
): void {
  const t = time + spot.phase;
  out.x = spot.x;
  out.z = spot.z;
  out.pitch = 0;
  if (kind === "dove") {
    // A wider circuit lets the flock travel briskly without pivoting in place over the lawn.
    const radius = Math.max(2.8,spot.radius*1.73);
    const turn = t * .67;
    const tx = Math.cos(turn), tz = -Math.sin(turn)*.76;
    const speed = Math.hypot(tx,tz);
    const [side, back] = DOVE_OFFSETS[member % DOVE_OFFSETS.length];
    const sway = .065*Math.sin(t*1.7+member*2.4);
    out.x += Math.sin(turn)*radius + ((side+sway)*tz + back*tx)/speed;
    out.z += Math.cos(turn)*radius*.76 + (-(side+sway)*tx + back*tz)/speed;
    out.y = .76 + 1.55*(.5+.5*Math.sin(turn+.55-member*.06)) + (member%2)*.09;
    out.pitch = -.1*Math.cos(turn+.55-member*.06);
    out.yaw = Math.atan2(tx,tz);
    return;
  }
  if (kind === "sparrow") {
    // The supplied sparrow has no rig; the flock forages together with staggered ground hops.
    const beat = Math.floor(t / 1.45);
    const hop = Math.max(0, Math.min(1, (t % 1.45 - .76 - member*.083)/.26));
    const from = beat*2.39996;
    const to = (beat+1)*2.39996;
    const dx = Math.cos(to)-Math.cos(from), dz = Math.sin(to)-Math.sin(from);
    const angle = spot.phase + member * 2.094395;
    out.x += (Math.cos(from)+dx*hop)*spot.radius + Math.cos(angle)*.28;
    out.z += (Math.sin(from)+dz*hop)*spot.radius*.6 + Math.sin(angle)*.28;
    out.y = Math.sin(hop*Math.PI)*.125;
    out.yaw = Math.atan2(dx,dz);
    out.pitch = hop > 0 && hop < 1 ? -.14 * Math.sin(hop*Math.PI*2) : .07*Math.sin(t*10+member);
    return;
  }
  // Butterflies congregate near a shared flower patch but don't fly in formation.
  const angle = t*.92 + member*2.094395 + .33*Math.sin(t*1.8+member);
  const angularSpeed = .92 + .594*Math.cos(t*1.8+member);
  const wobble = t*2.35 + member*1.74;
  const radius = spot.radius*(.73 + .15*Math.sin(wobble));
  const radialSpeed = spot.radius*.15*2.35*Math.cos(wobble);
  const dx = -Math.sin(angle)*radius*angularSpeed + Math.cos(angle)*radialSpeed;
  const dz = Math.cos(angle)*radius*angularSpeed + Math.sin(angle)*radialSpeed;
  out.x += Math.cos(angle)*radius + Math.cos(t*.47)*spot.radius*.22;
  out.z += Math.sin(angle)*radius*.77 + Math.sin(t*.47)*spot.radius*.22;
  out.y = (spot.altitude ?? .75) + .16*Math.sin(t*2.6+member*1.58);
  out.yaw = Math.atan2(dx-Math.sin(t*.47)*spot.radius*.22*.47, dz*.77+Math.cos(t*.47)*spot.radius*.22*.47);
}
