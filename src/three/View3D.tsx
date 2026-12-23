// Vista 3D del plano, como la del artefacto: muros con tapa oscura, suelos por zona, sol con sombras,
// vistas General y Cenital, muros bajos (corte a 120 cm) y nombres de las estancias. También la visita
// virtual: la cámara, a la altura de los ojos, entra por la puerta y recorre las estancias; y el paseo
// libre, en primera persona, con el teclado, el ratón o el dedo.
// Se carga aparte (import dinámico) para que Three.js no pese al abrir la aplicación.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { downloadBlob } from '../ui/download';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { diffWallsCached } from '../model/diff';
import { num2 } from '../model/format';
import { ObrasLegend } from '../editor/ObrasLegend';
import { roomAt } from '../model/rooms';
import type { Bounds } from '../model/plan';
import { useEditor, versionPlan } from '../state/editor';
import { CUT_HEIGHT, type Model3D } from './model3d';
import { selectFloor, type FloorInfo, type Materials } from './scene';
import { applyPalette, getEngine, groupFor, modelFor, type Engine } from './engine';
import { buildTimeline, planTour, samplePose, type Timeline, type Tour } from '../model/tour';
import { TourRecorder, videoMime } from './recorder';
import { TourBar, type TourControls, type TourUi } from './TourBar';
import { collide, keysInput, MAX_PITCH, placeAt, stepWalk, tiltPitch, walkSetup, type WalkPose, type WalkSetup, type WalkState } from '../model/walk';
import type { Vec } from '../model/types';
import { rotate } from '../model/geometry';
import { drawMap, mapToPlan, miniMap, paintMap, type MiniMap } from './minimap';
import { WalkBar, type WalkControls, type WalkUi } from './WalkBar';

type Preset = 'general' | 'cenital';

interface Label {
  el: HTMLElement;
  pos: THREE.Vector3;
  name: string;
  area: string;
}

/** Visita en marcha: dónde va (t, en segundos) y cómo. */
interface TourRun {
  tour: Tour;
  tl: Timeline;
  t: number;
  playing: boolean;
  rate: number;
  /** Instante del último fotograma, para avanzar lo que ha pasado. */
  last: number;
  rec: TourRecorder | null;
  onFrame(t: number, stop: number): void;
  onEnd(): void;
}

/** Paseo en marcha: dónde está, hacia dónde mira y qué se está pulsando. */
interface WalkRun {
  st: WalkState;
  /** Mirada arriba (positivo) o abajo, en radianes. */
  pitch: number;
  keys: Set<string>;
  stick: Vec | null;
  /** Ir a un punto del suelo (doble clic): de dónde a dónde, desde cuándo y en cuánto (s). */
  glide: { from: Vec; to: Vec; t0: number; dur: number } | null;
  last: number;
  setup: WalkSetup;
  map: MiniMap;
  /** Lo fijo del plano pequeño, ya dibujado (se rehace si cambia el tamaño o el tema). */
  mapBase: HTMLCanvasElement | null;
  onMove(run: WalkRun): void;
}

interface Ctx {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  sun: THREE.DirectionalLight;
  ground: THREE.Mesh;
  mats: Materials;
  model: THREE.Group | null;
  labels: Label[];
  bounds: Bounds | null;
  request: () => void;
  goTo: (preset: Preset, instant?: boolean) => void;
  render: () => void;
  tour: TourRun | null;
  tourBegin: (run: TourRun) => void;
  tourEnd: () => void;
  walk: WalkRun | null;
  walkBegin: (run: WalkRun) => void;
  walkEnd: () => void;
}

const FOV = 35;
/** En la visita: campo de visión, altura de los ojos y mirada un poco hacia abajo. */
const TOUR_FOV = 62;
const EYE = 160;
const PITCH = (-7 * Math.PI) / 180;
/** En el paseo: cuánto gira la vista por píxel arrastrado. */
const LOOK = (0.2 * Math.PI) / 180;
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Centro y tamaño del plano (en cm), con un mínimo para planos vacíos o muy pequeños. */
function frame(b: Bounds | null) {
  if (!b) return { cx: 500, cz: 400, size: 1200 };
  return { cx: (b.minX + b.maxX) / 2, cz: (b.minY + b.maxY) / 2, size: Math.max(400, b.maxX - b.minX, b.maxY - b.minY) };
}

export default function View3D() {
  const hostRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const ctxRef = useRef<Ctx | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const draft = useEditor((s) => s.doc.plan);
  const v3d = useEditor((s) => s.v3d);
  const obrasPlan = useEditor((s) => s.obrasPlan);
  const selection = useEditor((s) => s.selection);
  const request = useEditor((s) => s.v3dRequest);
  // Los avisos que salen aquí (por ejemplo, «Obras» sin versiones), como en el plano.
  const notice = useEditor((s) => s.notice);
  const versions = useEditor((s) => s.versions);
  const showFurniture = useEditor((s) => s.showFurniture);

  const [tourUi, setTourUi] = useState<TourUi | null>(null);
  const [tourError, setTourError] = useState<string | null>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const touring = !!tourUi;
  const [walkUi, setWalkUi] = useState<WalkUi | null>(null);
  const walking = !!walkUi;
  // La barra de la visita y la del paseo, minimizadas o no (se recuerda mientras la aplicación está abierta).
  const [barsMin, setBarsMinState] = useState(barsMinimized);
  const setBarsMin = useCallback((min: boolean) => {
    barsMinimized = min;
    setBarsMinState(min);
  }, []);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const walkRootRef = useRef<HTMLDivElement>(null);

  const plan = useMemo(() => (v3d.source === 'draft' ? draft : (versionPlan(v3d.source) ?? draft)), [v3d.source, draft, versions]);
  // En la visita y en el paseo, los muros enteros (sin el corte de «Muros bajos»).
  const firstPerson = touring || walking;
  const cut = v3d.cut && !firstPerson;
  const model: Model3D = useMemo(
    () => modelFor({ plan, cut: cut ? CUT_HEIGHT : null, ref: obrasPlan, furniture: showFurniture, finishes: v3d.finishes }),
    [plan, cut, obrasPlan, showFurniture, v3d.finishes],
  );
  const selectedKey = v3d.source === 'draft' && selection.room ? (roomAt(draft, selection.room)?.key ?? null) : null;
  const selectedRef = useRef(selectedKey);
  selectedRef.current = selectedKey;

  // Escena, cámara, luces y bucle de dibujo: una vez por montaje.
  useEffect(() => {
    const host = hostRef.current!;
    const layer = layerRef.current!;
    // El renderizador, los materiales y los reflejos se reutilizan de una vez a otra (ver engine.ts).
    let engine: Engine;
    try {
      engine = getEngine();
    } catch {
      setFailed('Este navegador no puede mostrar la vista 3D.');
      return;
    }
    const { renderer, mats } = engine;
    host.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 4 / 3, 10, 20000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.14;
    controls.zoomSpeed = 1.4;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 200;
    controls.maxDistance = 4500;

    // Las luces del artefacto (cielo y sol arriba, a la izquierda y delante). Con la gestión de color
    // de Three.js actual se reparten para que una cara horizontal al sol dé su color exacto
    // (0,65 + 0,45 × 0,83 ≈ 1) y las verticales queden más o menos sombreadas. Las luces son físicas:
    // las intensidades van por π.
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9096, 0.65 * Math.PI));
    const sun = new THREE.DirectionalLight(0xffffff, 0.45 * Math.PI);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 2;
    scene.add(sun, sun.target);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mats.ground);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -4;
    ground.receiveShadow = true;
    scene.add(ground);

    const applyTheme = () => {
      const p = applyPalette(mats);
      scene.background = new THREE.Color(p.paper);
      if (ctx.walk) ctx.walk.mapBase = null;
      ctx.request();
    };

    // Dibujo a demanda: solo mientras la cámara se mueve (por arrastre, inercia o transición).
    let raf = 0;
    let tween: { from: [THREE.Vector3, THREE.Vector3]; to: [THREE.Vector3, THREE.Vector3]; t0: number } | null = null;
    const v = new THREE.Vector3();
    const render = () => {
      renderer.render(scene, camera);
      const w = host.clientWidth;
      const h = host.clientHeight;
      for (const l of ctx.labels) {
        v.copy(l.pos).project(camera);
        const visible = v.z > -1 && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
        l.el.style.display = visible ? '' : 'none';
        if (visible) l.el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -50%)`;
      }
    };
    const ahead = new THREE.Vector3();
    const tick = () => {
      raf = 0;
      const walk = ctx.walk;
      if (walk) {
        const now = performance.now();
        const dt = Math.min(0.05, (now - walk.last) / 1000);
        walk.last = now;
        let busy: boolean;
        if (walk.glide) {
          const g = walk.glide;
          const k = Math.min(1, (now - g.t0) / (g.dur * 1000));
          const e = ease(k);
          walk.st = { ...walk.st, pos: { x: g.from.x + (g.to.x - g.from.x) * e, y: g.from.y + (g.to.y - g.from.y) * e }, vel: { x: 0, y: 0 } };
          if (k >= 1) walk.glide = null;
          busy = true;
        } else {
          const { input, tilt } = keysInput(walk.keys, walk.stick);
          walk.st = stepWalk(walk.setup.blocks, walk.st, input, dt);
          walk.pitch = tiltPitch(walk.pitch, tilt, dt);
          busy = input.forward !== 0 || input.strafe !== 0 || input.turn !== 0 || tilt !== 0 || walk.st.vel.x !== 0 || walk.st.vel.y !== 0;
        }
        const { pos, yaw } = walk.st;
        camera.position.set(pos.x, EYE, pos.y);
        const cp = Math.cos(walk.pitch);
        ahead.set(pos.x + Math.cos(yaw) * cp * 100, EYE + Math.sin(walk.pitch) * 100, pos.y + Math.sin(yaw) * cp * 100);
        camera.lookAt(ahead);
        render();
        walk.onMove(walk);
        if (busy) requestFrame();
        return;
      }
      const run = ctx.tour;
      if (run) {
        const now = performance.now();
        if (run.playing) run.t = Math.min(run.tl.duration, run.t + ((now - run.last) / 1000) * run.rate);
        run.last = now;
        const p = samplePose(run.tl, run.t);
        camera.position.set(p.x, EYE, p.y);
        ahead.set(p.x + Math.cos(p.yaw) * Math.cos(PITCH) * 100, EYE + Math.sin(PITCH) * 100, p.y + Math.sin(p.yaw) * Math.cos(PITCH) * 100);
        camera.lookAt(ahead);
        render();
        run.rec?.frame();
        run.onFrame(run.t, p.stop);
        if (run.playing && run.t >= run.tl.duration) {
          run.playing = false;
          run.onEnd();
        } else if (run.playing) requestFrame();
        return;
      }
      let again = false;
      if (tween) {
        const k = Math.min(1, (performance.now() - tween.t0) / 750);
        const e = ease(k);
        camera.position.lerpVectors(tween.from[0], tween.to[0], e);
        controls.target.lerpVectors(tween.from[1], tween.to[1], e);
        if (k < 1) again = true;
        else tween = null;
      }
      if (controls.update()) again = true;
      render();
      if (again) ctx.request();
    };
    const requestFrame = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const goTo = (preset: Preset, instant = false) => {
      const { cx, cz, size } = frame(ctx.bounds);
      const k = size / 1300; // el artefacto encuadra un piso de unos 13 m
      // Desde donde se mira, girado como la vista 2D: lo que en el plano queda arriba, arriba también aquí.
      const rot = useEditor.getState().view.rot;
      const off = rotate(preset === 'general' ? { x: -950 * k, y: 1400 * k } : { x: 0, y: 40 * k }, -rot);
      const aim = rotate({ x: 0, y: preset === 'general' ? -40 * k : 0 }, -rot);
      const pos = new THREE.Vector3(cx + off.x, (preset === 'general' ? 1550 : 2400) * k, cz + off.y);
      const target = new THREE.Vector3(cx + aim.x, 0, cz + aim.y);
      if (instant || reducedMotion()) {
        tween = null;
        camera.position.copy(pos);
        controls.target.copy(target);
      } else {
        tween = { from: [camera.position.clone(), controls.target.clone()], to: [pos, target], t0: performance.now() };
      }
      requestFrame();
    };
    controls.addEventListener('start', () => {
      tween = null;
    });
    controls.addEventListener('change', requestFrame);

    // Al entrar en la visita o en el paseo se guarda la cámara de fuera, para volver a ella al salir
    // (también si se pasa de la una al otro).
    let saved: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
    const ceilings = (on: boolean) => {
      const g = ctx.model?.getObjectByName('techos');
      if (g) g.visible = on;
    };
    const setFirstPerson = (on: boolean) => {
      if (on) {
        if (!saved) saved = { pos: camera.position.clone(), target: controls.target.clone() };
        tween = null;
        controls.enabled = false;
        camera.fov = TOUR_FOV;
      } else {
        controls.enabled = true;
        camera.fov = FOV;
        if (saved) {
          camera.position.copy(saved.pos);
          controls.target.copy(saved.target);
          saved = null;
        }
        controls.update();
      }
      camera.updateProjectionMatrix();
      ceilings(on);
      requestFrame();
    };
    const tourBegin = (run: TourRun) => {
      ctx.walk = null;
      ctx.tour = run;
      run.last = performance.now();
      setFirstPerson(true);
    };
    const tourEnd = () => {
      ctx.tour = null;
      if (!ctx.walk) setFirstPerson(false);
    };
    const walkBegin = (run: WalkRun) => {
      ctx.tour?.rec?.cancel();
      ctx.tour = null;
      ctx.walk = run;
      run.last = performance.now();
      setFirstPerson(true);
    };
    const walkEnd = () => {
      ctx.walk = null;
      if (!ctx.tour) setFirstPerson(false);
    };

    const ctx: Ctx = {
      renderer,
      scene,
      camera,
      controls,
      sun,
      ground,
      mats,
      model: null,
      labels: [],
      bounds: null,
      request: requestFrame,
      goTo,
      render,
      tour: null,
      tourBegin,
      tourEnd,
      walk: null,
      walkBegin,
      walkEnd,
    };
    ctxRef.current = ctx;
    applyTheme();

    const resize = () => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      requestFrame();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    const mo = new MutationObserver(applyTheme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', applyTheme);

    // Clic (sin arrastrar) en un suelo: selecciona la estancia. En el paseo, arrastrar mira alrededor
    // (se agarra la vista, como en un mapa) y un doble clic o doble toque lleva allí: al punto del suelo
    // o, en un mueble o una pared, hasta él.
    let down: { x: number; y: number } | null = null;
    let look: { x: number; y: number; id: number } | null = null;
    let lastTap: { t: number; x: number; y: number } | null = null;
    const ndcOf = (e: { clientX: number; clientY: number }) => {
      const r = renderer.domElement.getBoundingClientRect();
      return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    };
    const goToFloor = (e: PointerEvent) => {
      const walk = ctx.walk;
      if (!walk || !ctx.model) return;
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndcOf(e), camera);
      // Lo primero que se ve bajo el puntero (mirando al techo, nada).
      const hit = ray.intersectObjects(ctx.model.children, true).find((h) => h.object.visible && !(h.object instanceof THREE.LineSegments));
      if (!hit || hit.object.parent?.name === 'techos') return;
      const to = collide(walk.setup.blocks, { x: hit.point.x, y: hit.point.z });
      const d = Math.hypot(to.x - walk.st.pos.x, to.y - walk.st.pos.y);
      if (reducedMotion() || d < 1) walk.st = { ...walk.st, pos: to, vel: { x: 0, y: 0 } };
      else walk.glide = { from: walk.st.pos, to, t0: performance.now(), dur: Math.min(0.9, Math.max(0.25, d / 450)) };
      requestFrame();
    };
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
      if (ctx.walk && e.button === 0 && !look) {
        look = { x: e.clientX, y: e.clientY, id: e.pointerId };
        renderer.domElement.setPointerCapture(e.pointerId);
      }
    };
    const onMove = (e: PointerEvent) => {
      const walk = ctx.walk;
      if (!walk || !look || e.pointerId !== look.id) return;
      walk.st = { ...walk.st, yaw: walk.st.yaw - (e.clientX - look.x) * LOOK };
      walk.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, walk.pitch + (e.clientY - look.y) * LOOK));
      look.x = e.clientX;
      look.y = e.clientY;
      requestFrame();
    };
    const onUp = (e: PointerEvent) => {
      if (look && e.pointerId === look.id) look = null;
      const tap = !!down && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 6 && e.button === 0;
      if (ctx.walk) {
        down = null;
        if (!tap) return;
        const now = performance.now();
        if (lastTap && now - lastTap.t < 350 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
          lastTap = null;
          goToFloor(e);
        } else lastTap = { t: now, x: e.clientX, y: e.clientY };
        return;
      }
      if (!down || ctx.tour || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4 || e.button !== 0) return;
      down = null;
      const s = useEditor.getState();
      if (s.v3d.source !== 'draft' || !ctx.model) return;
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndcOf(e), camera);
      const floors = ctx.model.getObjectByName('suelos');
      const hit = floors ? ray.intersectObjects(floors.children, false)[0] : undefined;
      const info = hit?.object.userData as FloorInfo | undefined;
      s.select(info?.labelAt ? { room: info.labelAt } : {});
    };
    const onCancel = (e: PointerEvent) => {
      if (look && e.pointerId === look.id) look = null;
      down = null;
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointercancel', onCancel);
    layer.dataset.ready = '1';

    return () => {
      cancelAnimationFrame(raf);
      ctx.tour?.rec?.cancel();
      ro.disconnect();
      mo.disconnect();
      mq.removeEventListener('change', applyTheme);
      controls.dispose();
      // El lienzo se reutiliza: fuera sus escuchadores. El modelo se queda guardado (engine.ts).
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointercancel', onCancel);
      ctx.model?.removeFromParent();
      ground.geometry.dispose();
      sun.dispose();
      renderer.domElement.remove();
      layer.replaceChildren();
      ctxRef.current = null;
    };
  }, []);

  // El modelo se rehace cuando cambia el plano o las opciones.
  useEffect(() => {
    const ctx = ctxRef.current;
    const layer = layerRef.current;
    if (!ctx || !layer) return;
    ctx.model?.removeFromParent();
    // Si se vuelve del plano sin cambios, el modelo ya está montado.
    ctx.model = groupFor(model, ctx.mats, selectedRef.current);
    ctx.scene.add(ctx.model);
    const ceil = ctx.model.getObjectByName('techos');
    if (ceil) ceil.visible = !!(ctx.tour || ctx.walk);

    const first = !ctx.bounds;
    ctx.bounds = model.bounds;
    const { cx, cz, size } = frame(model.bounds);
    ctx.ground.scale.set(Math.max(6000, size * 6), Math.max(6000, size * 6), 1);
    ctx.ground.position.set(cx, -4, cz);
    // El sol, como en el artefacto (arriba, a la izquierda y delante), a escala del plano.
    const k = Math.max(1, size / 1300);
    ctx.sun.position.set(cx - 700 * k, 1800 * k, cz + 1000 * k);
    ctx.sun.target.position.set(cx, 0, cz);
    const half = size * 0.8 + 300;
    const cam = ctx.sun.shadow.camera;
    cam.left = -half;
    cam.right = half;
    cam.top = half;
    cam.bottom = -half;
    cam.near = 100;
    cam.far = 2200 * k + size * 2;
    cam.updateProjectionMatrix();
    ctx.camera.far = Math.max(20000, size * 20);
    ctx.camera.updateProjectionMatrix();
    ctx.controls.maxDistance = Math.max(4500, size * 4);
    ctx.renderer.shadowMap.needsUpdate = true;

    // Nombres de las estancias.
    const labels: Label[] = [];
    const nodes: HTMLElement[] = [];
    for (const f of model.floors) {
      const el = document.createElement('div');
      el.className = `l3d ${f.name ? '' : 'l3d-unnamed'}`;
      const area = `${num2(Math.round(f.area * 100) / 100)} m²`;
      if (f.name) {
        const n = document.createElement('span');
        n.className = 'l3d-name';
        n.textContent = f.name;
        el.append(n);
      }
      const a = document.createElement('span');
      a.className = 'l3d-area';
      a.textContent = area;
      el.append(a);
      nodes.push(el);
      labels.push({ el, pos: new THREE.Vector3(f.labelAt.x, 12, f.labelAt.y), name: f.name, area });
    }
    layer.replaceChildren(...nodes);
    ctx.labels = labels;
    if (first) ctx.goTo('general', true);
    ctx.request();
  }, [model]);

  // Elegir una estancia solo cambia el color de su suelo: no se rehace el modelo.
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx?.model) return;
    selectFloor(ctx.model, model, ctx.mats, selectedKey);
    ctx.request();
  }, [selectedKey, model]);

  // Vistas, imagen y visita, a petición de la barra de opciones o de «Exportar ▾». Cada una se
  // atiende una vez: al volver a la vista no se repite la última (otra visita, otra imagen), pero
  // la que se pide desde el plano (la imagen) se atiende al abrirse.
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx || !request || request.seq === seenSeq) return;
    seenSeq = request.seq;
    if (request.kind === 'image') {
      // En el fotograma siguiente, después del que ya está pedido: al abrir la vista (desde «Exportar ▾»
      // en el plano), es ese el que orienta la cámara hacia el plano.
      const withLabels = layerRef.current!.style.display !== 'none';
      requestAnimationFrame(() => {
        if (ctxRef.current === ctx) void saveImage(ctx, withLabels);
      });
    }
    else if (request.kind === 'tour') startTour();
    else if (request.kind === 'walk') startWalk();
    else {
      // General o Cenital: sale de la visita o del paseo.
      if (ctx.tour) ctl.exit();
      if (ctx.walk) walkCtl.exit();
      ctx.goTo(request.kind);
    }
    // Solo cuando llega una petición nueva.
  }, [request?.seq]);

  // ---------------------------------------------------------------------------
  // Visita virtual

  const lastStop = useRef(-1);
  const projectName = () => useEditor.getState().meta?.name ?? 'Reforma';

  /** Acaba la grabación en marcha y descarga el vídeo. */
  const saveVideo = useCallback(async () => {
    const run = ctxRef.current?.tour;
    const rec = run?.rec;
    if (!run || !rec) return;
    run.rec = null;
    setTourUi((u) => u && { ...u, recording: false, flash: 'Guardando el vídeo…' });
    const blob = await rec.stop();
    downloadBlob(blob, `${projectName()} - visita virtual.${rec.ext}`);
    setTourUi((u) => u && { ...u, flash: 'Vídeo guardado' });
  }, []);

  const startTour = () => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const tour = planTour(plan);
    if (!tour.stops.length) {
      setTourError(tour.note ?? 'No se puede hacer la visita.');
      return;
    }
    setTourError(null);
    setWalkUi(null);
    ctx.tour?.rec?.cancel();
    const tl = buildTimeline(tour);
    lastStop.current = -1;
    const run: TourRun = {
      tour,
      tl,
      t: 0,
      playing: true,
      rate: ctx.tour?.rate ?? 1,
      last: 0,
      rec: null,
      onFrame(t, stop) {
        if (fillRef.current) fillRef.current.style.width = `${(t / Math.max(1e-6, tl.duration)) * 100}%`;
        if (stop !== lastStop.current) {
          lastStop.current = stop;
          setTourUi((u) => u && { ...u, stop });
        }
      },
      onEnd() {
        void saveVideo();
        setTourUi((u) => u && { ...u, playing: false, ended: true });
      },
    };
    ctx.tourBegin(run);
    const missing = tour.unreached.length ? `Sin paso dibujado a: ${tour.unreached.join(', ')}.` : null;
    setTourUi({
      names: tour.stops.map((st) => st.name),
      stopAt: tl.stopAt,
      duration: tl.duration,
      stop: -1,
      playing: true,
      ended: false,
      rate: run.rate,
      recording: false,
      note: [tour.note, missing].filter(Boolean).join(' ') || null,
      flash: null,
    });
  };

  const ctl: TourControls = useMemo(() => {
    const live = () => ctxRef.current?.tour ?? null;
    const seekTo = (t: number) => {
      const run = live();
      if (!run || run.rec) return;
      run.t = Math.max(0, Math.min(run.tl.duration, t));
      run.last = performance.now();
      setTourUi((u) => u && { ...u, ended: false });
      ctxRef.current!.request();
    };
    return {
      toggle() {
        const run = live();
        if (!run) return;
        if (!run.playing && run.t >= run.tl.duration) run.t = 0;
        run.playing = !run.playing;
        run.last = performance.now();
        if (run.rec) {
          if (run.playing) run.rec.resume();
          else run.rec.pause();
        }
        setTourUi((u) => u && { ...u, playing: run.playing, ended: false });
        ctxRef.current!.request();
      },
      go(i) {
        const run = live();
        if (run) seekTo(run.tl.stopAt[i] ?? 0);
      },
      step(dir) {
        const run = live();
        if (!run) return;
        const at = run.tl.stopAt;
        // Siguiente: la primera parada por delante. Anterior: el principio de la parada en la que
        // está (si ya lleva un rato en ella) o la de antes.
        const i = dir > 0 ? at.findIndex((t) => t > run.t + 0.05) : at.reduce((k, t, j) => (t < run.t - 1 ? j : k), -1);
        if (dir > 0 && i < 0) return;
        seekTo(i < 0 ? 0 : at[i]);
      },
      setRate(r) {
        const run = live();
        if (!run) return;
        run.rate = r;
        setTourUi((u) => u && { ...u, rate: r });
      },
      record() {
        const ctx = ctxRef.current;
        const run = live();
        if (!ctx || !run) return;
        if (run.rec) {
          void saveVideo();
          return;
        }
        const mime = videoMime();
        if (!mime) return;
        const names = run.tour.stops.map((st) => st.name);
        const rec = new TourRecorder(ctx.renderer.domElement, mime, () => {
          const i = Math.max(0, lastStop.current);
          return { count: `${i + 1} / ${names.length}`, name: names[i] ?? '' };
        });
        // Desde la entrada, parada hasta que la grabación empieza de verdad: así no se pierde el principio.
        run.rec = rec;
        run.t = 0;
        run.playing = false;
        lastStop.current = -2;
        setTourUi((u) => u && { ...u, recording: true, playing: false, ended: false, flash: 'Preparando la grabación…' });
        ctx.request();
        void rec.ready.then(() => {
          if (live()?.rec !== rec) return;
          run.playing = true;
          run.last = performance.now();
          setTourUi((u) => u && { ...u, playing: true, flash: null });
          ctxRef.current?.request();
        });
      },
      walkHere() {
        const run = live();
        if (!run || run.rec) return;
        const p = samplePose(run.tl, run.t);
        startWalkRef.current({ at: { x: p.x, y: p.y }, yaw: p.yaw });
      },
      exit() {
        const ctx = ctxRef.current;
        ctx?.tour?.rec?.cancel();
        ctx?.tourEnd();
        setTourUi(null);
      },
    };
  }, [saveVideo]);

  // ---------------------------------------------------------------------------
  // Paseo libre

  const lastPlace = useRef(-1);

  /** Tras cada paso: la estancia en la que está, el plano pequeño y su posición (para las pruebas). */
  const onWalkMove = useCallback((run: WalkRun) => {
    const here = placeAt(run.setup.places, run.st.pos);
    const i = here ? run.setup.places.indexOf(here) : -1;
    if (i >= 0 && i !== lastPlace.current) {
      lastPlace.current = i;
      setWalkUi((u) => u && { ...u, current: i });
    }
    const root = walkRootRef.current;
    if (root) {
      root.dataset.x = run.st.pos.x.toFixed(1);
      root.dataset.y = run.st.pos.y.toFixed(1);
      root.dataset.yaw = String(Math.round((((run.st.yaw * 180) / Math.PI) % 360 + 360) % 360));
      root.dataset.pitch = String(Math.round((run.pitch * 180) / Math.PI));
    }
    const cv = mapRef.current;
    const camera = ctxRef.current?.camera;
    if (!cv || !camera || !cv.clientWidth || !cv.clientHeight) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!run.mapBase || run.mapBase.width !== Math.max(1, Math.round(cv.clientWidth * dpr)) || run.mapBase.height !== Math.max(1, Math.round(cv.clientHeight * dpr))) {
      run.mapBase = paintMap(run.map, cv);
    }
    const hfov = 2 * Math.atan(Math.tan((TOUR_FOV * Math.PI) / 360) * camera.aspect);
    drawMap(run.map, cv, run.mapBase, run.st.pos, run.st.yaw, hfov);
  }, []);

  const startWalk = (from?: WalkPose) => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const selected = v3d.source === 'draft' ? useEditor.getState().selection.room : null;
    const setup = walkSetup(plan, selected);
    const pose = from ?? setup.start;
    if (!pose) {
      setTourError('Para pasear hace falta al menos una estancia: dibuja los muros de la vivienda.');
      return;
    }
    setTourError(null);
    setTourUi(null);
    lastPlace.current = -1;
    const run: WalkRun = {
      st: { pos: collide(setup.blocks, pose.at), yaw: pose.yaw, vel: { x: 0, y: 0 } },
      pitch: PITCH,
      keys: new Set(),
      stick: null,
      glide: null,
      last: performance.now(),
      setup,
      map: miniMap(setup),
      mapBase: null,
      onMove: onWalkMove,
    };
    ctx.walkBegin(run);
    const here = placeAt(setup.places, run.st.pos);
    lastPlace.current = here ? setup.places.indexOf(here) : -1;
    setWalkUi({ names: setup.places.map((p) => p.name), current: lastPlace.current, touch: window.matchMedia('(any-pointer: coarse)').matches });
  };
  const startWalkRef = useRef(startWalk);
  startWalkRef.current = startWalk;

  // Si cambia el plano a mitad del paseo (deshacer), lo que choca y las estancias se ponen al día.
  useEffect(() => {
    const walk = ctxRef.current?.walk;
    if (!walk) return;
    const setup = walkSetup(plan);
    walk.setup = setup;
    walk.map = miniMap(setup);
    walk.mapBase = null;
    walk.st = { ...walk.st, pos: collide(setup.blocks, walk.st.pos) };
    lastPlace.current = -1;
    setWalkUi((u) => u && { ...u, names: setup.places.map((p) => p.name), current: -1 });
    ctxRef.current!.request();
  }, [plan]);

  const walkCtl: WalkControls = useMemo(() => {
    const live = () => ctxRef.current?.walk ?? null;
    const wake = () => ctxRef.current?.request();
    // Mayús o Ctrl solas no mueven nada: al pulsar luego una flecha, se empieza a contar desde ahí.
    const idle = (w: WalkRun) => ![...w.keys].some((k) => k !== 'shift' && k !== 'control') && !w.stick && !w.glide && !w.st.vel.x && !w.st.vel.y;
    return {
      key(k, isDown) {
        const w = live();
        if (!w) return;
        if (isDown) {
          if (idle(w)) w.last = performance.now();
          w.keys.add(k);
        } else w.keys.delete(k);
        wake();
      },
      clearKeys() {
        live()?.keys.clear();
        wake();
      },
      stick(v) {
        const w = live();
        if (!w) return;
        if (v && idle(w)) w.last = performance.now();
        w.stick = v;
        wake();
      },
      jump(i) {
        const w = live();
        const p = w?.setup.places[i];
        if (!w || !p) return;
        w.glide = null;
        w.st = { pos: p.pose.at, yaw: p.pose.yaw, vel: { x: 0, y: 0 } };
        w.pitch = PITCH;
        wake();
      },
      mapClick(px, py, cw, ch) {
        const w = live();
        if (!w) return;
        w.glide = null;
        w.st = { ...w.st, pos: collide(w.setup.blocks, mapToPlan(w.map, cw, ch, px, py)), vel: { x: 0, y: 0 } };
        wake();
      },
      redraw: wake,
      exit() {
        ctxRef.current?.walkEnd();
        setWalkUi(null);
      },
    };
  }, []);

  // Si se cambia de vista (2D) a media visita, se cancela la grabación (lo hace el desmontaje).
  const canRecord = useMemo(() => videoMime() !== null, []);

  if (failed) return <div className="v3d v3d-failed muted">{failed}</div>;
  return (
    <div ref={hostRef} className={`v3d ${touring ? 'is-touring' : ''} ${walking ? 'is-walking' : ''} ${firstPerson && barsMin ? 'bars-min' : ''}`}>
      <div ref={layerRef} className="l3d-layer" style={{ display: v3d.labels && !firstPerson ? '' : 'none' }} aria-hidden="true" />
      {obrasPlan && !firstPerson && <ObrasLegend diff={diffWallsCached(obrasPlan, plan)} />}
      {tourUi && <TourBar ui={tourUi} ctl={ctl} fillRef={fillRef} canRecord={canRecord} minimized={barsMin} onMinimize={setBarsMin} />}
      {walkUi && <WalkBar ui={walkUi} ctl={walkCtl} mapRef={mapRef} rootRef={walkRootRef} minimized={barsMin} onMinimize={setBarsMin} />}
      {notice && (
        <div className="canvas-notice" role="status">
          <span>{notice}</span>
          <button type="button" className="btn-link" onClick={() => useEditor.getState().setNotice(null)}>
            Cerrar
          </button>
        </div>
      )}
      {tourError && (
        <div className="tour tour-error" role="alert">
          <p>{tourError}</p>
          <button type="button" className="btn btn-small" onClick={() => setTourError(null)}>
            Cerrar
          </button>
        </div>
      )}
    </div>
  );
}

/** La última petición atendida (de la vista entera, no de cada vez que se abre). */
let seenSeq = 0;
/** Barras de la visita y del paseo minimizadas: se recuerda al volver a entrar. */
let barsMinimized = false;

/** Guarda lo que se ve como PNG, con los nombres de las estancias dibujados encima. */

async function saveImage(ctx: Ctx, withLabels: boolean): Promise<void> {
  ctx.render();
  const src = ctx.renderer.domElement;
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const g = out.getContext('2d')!;
  g.drawImage(src, 0, 0);
  if (withLabels) {
    const k = src.width / Math.max(1, src.clientWidth);
    const s = getComputedStyle(document.documentElement);
    const ink = s.getPropertyValue('--text').trim() || '#1a2129';
    const muted = s.getPropertyValue('--muted').trim() || '#5a6672';
    const bg = s.getPropertyValue('--label-bg').trim() || 'rgba(255,255,255,.86)';
    const v = new THREE.Vector3();
    for (const l of ctx.labels) {
      v.copy(l.pos).project(ctx.camera);
      if (!(v.z > -1 && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1)) continue;
      const x = ((v.x + 1) / 2) * out.width;
      const y = ((1 - v.y) / 2) * out.height;
      g.font = `600 ${12 * k}px "Barlow Condensed", sans-serif`;
      g.letterSpacing = `${1.2 * k}px`;
      const name = l.name.toUpperCase();
      const nameW = name ? g.measureText(name).width : 0;
      g.font = `500 ${10 * k}px "IBM Plex Mono", monospace`;
      g.letterSpacing = '0px';
      const areaW = g.measureText(l.area).width;
      const w = Math.max(nameW, areaW) + 14 * k;
      const h = (name ? 30 : 18) * k;
      g.fillStyle = bg;
      g.beginPath();
      g.roundRect(x - w / 2, y - h / 2, w, h, 3 * k);
      g.fill();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (name) {
        g.font = `600 ${12 * k}px "Barlow Condensed", sans-serif`;
        g.letterSpacing = `${1.2 * k}px`;
        g.fillStyle = ink;
        g.fillText(name, x, y - 6 * k);
        g.letterSpacing = '0px';
      }
      g.font = `500 ${10 * k}px "IBM Plex Mono", monospace`;
      g.fillStyle = muted;
      g.fillText(l.area, x, name ? y + 7 * k : y);
    }
  }
  const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'));
  if (!blob) return;
  const name = useEditor.getState().meta?.name ?? 'Reforma';
  downloadBlob(blob, `${name} - 3D.png`);
}
