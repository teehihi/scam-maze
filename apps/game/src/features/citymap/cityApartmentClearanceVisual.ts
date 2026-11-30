import * as THREE from "three";
import type { CityRect } from "./cityGen";
import type { CityApartmentClearance } from "./cityApartmentClearance";
import { hoardingMaterial, hoardingPanelMesh } from "./cityExtraLots";

function repeatMap(path: string, software: boolean) {
  const map = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/${path}`);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = software ? 2 : 8;
  return map;
}

function plotSign(headline: string, small: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 192;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#decf9e";
  pen.fillRect(0,0,512,192);
  pen.strokeStyle = "#703a2b";
  pen.lineWidth = 8;
  pen.strokeRect(7,7,498,178);
  pen.textAlign = "center";
  pen.fillStyle = "#702b22";
  pen.font = "800 38px Arial";
  pen.fillText(headline,256,86,455);
  pen.fillStyle = "#403b2e";
  pen.font = "600 26px Arial";
  pen.fillText(small,256,135,462);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map, roughness: .91 });
}

/** Reuse the existing steel scan; all site dressing is shared or batched and has no external assets. */
export function mountApartmentClearance(
  parent: THREE.Object3D, site: CityApartmentClearance, software: boolean, register: (r: CityRect) => void, clearanceOnly = true,
) {
  const root = new THREE.Group();
  root.name = "saigon-apartment-redevelopment";
  parent.add(root);
  const dummy = new THREE.Object3D();
  if (clearanceOnly) {
  const { x0, x1, z0, z1 } = site.parcel;
  const w = x1 - x0, d = z1 - z0;
  const floor = new THREE.PlaneGeometry(w, d, 22, 22);
  floor.rotateX(-Math.PI/2);
  const uv = floor.getAttribute("uv"), pos = floor.getAttribute("position");
  const colors = [];
  const color = new THREE.Color();
  for (let i = 0; i < uv.count; i += 1) {
    const x = pos.getX(i), z = pos.getZ(i);
    uv.setXY(i, x / 3.7, z / 3.7);
    const tone = (Math.sin(x * .21 + z * .11) * Math.cos(z * .31) +
      .39 * Math.sin(x * .48 + z * .57)) * .5 + .5;
    color.set("#74614b").lerp(new THREE.Color("#a69375"), tone);
    colors.push(color.r,color.g,color.b);
  }
  floor.setAttribute("color", new THREE.Float32BufferAttribute(colors,3));
  const plot = new THREE.Mesh(floor, new THREE.MeshStandardMaterial({
    map: repeatMap("testbus/ow/images/q1/clay_plaster-map.webp", software), vertexColors: true, roughness: .99,
  }));
  plot.position.set((x0+x1)/2, .042, (z0+z1)/2);
  plot.receiveShadow = !software;
  root.add(plot);

  const steel = hoardingMaterial(software);
  steel.color.set("#e1dfc7");
  const postMat = new THREE.MeshStandardMaterial({ color: "#655c4e", roughness: .82, metalness: .20 });
  const signMat = plotSign("MẶT BẰNG ĐÃ GIẢI TỎA", "KHU VỰC RÀO CHẮN · KHÔNG PHẬN SỰ MIỄN VÀO");
  const runs = [
    { x: x0, z: z1, length: w, yaw: 0 },
    { x: x1, z: z0, length: w, yaw: Math.PI },
    { x: x0, z: z0, length: d, yaw: -Math.PI / 2 },
    { x: x1, z: z1, length: d, yaw: Math.PI / 2 },
  ];
  const h = 2.48, baseY = .035;
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(.08,h+.09,.10), postMat,
    runs.reduce((n,run) => n + Math.ceil(run.length/3),0));
  let index = 0;
  for (const {x,z,length,yaw} of runs) {
    const dx = Math.cos(yaw), dz = -Math.sin(yaw);
    const endX = x + length * dx, endZ = z + length * dz;
    register({ x0: Math.min(x,endX)-.10, x1: Math.max(x,endX)+.10,
      z0: Math.min(z,endZ)-.10, z1: Math.max(z,endZ)+.10 });
    const count = Math.ceil(length / 3);
    for (let i=0; i<count; ++i) {
      const along = length * i / count;
      dummy.position.set(x + along * dx, baseY + h / 2, z + along * dz);
      dummy.updateMatrix();
      posts.setMatrixAt(index++,dummy.matrix);
    }
    const spans = Math.ceil(length / 25);
    for (let i=0; i<spans; ++i) {
      const start = i * length / spans;
      const sheet = new THREE.Mesh(hoardingPanelMesh(length/spans + .013,h),steel);
      sheet.name = "apartment-clearance-hoarding";
      sheet.position.set(x+start*dx,baseY,z+start*dz);
      sheet.rotation.y = yaw;
      sheet.castShadow = sheet.receiveShadow = !software;
      root.add(sheet);
    }
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.65,.995),signMat);
    board.position.set(x+length*.43*dx+Math.sin(yaw)*.059,1.48,z+length*.43*dz+Math.cos(yaw)*.059);
    board.rotation.y = yaw;
    root.add(board);
  }
  posts.instanceMatrix.needsUpdate = true;
  posts.castShadow = !software;
  root.add(posts);
  }

  const noticeMat = plotSign("KHU NHÀ CHỜ GIẢI TỎA", "NHÀ ĐÃ BÀN GIAO");
  const noticeGeometry = new THREE.PlaneGeometry(1.04,.39);
  const shutter = new THREE.MeshStandardMaterial({
    map: repeatMap("testbus/ow/images/drive-look/tin-map.webp", software), color: "#786e5e", roughness: .92,
  });
  const shutterGeo = new THREE.PlaneGeometry(1,1);
  const shutters = new THREE.InstancedMesh(shutterGeo,shutter,site.homes.length);
  site.homes.forEach((home,i) => {
    const alongX = home.facing === "n" || home.facing === "s";
    const yaw = home.facing === "n" ? Math.PI : home.facing === "s" ? 0 :
      home.facing === "w" ? -Math.PI/2 : Math.PI/2;
    const x = alongX ? (home.x0+home.x1)/2 : home.facing === "w" ? home.x0 : home.x1;
    const z = !alongX ? (home.z0+home.z1)/2 : home.facing === "n" ? home.z0 : home.z1;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const width = alongX ? home.x1-home.x0 : home.z1-home.z0;
    dummy.position.set(x+.2*dx,1.22,z+.2*dz);
    dummy.rotation.y = yaw;
    dummy.scale.set(Math.min(2.6,width*.68),2.17,1);
    dummy.updateMatrix();
    shutters.setMatrixAt(i,dummy.matrix);
    if (i%4 !== 1) return;
    const notice = new THREE.Mesh(noticeGeometry,noticeMat);
    notice.position.set(x+.228*dx,1.66,z+.228*dz);
    notice.rotation.y = yaw;
    root.add(notice);
  });
  shutters.instanceMatrix.needsUpdate = true;
  root.add(shutters);
}
