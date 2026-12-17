// Vista 3D del plano, como la del artefacto: muros con tapa oscura, suelos por zona, sol con sombras,
// vistas General y Cenital, muros bajos (corte a 120 cm) y nombres de las estancias. También la visita
// virtual: la cámara, a la altura de los ojos, entra por la puerta y recorre las estancias.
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
import { buildModel, CUT_HEIGHT, type Model3D } from './model3d';
import { buildGroup, disposeGroup, Materials, readPalette, type FloorInfo } from './scene';
import { buildTimeline, planTour, samplePose, type Timeline, type Tour } from '../model/tour';
import { TourRecorder, videoMime } from './recorder';
import { TourBar, type TourControls, type TourUi } from './TourBar';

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
}

const FOV = 35;
/** En la visita: campo de visión, altura de los ojos y mirada un poco hacia abajo. */
const TOUR_FOV = 62;
const EYE = 160;
const PITCH = (-7 * Math.PI) / 180;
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
  const versions = useEditor((s) => s.versions);
  const showFurniture = useEditor((s) => s.showFurniture);

  const [tourUi, setTourUi] = useState<TourUi | null>(null);
  const [tourError, setTourError] = useState<string | null>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const touring = !!tourUi;

  const plan = useMemo(() => (v3d.source === 'draft' ? draft : (versionPlan(v3d.source) ?? draft)), [v3d.source, draft, versions]);
  // En la visita, los muros enteros (sin el corte de «Muros bajos»).
  const cut = v3d.cut && !touring;
  const model: Model3D = useMemo(
    () => buildModel(plan, { cut: cut ? CUT_HEIGHT : null, ref: obrasPlan, furniture: showFurniture, finishes: v3d.finishes }),
    [plan, cut, obrasPlan, showFurniture, v3d.finishes],
  );
  const selectedKey = v3d.source === 'draft' && selection.room ? (roomAt(draft, selection.room)?.key ?? null) : null;

  // Escena, cámara, luces y bucle de dibujo: una vez por montaje.
  useEffect(() => {
    const host = hostRef.current!;
    const layer = layerRef.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      // Conserva el último fotograma para poder guardarlo como imagen en cualquier momento.
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    } catch {
      setFailed('Este navegador no puede mostrar la vista 3D.');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.domElement.className = 'v3d-canvas';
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

    const mats = new Materials();
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mats.ground);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -4;
    ground.receiveShadow = true;
    scene.add(ground);

    const applyTheme = () => {
      const p = readPalette();
      mats.apply(p);
      scene.background = new THREE.Color(p.paper);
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
      const pos = preset === 'general' ? new THREE.Vector3(cx - 950 * k, 1550 * k, cz + 1400 * k) : new THREE.Vector3(cx, 2400 * k, cz + 40 * k);
      const target = new THREE.Vector3(cx, 0, preset === 'general' ? cz - 40 * k : cz);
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

    // Al entrar en la visita se guarda la cámara de fuera, para volver a ella al salir.
    let saved: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
    const ceilings = (on: boolean) => {
      const g = ctx.model?.getObjectByName('techos');
      if (g) g.visible = on;
    };
    const tourBegin = (run: TourRun) => {
      if (!ctx.tour) saved = { pos: camera.position.clone(), target: controls.target.clone() };
      tween = null;
      ctx.tour = run;
      controls.enabled = false;
      camera.fov = TOUR_FOV;
      camera.updateProjectionMatrix();
      ceilings(true);
      run.last = performance.now();
      requestFrame();
    };
    const tourEnd = () => {
      ctx.tour = null;
      controls.enabled = true;
      camera.fov = FOV;
      camera.updateProjectionMatrix();
      if (saved) {
        camera.position.copy(saved.pos);
        controls.target.copy(saved.target);
        saved = null;
      }
      ceilings(false);
      controls.update();
      requestFrame();
    };

    const ctx: Ctx = { renderer, scene, camera, controls, sun, ground, mats, model: null, labels: [], bounds: null, request: requestFrame, goTo, render, tour: null, tourBegin, tourEnd };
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

    // Clic (sin arrastrar) en un suelo: selecciona la estancia.
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      if (!down || ctx.tour || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4 || e.button !== 0) return;
      down = null;
      const s = useEditor.getState();
      if (s.v3d.source !== 'draft' || !ctx.model) return;
      const r = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, camera);
      const floors = ctx.model.getObjectByName('suelos');
      const hit = floors ? ray.intersectObjects(floors.children, false)[0] : undefined;
      const info = hit?.object.userData as FloorInfo | undefined;
      s.select(info?.labelAt ? { room: info.labelAt } : {});
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    layer.dataset.ready = '1';

    return () => {
      cancelAnimationFrame(raf);
      ctx.tour?.rec?.cancel();
      ro.disconnect();
      mo.disconnect();
      mq.removeEventListener('change', applyTheme);
      controls.dispose();
      if (ctx.model) disposeGroup(ctx.model);
      ground.geometry.dispose();
      mats.dispose();
      renderer.dispose();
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
    if (ctx.model) {
      ctx.scene.remove(ctx.model);
      disposeGroup(ctx.model);
    }
    ctx.model = buildGroup(model, ctx.mats, selectedKey);
    ctx.scene.add(ctx.model);
    const ceil = ctx.model.getObjectByName('techos');
    if (ceil) ceil.visible = !!ctx.tour;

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
  }, [model, selectedKey]);

  // Vistas, imagen y visita, a petición de la barra de opciones. Solo las que llegan con la vista
  // abierta: al volver a ella desde el plano no se repite la última (otra visita, otra imagen).
  const seenSeq = useRef(request?.seq ?? 0);
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx || !request || request.seq === seenSeq.current) return;
    seenSeq.current = request.seq;
    if (request.kind === 'image') void saveImage(ctx, layerRef.current!.style.display !== 'none');
    else if (request.kind === 'tour') startTour();
    else if (!ctx.tour) ctx.goTo(request.kind);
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
      exit() {
        const ctx = ctxRef.current;
        ctx?.tour?.rec?.cancel();
        ctx?.tourEnd();
        setTourUi(null);
      },
    };
  }, [saveVideo]);

  // Si se cambia de vista (2D) a media visita, se cancela la grabación (lo hace el desmontaje).
  const canRecord = useMemo(() => videoMime() !== null, []);

  if (failed) return <div className="v3d v3d-failed muted">{failed}</div>;
  return (
    <div ref={hostRef} className={`v3d ${touring ? 'is-touring' : ''}`}>
      <div ref={layerRef} className="l3d-layer" style={{ display: v3d.labels && !touring ? '' : 'none' }} aria-hidden="true" />
      {obrasPlan && !touring && <ObrasLegend diff={diffWallsCached(obrasPlan, plan)} />}
      {tourUi && <TourBar ui={tourUi} ctl={ctl} fillRef={fillRef} canRecord={canRecord} />}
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
