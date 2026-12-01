import { describe, expect, it } from "vitest";
import * as T from "three";
import { batchRetailOpaqueParts } from "./retailOpaqueBatch";

function primitive() {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Int16BufferAttribute([0,0,0,32767,0,0,0,32767,0],3,true));
  geometry.setAttribute("normal", new T.Int16BufferAttribute([0,0,32767,0,0,32767,0,0,32767],3,true));
  geometry.setAttribute("uv", new T.Uint16BufferAttribute([0,0,65535,0,0,65535],2,true));
  geometry.setIndex([0,1,2]);
  return geometry;
}

describe("opaque retail batching",()=>{
  it("keeps normalized source data, transforms, exact triangles, material, layers and shadow state",()=>{
    const root = new T.Group();
    root.position.set(20,6,20);
    root.rotation.y = .65;
    const subgroup=new T.Group(); subgroup.position.set(1,0,0);
    root.add(subgroup);
    const material=new T.MeshStandardMaterial({map:new T.Texture(), name:"cart paint"});
    const source=primitive();
    const one=new T.Mesh(source,material), two=new T.Mesh(source,material);
    two.position.x=3;
    one.castShadow=two.castShadow=true;
    one.receiveShadow=two.receiveShadow=true;
    one.layers.set(2); two.layers.set(2);
    subgroup.add(one,two);
    expect(batchRetailOpaqueParts(root)).toBe(1);
    const batched=root.children.find(o=>o instanceof T.Mesh) as T.Mesh;
    expect(batched.material).toBe(material);
    expect(batched.layers.mask).toBe(4);
    expect(batched.castShadow && batched.receiveShadow).toBe(true);
    expect(Array.from(batched.geometry.index!.array)).toEqual([0,1,2,3,4,5]);
    expect(batched.geometry.getAttribute("position").getX(1)).toBeCloseTo(2);
    expect(batched.geometry.getAttribute("position").getX(4)).toBeCloseTo(5);
    expect(batched.geometry.getAttribute("normal").getZ(4)).toBeCloseTo(1);
    expect(batched.geometry.getAttribute("uv").getX(4)).toBe(1);
    expect(source.getAttribute("position").getX(1)).toBe(1);
    expect(subgroup.children).toHaveLength(0);
  });

  it("never combines blended, mirrored, custom-depth or partial-draw primitives",()=>{
    const root = new T.Group(), opaque = new T.MeshStandardMaterial(), glass = new T.MeshPhysicalMaterial({transmission:1});
    const a = new T.Mesh(primitive(),opaque), mirrored = new T.Mesh(primitive(),opaque);
    mirrored.scale.x = -1;
    const customDepth=new T.Mesh(primitive(),opaque);
    customDepth.customDepthMaterial=new T.MeshDepthMaterial();
    const partial=new T.Mesh(primitive(),opaque);
    partial.geometry.setDrawRange(0,0);
    const g1=new T.Mesh(primitive(),glass), g2=new T.Mesh(primitive(),glass);
    root.add(a,mirrored,customDepth,partial,g1,g2);
    expect(batchRetailOpaqueParts(root)).toBe(0);
    expect(root.children).toEqual([a,mirrored,customDepth,partial,g1,g2]);
  });
});
