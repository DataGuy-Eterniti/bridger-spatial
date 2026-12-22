import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { AGENCIES, type BoardView } from "../scenarios/player";
import { activeExchange, KWARA_OUTLINE, NODES, nodeColor, type NodeId } from "./model";

export type CameraAction = "left" | "right" | "up" | "down" | "in" | "out" | "reset";

/** One disposable WebGL scene. No network loaders or external assets. */
export function createScene(host: HTMLDivElement, select: (id: NodeId) => void, failed: () => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor("#091820");
  renderer.domElement.setAttribute("aria-label", "Interactive 3D schematic of Kwara State. Drag to orbit, wheel to zoom. Select agencies using the buttons below.");
  renderer.domElement.tabIndex = 0;
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, .1, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.minDistance = 8;
  controls.maxDistance = 30;
  controls.minPolarAngle = .15;
  controls.maxPolarAngle = Math.PI / 2.15;
  controls.enablePan = true;
  controls.enableDamping = false;
  const reset = () => { camera.position.set(10, 13, 15); controls.target.set(0, 0, 0); controls.update(); };
  reset();
  scene.add(new THREE.HemisphereLight(0xd8f3ff, 0x182f30, 2.5));
  const sun = new THREE.DirectionalLight(0xffe6bb, 3);
  sun.position.set(-4, 10, 5); scene.add(sun);
  const grid = new THREE.GridHelper(34, 34, 0x2a515b, 0x18313b);
  grid.position.y = -.45; scene.add(grid);

  const shape = new THREE.Shape();
  KWARA_OUTLINE.forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
  shape.closePath();
  const land = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: .4, bevelEnabled: false }),
    new THREE.MeshStandardMaterial({ color: 0x224e50, roughness: .9, metalness: .15 }));
  land.rotation.x = -Math.PI / 2;
  land.position.y = -.2;
  scene.add(land);
  const perimeter = KWARA_OUTLINE.map(([x, z]) => new THREE.Vector3(x, .22, z));
  perimeter.push(perimeter[0].clone());
  scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(perimeter), new THREE.LineBasicMaterial({ color: 0x70a9a6 })));
  // Thin contour copies communicate an illustrative raised land surface, not measured elevation.
  for (const scale of [.78, .56, .34]) {
    const points = perimeter.map(p => new THREE.Vector3(p.x * scale, .24, p.z * scale));
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0x346766 })));
  }
  const textures: THREE.Texture[] = [];
  function label(text: string, x: number, y: number, z: number) {
    const canvas = document.createElement("canvas"); canvas.width = 384; canvas.height = 80;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#102832"; ctx.fillRect(0, 0, 384, 80);
    ctx.strokeStyle = "#53818b"; ctx.strokeRect(1, 1, 382, 78);
    ctx.fillStyle = "#ecf6f4"; ctx.font = "bold 32px monospace"; ctx.textAlign = "center";
    ctx.fillText(text, 192, 51);
    const texture = new THREE.CanvasTexture(canvas); textures.push(texture);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
    sprite.position.set(x, y, z); sprite.scale.set(2.4, .5, 1); scene.add(sprite);
  }
  const meshes = NODES.map(n => {
    const mat = new THREE.MeshStandardMaterial({ color: "#c6ef82", emissive: "#c6ef82", emissiveIntensity: .2 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(.65, n.position[1], .65), mat);
    mesh.position.set(n.position[0], .2 + n.position[1] / 2, n.position[2]);
    mesh.userData.id = n.id; scene.add(mesh);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.65, .65, .08, 6), new THREE.MeshStandardMaterial({ color: 0x4b7274 }));
    base.position.set(n.position[0], .28, n.position[2]); scene.add(base);
    label(n.name, n.position[0], n.position[1] + .9, n.position[2]);
    return mesh;
  });
  const hub = new THREE.Vector3(...NODES[0].position);
  const links = AGENCIES.map(id => {
    const end = new THREE.Vector3(...NODES.find(n => n.id === id)!.position);
    const mid = hub.clone().lerp(end, .5); mid.y += 2;
    const curve = new THREE.QuadraticBezierCurve3(hub, mid, end);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(36)), new THREE.LineBasicMaterial({ color: 0x57858c }));
    scene.add(line);
    const packet = new THREE.Mesh(new THREE.SphereGeometry(.095, 8, 6), new THREE.MeshBasicMaterial({ color: 0xd5ff95 }));
    packet.visible = false; scene.add(packet);
    return { id, curve, line, packet, active: false };
  });
  let frame = 0, playing = false, reduced = false, disposed = false, lastFrame = 0;
  const render = () => { if (!disposed && !document.hidden) renderer.render(scene, camera); };
  function animate(time: number) {
    frame = 0;
    if (!playing || reduced || document.hidden || disposed) return;
    if (time - lastFrame >= 32) {
      links.forEach(l => { if (l.active) l.packet.position.copy(l.curve.getPoint((time % 1600) / 1600)); });
      render(); lastFrame = time;
    }
    frame = requestAnimationFrame(animate);
  }
  function syncMotion() {
    cancelAnimationFrame(frame); frame = 0;
    links.forEach(l => { l.packet.visible = l.active && playing && !reduced; });
    render();
    if (playing && !reduced && !document.hidden && !disposed) frame = requestAnimationFrame(animate);
  }
  function resize() {
    const { width, height } = host.getBoundingClientRect();
    renderer.setSize(Math.max(1, width), Math.max(1, height));
    camera.aspect = Math.max(1, width) / Math.max(1, height); camera.updateProjectionMatrix(); render();
  }
  const observer = new ResizeObserver(resize); observer.observe(host);
  controls.addEventListener("change", render);
  const raycaster = new THREE.Raycaster();
  let down = { x: 0, y: 0 };
  const pointerDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
  const pointerUp = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5 || e.button !== 0) return;
    const rect = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1), camera);
    const hit = raycaster.intersectObjects(meshes)[0]; if (hit) select(hit.object.userData.id as NodeId);
  };
  function move(action: CameraAction) {
    if (action === "reset") reset();
    else {
      const spherical = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      if (action === "left") spherical.theta -= .15;
      if (action === "right") spherical.theta += .15;
      if (action === "up") spherical.phi -= .12;
      if (action === "down") spherical.phi += .12;
      if (action === "in") spherical.radius *= .85;
      if (action === "out") spherical.radius /= .85;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi, controls.minPolarAngle, controls.maxPolarAngle);
      spherical.radius = THREE.MathUtils.clamp(spherical.radius, controls.minDistance, controls.maxDistance);
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical)); controls.update();
    }
    render();
  }
  const keydown = (e: KeyboardEvent) => {
    const actions: Record<string, CameraAction> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", "+": "in", "=": "in", "-": "out", r: "reset", R: "reset" };
    if (actions[e.key]) { e.preventDefault(); move(actions[e.key]); }
    if (["w", "a", "s", "d"].includes(e.key.toLowerCase())) {
      e.preventDefault(); const k = e.key.toLowerCase();
      const offset = new THREE.Vector3(k === "a" ? -.4 : k === "d" ? .4 : 0, 0, k === "w" ? -.4 : k === "s" ? .4 : 0);
      camera.position.add(offset); controls.target.add(offset); controls.update(); render();
    }
  };
  const lost = (e: Event) => { e.preventDefault(); playing = false; syncMotion(); failed(); };
  renderer.domElement.addEventListener("pointerdown", pointerDown);
  renderer.domElement.addEventListener("pointerup", pointerUp);
  renderer.domElement.addEventListener("keydown", keydown);
  renderer.domElement.addEventListener("webglcontextlost", lost);
  document.addEventListener("visibilitychange", syncMotion);
  resize();
  return {
    move,
    update(view: BoardView, selected: NodeId, isPlaying: boolean, reduceMotion: boolean) {
      meshes.forEach(m => { const id = m.userData.id as NodeId; m.material.color.set(nodeColor(id, view)); m.material.emissive.copy(m.material.color); m.material.emissiveIntensity = id === selected ? .7 : .15; });
      links.forEach(l => { l.active = activeExchange(l.id, view); l.line.material.color.set(l.active ? "#c6ef82" : nodeColor(l.id, view)); });
      playing = isPlaying; reduced = reduceMotion; syncMotion();
    },
    dispose() {
      disposed = true; cancelAnimationFrame(frame); observer.disconnect(); controls.dispose();
      document.removeEventListener("visibilitychange", syncMotion);
      renderer.domElement.removeEventListener("pointerdown", pointerDown);
      renderer.domElement.removeEventListener("pointerup", pointerUp);
      renderer.domElement.removeEventListener("keydown", keydown);
      renderer.domElement.removeEventListener("webglcontextlost", lost);
      scene.traverse(obj => {
        const resource = obj as THREE.Mesh;
        resource.geometry?.dispose();
        if (resource.material) (Array.isArray(resource.material) ? resource.material : [resource.material]).forEach(m => m.dispose());
      });
      textures.forEach(t => t.dispose()); renderer.dispose(); renderer.domElement.remove();
    },
  };
}
