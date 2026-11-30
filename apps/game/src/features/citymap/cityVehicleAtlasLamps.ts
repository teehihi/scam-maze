import * as THREE from "three";
import { mountRoundLamp, type RoundLampOptions } from "../testbus/openworld/simulation/vehicleLights";

type XYZ = readonly [number, number, number];
type Role = RoundLampOptions["role"];
type Lens = readonly [role: Role, name: string, point: XYZ, normal: XYZ, radius: number, aspect?: number];
type Profile = Readonly<Record<string, readonly Lens[]>>;

// These single-atlas models do not supply a lamp primitive or emissive texture. Positions/normals
// come from rays cast onto the actual housing in orthographic WebGL renders, in the named mesh's
// own coordinates. They remain correct after normalization, flips, LOD selection, or steering.
const PROFILES = {
  vario: {
    Body_draw: [
      ["head", "HeadL", [.1608,.1418,.7122], [.5391,.5429,.644], .041, 1.24],
      ["head", "HeadR", [-.156,.142,.7164], [-.5867,.51,.6291], .041, 1.24],
      ["tail", "Tail", [-.0001,.1972,-.8153], [-.0032,-.6976,-.7165], .041, .71],
      ["signal_left", "FrontL", [.2262,-.0085,.5643], [.7081,.6221,.3342], .023],
      ["signal_right", "FrontR", [-.2415,-.0094,.5343], [-.8088,.5233,.2683], .023],
      ["signal_left", "RearL", [.1407,.1281,-.6918], [.6442,-.3198,-.6948], .021],
      ["signal_right", "RearR", [-.1409,.1281,-.6926], [-.7089,-.2892,-.6433], .021],
    ],
  },
  vision: {
    Body_draw: [
      ["head", "Head", [.0001,.3047,.5217], [-.0884,.2583,.962], .064, .79],
      ["tail", "Tail", [.0001,.0522,-.8647], [.0509,.112,-.9924], .059, .49],
      ["signal_left", "FrontL", [.1171,.0439,.6479], [.3066,.4126,.8578], .023, 1.21],
      ["signal_right", "FrontR", [-.1169,.044,.6489], [-.336,.5588,.7582], .023, 1.21],
      ["signal_left", "RearL", [.1019,.0255,-.8246], [.8553,.2793,-.4364], .021],
      ["signal_right", "RearR", [-.1016,.0255,-.8252], [-.8846,.2829,-.3707], .021],
    ],
  },
  "bike-rider": {
    Chassis: [
      ["head", "HeadL", [.1205,-.0001,.7451], [-.0813,.7751,.6266], .036, 1.21],
      ["head", "HeadR", [-.1205,-.0001,.7454], [-.1278,.6543,.7453], .036, 1.21],
      ["tail", "TailL", [.2108,-.3241,-.8229], [.0908,.3543,-.9307], .029, .8],
      ["tail", "TailR", [-.1907,-.3248,-.8001], [.1158,.38,-.9177], .029, .8],
      ["signal_left", "FrontL", [.2108,-.0978,.6736], [.6481,-.4963,.5776], .023],
      ["signal_right", "FrontR", [-.2158,-.098,.6671], [-.6442,-.5209,.5601], .023],
      ["signal_left", "RearL", [.2359,-.2843,-.8101], [.0431,.2981,-.9535], .019],
      ["signal_right", "RearR", [-.2208,-.2852,-.7832], [.1522,.249,-.9565], .019],
    ],
  },
  // Van rear indicators are part of the shared material rather than separate meshes.
  "mula-van": {
    body_3: [
      ["signal_left", "RearL", [-.7332,1.0521,1.5865], [-.5742,.0026,.8187], .027, 1.46],
      ["signal_right", "RearR", [.5789,1.0524,1.601], [.1738,.0008,.9848], .027, 1.46],
    ],
  },
} as const satisfies Readonly<Record<string, Profile>>;

export type VehicleAtlasProfile = keyof typeof PROFILES;

/** Build on each template once; cloned chassis keep the same measured, non-floating lenses. */
export function mountAtlasVehicleLamps(model: THREE.Object3D, profile: VehicleAtlasProfile): number {
  model.updateWorldMatrix(true, true);
  const meshes: Profile = PROFILES[profile];
  let mounted = 0;
  for (const [name, lenses] of Object.entries(meshes)) {
    let mesh = model.getObjectByName(name);
    // GLTFLoader disambiguates repeated mesh names in separate pre-ridden LOD subtrees.
    if (!mesh) model.traverse((object) => {
      if (!mesh && object.name.startsWith(`${name}_`) && /^\d+$/.test(object.name.slice(name.length + 1))) mesh = object;
    });
    if (!(mesh instanceof THREE.Mesh)) continue;
    const worldScale = mesh.getWorldScale(new THREE.Vector3());
    const scale = Math.max(.01, (worldScale.x + worldScale.y + worldScale.z) / 3);
    for (const [role, suffix, position, normal, radius, aspect] of lenses) {
      const lampName = `AtlasLamp_${profile}_${suffix}`;
      if (mesh.getObjectByName(lampName)) continue;
      const facing = new THREE.Vector3(...normal).normalize();
      const lens = mountRoundLamp(mesh, {
        role, name: lampName, facing,
        position: new THREE.Vector3(...position).addScaledVector(facing, -.0015 / scale),
        radius: radius / scale,
        depth: .007 / scale,
      });
      if (aspect) lens.geometry.scale(1, 1, aspect);
      mounted++;
    }
  }
  return mounted;
}
