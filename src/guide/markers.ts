import * as THREE from "three";

interface Place {
  x: number;
  y: number;
  z: number;
}

interface Picture {
  clientWidth: number;
  clientHeight: number;
}

const point = new THREE.Vector3();

/** Draws the key to press beside the thing it is for. */
export function placeUseMarker(element: HTMLElement, at: Place, camera: THREE.Camera) {
  camera.updateMatrixWorld();
  point.set(at.x, at.y, at.z).project(camera);
  // Keep it clear of the edges and of the dialogue when standing very close.
  const across = Math.min(0.8, Math.max(0.2, point.x / 2 + 0.5));
  const down = Math.min(0.62, Math.max(0.2, 0.5 - point.y / 2));
  element.style.left = `${across * 100}%`;
  element.style.top = `${down * 100}%`;
}

/** The marker that leads to the next place. At the edge of the picture it turns into an arrow. A `label` replaces the name and distance. */
export class WayMarker {
  private shown: Place | null = null;

  place(element: HTMLElement, next: (Place & { name: string; label?: string }) | null, hidden: boolean, camera: THREE.PerspectiveCamera, picture: Picture, dt: number) {
    element.hidden = !next || hidden;
    if (!next) this.shown = null;
    if (!next || hidden) return;
    // Slide from one place to the next, so the eye can follow it.
    const shown = (this.shown ??= { x: next.x, y: next.y, z: next.z });
    const slide = 1 - Math.exp(-dt * 7);
    shown.x += (next.x - shown.x) * slide;
    shown.y += (next.y - shown.y) * slide;
    shown.z += (next.z - shown.z) * slide;
    camera.updateMatrixWorld();
    const seen = point.set(shown.x, shown.y, shown.z).applyMatrix4(camera.matrixWorldInverse);
    const behind = seen.z > -0.1;
    let across = seen.x;
    let up = seen.y * 0.3 - Math.abs(seen.z) * 0.08;
    if (!behind) {
      seen.applyMatrix4(camera.projectionMatrix);
      across = seen.x;
      up = seen.y;
    }
    const outside = behind || Math.abs(across) > 0.86 || up > 0.8 || up < -0.42;
    if (outside) {
      // Pushed to the edge of an ellipse that stays clear of the dialogue.
      const size = Math.hypot(across / 0.82, up / (up > 0 ? 0.74 : 0.36)) || 1;
      if (behind || size > 1) {
        across /= size;
        up /= size;
      }
    }
    element.classList.toggle("outside", outside);
    element.style.transform = `translate(${((across + 1) / 2) * picture.clientWidth}px, ${((1 - up) / 2) * picture.clientHeight}px)`;
    const [icon, label] = [element.children[0] as SVGElement, element.children[1]];
    icon.style.transform = outside ? `rotate(${Math.atan2(across * camera.aspect, up)}rad)` : "";
    const metres = Math.round(Math.hypot(next.x - camera.position.x, next.y - camera.position.y, next.z - camera.position.z));
    const text = next.label ?? `${next.name}, ${metres} m`;
    if (label.textContent !== text) label.textContent = text;
  }
}
