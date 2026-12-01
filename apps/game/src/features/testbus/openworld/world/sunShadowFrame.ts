import { Vector3, type DirectionalLight } from "three";

const COVERAGE_STEP = 12;
/** Keep 80 m tower roof casters in the light frustum even near noon. */
export const SUN_SHADOW_SETBACK = 110;
const MIN_SUN_ANGLE_DOT = Math.cos(0.35 * Math.PI / 180);

/** Move coverage in coarse world cells without moving shadow texels across the world within a fixed sun angle. */
export class SunShadowFrame {
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly look = new Vector3();
  private readonly renderedLook = new Vector3();
  private x = 0;
  private z = 0;
  private renderedX = Infinity;
  private renderedZ = Infinity;

  position(sun: DirectionalLight, focus: Vector3, towardLight: Vector3) {
    this.x = Math.round(focus.x / COVERAGE_STEP) * COVERAGE_STEP;
    this.z = Math.round(focus.z / COVERAGE_STEP) * COVERAGE_STEP;
    this.look.copy(towardLight).normalize();

    // Same right/up basis as Three's directional shadow camera. Both the light
    // and its target translate together; only the time-of-day vector may turn it.
    const cam = sun.shadow.camera;
    this.right.crossVectors(cam.up, this.look);
    if (this.right.lengthSq() < 1e-12) this.right.set(1, 0, 0);
    this.right.normalize();
    this.up.crossVectors(this.look, this.right).normalize();
    const target = sun.target.position.set(this.x, 0, this.z);
    const texelX = (cam.right - cam.left) / (cam.zoom * sun.shadow.mapSize.x);
    const texelY = (cam.top - cam.bottom) / (cam.zoom * sun.shadow.mapSize.y);
    const u = target.dot(this.right), v = target.dot(this.up);
    target.addScaledVector(this.right, Math.round(u / texelX) * texelX - u)
      .addScaledVector(this.up, Math.round(v / texelY) * texelY - v);
    sun.position.copy(target).addScaledVector(this.look, SUN_SHADOW_SETBACK);
    sun.target.updateMatrixWorld();
  }

  needsRefresh() {
    return this.x !== this.renderedX || this.z !== this.renderedZ || this.look.dot(this.renderedLook) < MIN_SUN_ANGLE_DOT;
  }

  recordRender() {
    this.renderedX = this.x;
    this.renderedZ = this.z;
    this.renderedLook.copy(this.look);
  }

  invalidate() {
    this.renderedX = Infinity;
  }
}
