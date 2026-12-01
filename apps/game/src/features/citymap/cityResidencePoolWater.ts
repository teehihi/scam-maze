import * as T from "three";
import { POOL_LAMP_LENS_Y, POOL_POSTS, RESIDENCE_POOL_GARDEN } from "./cityResidenceAccess";
import { RESIDENCE_LEVELS, RESIDENCE_TOWERS, TOWER_HALF } from "./cityResidencePlan";
import { mountPoolBankReflection } from "./cityResidencePoolReflection";
import { RESIDENCE_POOL_BUBBLERS, RESIDENCE_POOL_ENTRY as ENTRY, RESIDENCE_POOL_MAIN_AERATORS, RESIDENCE_POOL_ISLANDS, RESIDENCE_POOL_SURFACE_Y as WATER_SURFACE_Y } from "./cityResidenceAmenitiesPlan";
import { growPoolOutline, poolGroundGeometry, poolOutlineShape, poolSpanAt, roundPoolPlanter, type PoolBasin } from "./cityResidencePoolShape";

const CANOPY_COUNT=RESIDENCE_POOL_GARDEN.length+RESIDENCE_POOL_ISLANDS.length;
const WATER_ASSET = `${import.meta.env.BASE_URL}assets/saigon/residences/pool/`;
const vertex = /* glsl */`
  varying vec3 vPoolWorld;
  #include <fog_pars_vertex>
  void main() {
    vec4 local = vec4(position, 1.0);
    vPoolWorld = (modelMatrix * local).xyz;
    vec4 mvPosition = modelViewMatrix * local;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;
const fragment = /* glsl */`
  varying vec3 vPoolWorld;
  uniform sampler2D rippleNormal;
  uniform sampler2D causticField;
  uniform vec2 mainAerators[${RESIDENCE_POOL_MAIN_AERATORS.length}];
  uniform sampler2D poolReflectionMap;
  uniform mat4 poolReflectionVP;
  uniform float poolReflectionReady;
  uniform vec4 poolBounds;
  uniform vec2 waterDepths;
  uniform sampler2D bankWidth;
  uniform float sunShelf;
  uniform vec2 splashOrigins[${RESIDENCE_POOL_BUBBLERS.length}];
  uniform float poolTime;
  uniform float poolNight;
  uniform vec3 poolSunDir;
  uniform float poolCloud;
  uniform float poolOvercast;
  uniform vec2 reflectedTowers[${RESIDENCE_TOWERS.length}];
  uniform vec3 poolCanopy[${CANOPY_COUNT}];
  uniform vec2 poolLamps[${POOL_POSTS.length}];
  #include <fog_pars_fragment>

  float tileHash(vec2 cell) {
    return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
  }

  void main() {
    vec2 world = vPoolWorld.xz;
    vec3 V = normalize(cameraPosition - vPoolWorld);
    vec2 p = world - poolBounds.xy;
    vec2 size = poolBounds.zw - poolBounds.xy;
    vec2 uv = p / size;
    vec2 banks=texture2D(bankWidth,vec2(clamp(uv.y,0.0,1.0),.5)).rg*size.x;
    float bankDist=max(0.0,min(min(p.x-banks.x,banks.y-p.x),min(p.y,size.y-p.y)));
    float night = smoothstep(0.1, 0.9, poolNight);
    float dayFinish = smoothstep(.20,.60,poolSunDir.y)*(1.0-night);
    float overcast = poolOvercast;
    // Direct sunlight can be weak while the broad sky still lights and reflects.
    // Hold the richer wave field and bank silhouettes through an overcast dusk.
    float daylightOptics = max(dayFinish,overcast);
    float cycle = poolTime / 1800.0;
    float phase = cycle * 6.2831853;

    // Low-frequency wave slopes plus two capillary layers. Integer phase cycles
    // preserve continuity at the scene clock wrap; no simulation or render target.
    vec2 d0 = vec2(.935,.355), d1 = vec2(-.36,.933), d2 = vec2(.69,-.724);
    vec2 swell = .038*d0*cos(dot(p,d0)*5.1-1190.0*phase)
               + .025*d1*cos(dot(p,d1)*8.8-1567.0*phase)
               + .014*d2*cos(dot(p,d2)*12.2-1729.0*phase);
    vec2 n0 = texture2D(rippleNormal, p * .49 + cycle * vec2(79.0,-41.0)).rg*2.0-1.0;
    vec2 n1 = texture2D(rippleNormal, vec2(-p.y,p.x)*.83 + cycle * vec2(47.0,59.0)).rg*2.0-1.0;
    float pixelSpan = max(length(dFdx(p)),length(dFdy(p)));
    swell *= 1.0-smoothstep(.11,.55,pixelSpan);
    float wind = .93 + .18*poolCloud;
    vec2 smallRipples = n0*.24 + vec2(n1.y,-n1.x)*.14;
    vec2 windChop = vec2(0.0);
    vec2 dayRipples = smallRipples*.82;
    if (daylightOptics > .001 && pixelSpan < .28) {
      // Wind runs along the pool, but the crest spacing and strength vary across
      // it. Use world coordinates so adjacent basins share airflow, not a UV loop.
      vec2 windDir = vec2(.47,.8827), crossWind = vec2(-.8827,.47);
      float along = dot(world,windDir), across = dot(world,crossWind);
      float packet = .68+.32*sin(along*1.31+across*1.77-67.0*phase);
      float bend = sin(across*5.5+along*1.4-97.0*phase)
        +.45*sin(across*9.1-along*2.1+83.0*phase);
      float primary = cos(along*19.8+bend*1.38-1961.0*phase);
      float secondary = cos(along*26.1+across*11.2+1.11*sin(across*1.63-79.0*phase)-2473.0*phase);
      float tertiary = cos(along*12.6-across*4.7+.66*sin(along*2.35+across*1.22)-1433.0*phase);
      // Attenuate frequencies individually near the horizon instead of letting
      // subpixel crests shimmer when the player pans.
      float a0=1.0-smoothstep(.050,.200,pixelSpan);
      float a1=1.0-smoothstep(.042,.151,pixelSpan);
      float a2=1.0-smoothstep(.076,.28,pixelSpan);
      windChop = packet*(windDir*(.089*primary*a0+.073*secondary*a1+.050*tertiary*a2)
        +crossWind*(.037*secondary*a1-.032*tertiary*a2));
      vec2 fine = (n0*.15+vec2(n1.y,-n1.x)*.10)*(1.0-smoothstep(.055,.29,pixelSpan));
      dayRipples = swell*.43 + fine + windChop;
    }
    vec2 slope = mix(swell+smallRipples,dayRipples,daylightOptics)*wind;
    if(sunShelf>.5){
      for(int i=0;i<${RESIDENCE_POOL_BUBBLERS.length};i++){
        vec2 jetDelta=world-splashOrigins[i];
        float d=length(jetDelta);
        slope+=jetDelta/max(d,.01)*(.032*cos(d*21.0-phase*1290.0))
          *(1.-smoothstep(.22,1.36,d))*smoothstep(.016,.12,d);
      }
    }

    if(sunShelf<.5 && world.x>240.1 && world.y>48.0 && world.y<52.65 && pixelSpan<.22){
      for(int i=0;i<${RESIDENCE_POOL_MAIN_AERATORS.length};i++){
        vec2 fromJet=world-mainAerators[i];
        float d=length(fromJet);
        float wake=(1.0-smoothstep(.16,.93,d))*smoothstep(.018,.09,d);
        slope+=fromJet/max(d,.02)*(.048*cos(d*25.0-phase*1830.0+float(i)*2.4))*wake;
      }
    }

    slope *= mix(.57,1.0,smoothstep(.0,.20,bankDist));
    vec3 N = normalize(vec3(slope.x,1.0,slope.y));

    // The scanline map follows the authored banks. Intersect the refracted
    // ray with the sloped tile floor or approximate the nearest curved wall.
    float depth = mix(waterDepths.x,waterDepths.y,smoothstep(.04,.78,uv.y));
    const float stepsZ=${ENTRY.z.toFixed(2)}, stepsHalf=${ENTRY.halfWidth.toFixed(2)}, stepBow=${ENTRY.bow.toFixed(2)};
    float acrossStep=abs(world.y-stepsZ)/stepsHalf;
    float stairX=p.x-banks.x-stepBow*max(0.0,1.0-acrossStep*acrossStep);
    float stairMask=(1.0-smoothstep(.94,1.04,acrossStep))*(1.0-smoothstep(${ENTRY.treads[3].edge},${ENTRY.treads[3].edge+.06},stairX));
    if(sunShelf>.5 && stairMask>.001){
      // The opaque water reconstructs the floor optically; sample the same
      // elevations as the modeled stairs rather than hiding them under a wash.
      float tread=${(WATER_SURFACE_Y-ENTRY.treads[1].y).toFixed(3)};
      tread+=${(ENTRY.treads[1].y-ENTRY.treads[2].y).toFixed(3)}*smoothstep(.38,.42,stairX);
      tread+=${(ENTRY.treads[2].y-ENTRY.treads[3].y).toFixed(3)}*smoothstep(.74,.78,stairX);
      depth=mix(depth,tread,stairMask);
    }
    vec3 bent = refract(-V,N,1.0/1.333);
    float floorTravel=depth/max(.40,-bent.y);
    float endTravel=max(0.0,mix(p.y,size.y-p.y,step(0.0,bent.z)))/max(.0001,abs(bent.z));
    float travel0=min(floorTravel,endTravel);
    vec2 aim=p+bent.xz*travel0;
    vec2 hitBanks=texture2D(bankWidth,vec2(clamp(aim.y/size.y,0.0,1.0),.5)).rg*size.x;
    float nearDelta=bankDist;
    float endDelta=min(aim.x-hitBanks.x,hitBanks.y-aim.x);
    bool sideHit=endDelta<-.003;
    float travel=sideHit ? travel0*clamp(nearDelta/max(.006,nearDelta-endDelta),0.0,1.0) : travel0;
    vec2 hitXZ=p+bent.xz*travel;
    float hitDepth=-bent.y*travel;
    vec2 mosaicAt=hitXZ+poolBounds.xy;
    float wallShade=1.0;
    if(sideHit){mosaicAt=vec2(hitXZ.y,hitDepth);wallShade=.79;}
    else if(endTravel<floorTravel){mosaicAt=vec2(hitXZ.x,hitDepth);wallShade=.84;}
    vec2 grid=mosaicAt*5.75;
    float aa = max(.012,min(.32,pixelSpan*mix(3.9,2.3,dayFinish)));
    float tileEdge = max(abs(fract(grid.x)-.5),abs(fract(grid.y)-.5));
    float grout = smoothstep(.456-aa,.485+aa,tileEdge)*(1.0-smoothstep(.16,.32,aa));
    float variation = mix(1.0,tileHash(floor(grid))*.30+.85,1.0-smoothstep(.09,.32,aa));
    vec3 coolMosaic = mix(vec3(.094,.39,.485)*variation,vec3(.32,.52,.55),grout*.72);
    // Soft gray-green ceramic under the water rather than a cyan floor and a cyan veil.
    vec2 tile = floor(grid);
    float weave = mod(tile.x + tile.y, 2.0);
    float glaze = mix(tileHash(tile),weave,.44);
    vec3 enamel = mix(vec3(.035,.19,.22),vec3(.34,.61,.59),glaze);
    enamel = mix(enamel,vec3(.184,.338,.327),smoothstep(.10,.31,aa));
    vec3 stoneMosaic = mix(enamel,vec3(.27,.40,.357),grout*.65);
    // The bands are ceramic inlays sampled on the bent floor ray, not a surface decal.
    vec2 shelfPoint=hitXZ+poolBounds.xy;
    vec2 bay=(shelfPoint-vec2(231.56,68.24))*vec2(1.0,.58);
    float radius=length(bay);
    float inlay=max(1.-smoothstep(.085,.160,abs(radius-1.70)),
      (1.-smoothstep(.055,.109,abs(radius-2.10)))*.72);
    float percent=smoothstep(1.04,2.98,shelfPoint.x-230.8);
    vec3 shelfTile=mix(vec3(.153,.36,.31),vec3(.51,.70,.58),glaze*.62+.22);
    shelfTile=mix(shelfTile,vec3(.035,.275,.246),inlay*(.62+percent*.27));
    shelfTile=mix(shelfTile,vec3(.42,.62,.545),grout*.54);
    if(sunShelf>.5 && !sideHit && stairMask>.001){
      float hitAcross=abs(shelfPoint.y-stepsZ)/stepsHalf;
      float off=hitXZ.x-hitBanks.x-stepBow*max(0.0,1.0-hitAcross*hitAcross);
      float mask=(1.0-smoothstep(.95,1.03,hitAcross))*(1.-smoothstep(1.11,1.17,off));
      float lip=min(abs(off-.40),min(abs(off-.76),abs(off-1.12)));
      float trim=(1.0-smoothstep(.012,.031,lip))*mask;
      float faces=1.0-smoothstep(.020,.088,min(abs(off-.43),min(abs(off-.79),abs(off-1.15))));
      shelfTile=mix(shelfTile,vec3(.43,.61,.54)*variation,mask*.46);
      shelfTile=mix(shelfTile,vec3(.057,.235,.235),trim*.77);
      shelfTile*=1.0-faces*.27*mask;
    }
    vec3 mosaic = mix(mix(coolMosaic,stoneMosaic,dayFinish),shelfTile,sunShelf)*wallShade;

    // Caustics follow the ray hit, bend with the ripples, and dim under cloud and depth.
    vec2 lightHit = hitXZ-poolSunDir.xz*(hitDepth*.42)+slope*.40;
    float c0 = texture2D(causticField,lightHit*.71+cycle*vec2(-29.0,17.0)).r;
    float c1 = texture2D(causticField,vec2(lightHit.y,-lightHit.x)*.49+cycle*vec2(19.0,23.0)).r;
    float caustic = smoothstep(.16,.91,c0*.66+c1*.34);
    float direct = smoothstep(.02,.32,poolSunDir.y)*(1.0-.82*poolCloud);
    vec3 extinction = mix(mix(vec3(1.03,.32,.20),vec3(.82,.37,.29),dayFinish),vec3(.94,.43,.53),overcast);
    vec3 absorption = exp(-extinction*travel);
    vec3 diffuseMosaic = mix(vec3(dot(mosaic,vec3(.2126,.7152,.0722))),mosaic,.66);
    mosaic = mix(mosaic,diffuseMosaic*vec3(.83,1.10,.97),overcast);
    float floorLight = mix(mix(.80,.68,dayFinish),.51,overcast)
      +caustic*mix(.94,.75,dayFinish)*direct*(1.0-.88*overcast)/(1.0+hitDepth*.44);
    vec3 body = mosaic*absorption*floorLight;
    vec3 scatter = mix(vec3(.013,.132,.180),vec3(.033,.118,.138),dayFinish);
    body += mix(scatter,vec3(.026,.112,.103),overcast)*(1.0-absorption);
    body *= mix(.84,1.0,smoothstep(.00,.24,bankDist));
    body += vec3(.020,.061,.042)*sunShelf*direct*(1.0-.82*overcast);

    float line = 1.0-smoothstep(.15,.36,abs(uv.x-.89));
    float nightPools = (.20+caustic*.26)*(.32+.68*line);
    body = mix(body,body*.19+vec3(.018,.19,.31)*nightPools,night);

    float fresnel = 0.020 + 0.98 * pow(1.0 - max(0.0, dot(V, N)), 5.0);
    vec3 ray = reflect(-V, N);
    float altitude = smoothstep(-0.02, 0.85, ray.y);
    vec3 blueSky = mix(vec3(0.25, 0.39, 0.52), vec3(0.061, 0.22, 0.46), altitude);
    vec3 daySky = mix(vec3(.26,.337,.42),vec3(.09,.235,.43),altitude);
    blueSky = mix(blueSky,daySky,dayFinish);
    blueSky = mix(blueSky, vec3(.35,.40,.43), smoothstep(.35,.93,poolCloud)*.68);
    // Approximate the reflected sky as broad, gray-blue radiance. The remaining
    // low sun shifts the horizon softly rather than tinting the entire pool cyan.
    float horizonSun = .5 + .5*dot(ray.xz,poolSunDir.xz);
    vec3 cloudHorizon = mix(vec3(.138,.169,.218),vec3(.247,.221,.219),horizonSun);
    vec3 graySky = mix(cloudHorizon,vec3(.184,.207,.244),altitude);
    blueSky = mix(blueSky,graySky,overcast);
    vec3 reflectedSky = mix(blueSky, vec3(0.038, 0.080, 0.16) * (0.61 + altitude * 0.39), night);

    if(daylightOptics > .001 && ray.y > .001) {
      // A low-frequency reflection proxy of the actual residential blocks. Ray
      // position and waves move the silhouette without rendering the district again.
      const vec2 halfBlock = vec2(${TOWER_HALF.x.toFixed(1)},${TOWER_HALF.z.toFixed(1)});
      const float roof = ${RESIDENCE_LEVELS[RESIDENCE_LEVELS.length-1].y.toFixed(2)};
      vec2 raySign = 2.0*step(vec2(0.0),ray.xz)-1.0;
      vec2 invDirection = raySign/max(vec2(.0001),abs(ray.xz));
      float nearest = 1.e4;
      vec3 building = vec3(0.0);
      float buildingMask = 0.0;
      for(int k=0;k<${RESIDENCE_TOWERS.length};k++){
        vec2 toCenter = reflectedTowers[k]-world;
        vec2 start = (toCenter-halfBlock*raySign)*invDirection;
        vec2 end = (toCenter+halfBlock*raySign)*invDirection;
        float entry = max(start.x,start.y);
        float exitAt = min(end.x,end.y);
        float above = ray.y*entry + vPoolWorld.y;
        if(entry>0.0 && entry<nearest && exitAt>entry && above<roof) {
          nearest = entry;
          float facadeU = start.x>start.y ? world.y+ray.z*entry : world.x+ray.x*entry;
          float storeys = sin(6.28318*(above/3.10+.08));
          float panes = sin(6.28318*(facadeU/4.15));
          float blur = 1.0-smoothstep(10.0,100.0,entry);
          float glass = .47 + blur*(.21*storeys+.15*panes);
          building = mix(vec3(.46,.45,.42),vec3(.067,.105,.14),glass);
          building = mix(building, mix(vec3(.23,.228,.224),vec3(.052,.078,.099),glass),overcast);
          buildingMask = smoothstep(0.0,2.2,min(exitAt-entry,roof-above))*daylightOptics;
        }
      }
      reflectedSky = mix(reflectedSky,building,buildingMask*.88);
    }

    // Project the real bank trees into a cheap reflected canopy field without a second render.
    vec2 reflectedOnCanopy = world + ray.xz * (3.28 / max(.18,ray.y));
    vec2 sunTrace = world + poolSunDir.xz * (3.28/max(.27,poolSunDir.y));
    float reflectedLeaves=0.0;
    float canopyShade=0.0;
    for(int i=0;i<${CANOPY_COUNT};i++){
      vec2 canopy=poolCanopy[i].xy;
      float r2=poolCanopy[i].z*poolCanopy[i].z;
      vec2 rayDelta=reflectedOnCanopy-canopy, sunDelta=sunTrace-canopy;
      float canopyMask = 1.0-smoothstep(r2*.34,r2*1.13,dot(rayDelta,rayDelta));
      // A finite-height bank crown still reflects at grazing angles. Approximate
      // its soft silhouette with closest approach to a vertically stretched crown.
      vec3 ray3 = ray*vec3(1.0,1.35,1.0);
      vec3 center = vec3(canopy.x-world.x,4.05,canopy.y-world.y);
      center.y *= 1.35;
      float crownT = max(0.0,dot(center,ray3)/max(.01,dot(ray3,ray3)));
      vec3 crownGap = center-ray3*crownT;
      float crownMask = (1.0-smoothstep(r2*.21,r2*1.04,dot(crownGap,crownGap)))*step(.01,crownT);
      reflectedLeaves=max(reflectedLeaves,mix(canopyMask,max(canopyMask*.40,crownMask),daylightOptics));
      canopyShade=max(canopyShade,1.0-smoothstep(r2*.28,r2*1.15,dot(sunDelta,sunDelta)));
    }
    float leafBreakup=smoothstep(.19,.80,c0*.62+c1*.38);
    vec3 leafReflection=mix(vec3(.047,.081,.053),vec3(.059,.076,.069),overcast);
    reflectedSky=mix(reflectedSky,mix(leafReflection,vec3(.012,.026,.027),night),
      reflectedLeaves*(.67+leafBreakup*.22)*smoothstep(-.05,.29,ray.y));
    body*=1.0-canopyShade*mix(mix(.28,.45,dayFinish),.21,overcast)*(1.0-night);

    if (poolReflectionReady > .5 && dayFinish > .001) {
      vec4 uvh=poolReflectionVP*vec4(vPoolWorld,1.0);
      vec2 reflectUv=uvh.xy/max(uvh.w,.001)+(slope-windChop*.17)*vec2(.19,.24);
      vec2 room=min(reflectUv,1.0-reflectUv);
      float border=smoothstep(.006,.062,min(room.x,room.y))*step(.001,uvh.w);
      vec4 bank=texture2D(poolReflectionMap,clamp(reflectUv,.002,.998));
      // The render target is premultiplied at antialiased foliage edges.
      vec3 scenery=bank.rgb/max(bank.a,.05);
      reflectedSky=mix(reflectedSky,scenery,bank.a*border*dayFinish*.89);
    }
    // Follow the same direction as the rendered moon disc, not a painted streak on the surface.
    vec3 moonDir=normalize(-poolSunDir);
    float moonAlignment=max(0.0,dot(N,normalize(V+moonDir)));
    float sunAlignment=max(0.0,dot(N,normalize(V+normalize(poolSunDir))));
    vec2 away=world-cameraPosition.xz;
    float lane=pow(max(.0,dot(away/max(.002,length(away)),normalize(moonDir.xz+vec2(.0001)))),11.0);
    float glint=pow(moonAlignment,34.0)*.095 + pow(moonAlignment,123.0)*.92 + pow(moonAlignment,530.0)*1.7;
    float moonLight=night*smoothstep(-.07,.11,moonDir.y)*pow(1.0-clamp(poolCloud,.0,.95),2.2);
    float sunLight=(1.0-night)*smoothstep(.06,.30,poolSunDir.y)*(1.0-.86*poolCloud);
    reflectedSky+=vec3(.78,.84,1.0)*glint*lane*moonLight*(.65+leafBreakup*.57);
    reflectedSky+=vec3(1.0,.89,.65)*(pow(sunAlignment,88.0)*.13+pow(sunAlignment,365.0)*1.10)
      *sunLight*(1.0-.90*overcast)*(1.0-reflectedLeaves*.78)*mix(1.0,.56,dayFinish);
    // Night reflections originate at the installed fixtures instead of a repeated stripe.
    vec3 lampBounce = vec3(0.0);
    if(night > .01 && ray.y > .04){
      vec2 atLampHeight = world + ray.xz*(${(POOL_LAMP_LENS_Y-WATER_SURFACE_Y).toFixed(3)}/max(.13,ray.y));
      for(int i=0;i<${POOL_POSTS.length};i++){
        vec2 diff = atLampHeight - poolLamps[i];
        float core = 1.0-smoothstep(.03,1.16,dot(diff,diff));
        lampBounce += vec3(.58,.32,.10)*core*core;
      }
    }
    // Preserve the nominal Fresnel reflection; nearby waves read the floor, while
    // the oblique far surface catches a little more sky and the bank silhouette.
    float bankReflection = fresnel + (1.0-fresnel)*mix(dayFinish*.13,.22,overcast)*smoothstep(.32,.92,1.0-V.y);
    vec3 colour=mix(body,reflectedSky+lampBounce*night,clamp(bankReflection,0.0,0.98));
    // Windward facets briefly catch bright sky against the darker back faces.
    // Gate by grazing view, cloud and shadow; do not paint white stripes on the floor.
    float crest = smoothstep(.038,.133,dot(windChop,V.xz));
    float crestLight = crest*daylightOptics*(1.0-.69*poolCloud)*(1.0-.71*canopyShade)*mix(1.0,.30,overcast)
      *smoothstep(.12,.91,1.0-V.y);
    colour += vec3(.14,.174,.20)*crestLight;
    colour+=vec3(.80,.87,1.0)*glint*lane*moonLight*.19;
    gl_FragColor = vec4(colour,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

// Clear weather (.18) and deep night keep their original tuning. Fade during
// transitions, with the standard overcast preset (.68) near full diffuse light.
function poolOvercastWeight(cloud: number, darkness: number) {
  return T.MathUtils.smoothstep(cloud,.38,.72)*(1-T.MathUtils.smoothstep(darkness,.10,.75));
}

export function mountResidencePoolWater(parent:T.Object3D, pools:readonly PoolBasin[], software = false) {
  const loader = new T.TextureLoader();
  const tiled = (name:string) => {
    const t = loader.load(WATER_ASSET + name);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.colorSpace = T.NoColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const rippleNormal = tiled("water-surface-normal.webp");
  const causticField = tiled("water-caustics.webp");
  const mainAerators=RESIDENCE_POOL_MAIN_AERATORS.map(({x,z})=>new T.Vector2(x,z));
  const time = {value:0}, night = {value:0}, cloud={value:.27}, overcast={value:0};
  const sun={value:new T.Vector3(.4,.51,-.68).normalize()};
  const canopy=[...RESIDENCE_POOL_GARDEN.map(([x,z],i)=>new T.Vector3(x,z,i>3?1.8:2.45)),
    ...RESIDENCE_POOL_ISLANDS.map(({x,z,scale})=>new T.Vector3(x,z,2.15*scale))];
  const towers=RESIDENCE_TOWERS.map(({x,z})=>new T.Vector2(x,z));
  const lamps=POOL_POSTS.map(([x,z])=>new T.Vector2(x,z));
  if (!pools.length) return () => {};
  const reflectionBounds=pools.reduce<Pick<PoolBasin,"x0"|"x1"|"z0"|"z1">>((a,b)=>({
    x0:Math.min(a.x0,b.x0), z0:Math.min(a.z0,b.z0),
    x1:Math.max(a.x1,b.x1), z1:Math.max(a.z1,b.z1),
  }),pools[0]);
  const bank=mountPoolBankReflection(parent,reflectionBounds,WATER_SURFACE_Y);
  pools.forEach((r,i) => {
    const width=192, scan=new Uint8Array(width*4);
    for(let j=0;j<width;j++){
      const [lo,hi]=poolSpanAt(r,T.MathUtils.lerp(r.z0,r.z1,(j+.5)/width));
      scan[j*4]=Math.round(T.MathUtils.clamp((lo-r.x0)/(r.x1-r.x0),0,1)*255);
      scan[j*4+1]=Math.round(T.MathUtils.clamp((hi-r.x0)/(r.x1-r.x0),0,1)*255);
      scan[j*4+3]=255;
    }
    const banks=new T.DataTexture(scan,width,1);
    banks.magFilter=banks.minFilter=T.LinearFilter;banks.needsUpdate=true;
    const material = new T.ShaderMaterial({
      name:"ResidencePool/LayeredWavesAndOptics",
      vertexShader:vertex, fragmentShader:fragment, fog:true,
      uniforms:{
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        ...bank.input, poolReflectionReady:{value:0},
        rippleNormal:{value:rippleNormal}, causticField:{value:causticField},
        mainAerators:{value:mainAerators},
        poolBounds:{value:new T.Vector4(r.x0,r.z0,r.x1,r.z1)},
        bankWidth:{value:banks},sunShelf:{value:i===0?0:1},
        splashOrigins:{value:RESIDENCE_POOL_BUBBLERS.map(({x,z,dx,dz})=>new T.Vector2(x+dx,z+dz))},
        waterDepths:{value:i===0?new T.Vector2(.78,1.58):new T.Vector2(.125,.238)},
        poolTime:time,poolNight:night,poolSunDir:sun,poolCloud:cloud,poolOvercast:overcast,poolCanopy:{value:canopy},poolLamps:{value:lamps},reflectedTowers:{value:towers},
      },
    });
    // City graph teardown also disposes these named texture properties.
    Object.assign(material,{residenceRippleMap:rippleNormal,residenceCausticMap:causticField,residenceBankMap:banks});
    const holes=i===0&&pools.length>1?[
      growPoolOutline(pools[1],.17),
      ...RESIDENCE_POOL_ISLANDS.map(p=>roundPoolPlanter(p.x,p.z,p.radius-.045)),
    ]:[];
    const g = poolGroundGeometry(poolOutlineShape(r,holes));
    const mesh = new T.Mesh(g,material);
    mesh.position.y=WATER_SURFACE_Y;
    mesh.name = i === 0 ? "residence-pool-25m-water" : "residence-pool-kids-water";
    if(i===0) material.addEventListener("dispose",()=>bank.dispose());
    if(!software) bank.apply(mesh,()=>night.value<.87 && sun.value.y>.20);
    parent.add(mesh);
  });
  return (elapsed:number, darkness:number, sunDirection?:T.Vector3, cloudCover?:number) => {
    time.value = elapsed;
    night.value = darkness;
    if(sunDirection)sun.value.copy(sunDirection);
    if(cloudCover!==undefined&&Number.isFinite(cloudCover))cloud.value=T.MathUtils.clamp(cloudCover,0,1);
    overcast.value=poolOvercastWeight(cloud.value,night.value);
  };
}
