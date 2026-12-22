// Complementos para vestir la casa: plantas, cuadros, espejos, relojes, lámparas y objetos. Como el
// resto del catálogo, se dibujan con primitivas calculadas a partir de sus medidas (ver parts.ts),
// pero con color en 3D: verdes, barro, maderas, telas y los colores de los cuadros.
//
// Los de pared (cuadros, espejos, relojes, estantes) son poco hondos y se cuelgan a una altura (z0):
// el imán los pega a la pared como a cualquier mueble y los centra encima del sofá o de la cama. Los
// pequeños (rests) se posan encima del mueble sobre el que se sueltan.

import type { CatalogItem } from './catalog';
import { C, ball, box, cball, cbox, ccyl, cdisc, circle, disc, ellipse, line, rect, rosette, type Part, type Prim } from './parts';

// ---------------------------------------------------------------------------
// Ayudas

/** Maceta redonda de r cm de radio arriba y h de alto, que se abre hacia arriba, con la tierra asomando. */
const pot = (cx: number, cy: number, r: number, h: number, color: string, taper = 1.18, z0 = 0): Part[] => [
  ccyl(cx, cy, r / taper, z0, h, color, taper),
  ccyl(cx, cy, r * 0.9, z0 + h - 1, 1.5, C.soil),
];

/** Bola de hojas: [dx, dy] del centro en partes de R, altura del centro en partes de H, radio en partes de R y color. */
type Blob = [number, number, number, number, string];

/** Copa de una planta sobre una maceta de ph cm: bolas un poco achatadas, sin pasar del alto. */
function crown(cx: number, cy: number, R: number, ph: number, h: number, blobs: Blob[], squash = 1.5): Part[] {
  const H = h - ph;
  return blobs.map(([dx, dy, z, k, color]) => {
    const r = R * k;
    const bh = Math.min(r * squash, H * 0.6);
    const z0 = Math.max(ph, Math.min(h - bh, ph + H * z - bh / 2));
    return cball(cx + dx * R, cy + dy * R, r, r, z0, bh, color);
  });
}

/** Lo pintado en un cuadro, en partes del lienzo (x desde la izquierda, z desde abajo): rectángulo, círculo u óvalo. */
type Art = { x: number; z: number; w: number; h: number; c: string; shape?: 'disc' | 'oval' };

/**
 * Cuadro colgado, de cara al frente (y = d), en (ox, oz) dentro del mueble: marco de f cm del color fc
 * (sin marco con f = 0: lienzo sin enmarcar) y lienzo de color bg con lo pintado encima. Cada trazo
 * sobresale un poco más que el anterior, para que tape a los de antes sin parpadear.
 */
function framed(ox: number, oz: number, w: number, d: number, h: number, f: number, fc: string, bg: string, art: Art[]): Part[] {
  const out: Part[] = [];
  if (f > 0) {
    out.push(
      cbox(ox, 0, w, d, oz, f, fc),
      cbox(ox, 0, w, d, oz + h - f, f, fc),
      cbox(ox, 0, f, d, oz + f, h - 2 * f, fc),
      cbox(ox + w - f, 0, f, d, oz + f, h - 2 * f, fc),
    );
  }
  const cw = w - 2 * f;
  const ch = h - 2 * f;
  const face = f > 0 ? d - 0.8 : d;
  out.push(cbox(ox + f, 0, cw, face, oz + f, ch, bg));
  art.forEach((a, i) => {
    const x = ox + f + a.x * cw;
    const z = oz + f + a.z * ch;
    const aw = a.w * cw;
    const ah = a.h * ch;
    const t = 0.25 + 0.08 * i;
    if (a.shape === 'disc') {
      const r = Math.min(aw, ah) / 2;
      out.push(cball(x + aw / 2, face, r, t, z + ah / 2 - r, 2 * r, a.c));
    } else if (a.shape === 'oval') out.push(cball(x + aw / 2, face, aw / 2, t, z, ah, a.c));
    else out.push(cbox(x, face, aw, t, z, ah, a.c));
  });
  return out;
}

/** Lo que se ve de un cuadro o un espejo en el plano: una tira contra la pared. */
const onWall = (w: number, d: number): Prim[] => [rect(0, 0, w, d)];

/**
 * Esfera de reloj de pared, de cara al frente: aro, esfera, las doce marcas (más largas las de las 12,
 * las 3, las 6 y las 9) y las agujas, la de las horas a un lado (`hour`: 3 o 9) y el minutero a las 12.
 */
function clockFace(w: number, d: number, h: number, rim: string, faceColor: string, ink: string, hour: 3 | 9, second?: string): Part[] {
  const cx = w / 2;
  const zc = h / 2;
  const R = Math.min(w, h) / 2;
  const back = (d - 1.5) / 2;
  const out: Part[] = [cball(cx, back, R, back, zc - R, 2 * R, rim), cball(cx, back + 0.4, R * 0.88, back, zc - R * 0.88, 1.76 * R, faceColor)];
  const y = d - 1.3;
  const rm = R * 0.74;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const x = cx + rm * Math.sin(a);
    const z = zc + rm * Math.cos(a);
    const s = R * 0.07;
    const long = R * (i % 3 === 0 ? 0.18 : 0.07);
    // Las de las 12 y las 6, de pie; las de las 3 y las 9, tumbadas.
    const [mw, mh] = i % 6 === 0 ? [s, long] : i % 3 === 0 ? [long, s] : [s, s];
    out.push(cbox(x - mw / 2, y, mw, 0.5, z - mh / 2, mh, ink));
  }
  const t = R * 0.06;
  const hl = R * 0.48;
  out.push(cbox(hour === 3 ? cx : cx - hl, y + 0.4, hl, 0.5, zc - t / 2, t, ink));
  out.push(cbox(cx - t * 0.4, y + 0.8, t * 0.8, 0.5, zc, R * 0.68, ink));
  if (second) out.push(cbox(cx - t * 0.15, y + 1.1, t * 0.3, 0.3, zc - R * 0.62, R * 0.62, second));
  out.push(cball(cx, y + 1.2, t * 0.9, 0.3, zc - t * 0.9, t * 1.8, second ?? ink));
  return out;
}

/** Luna de espejo: caja de x…x + w, y…y + d y z0…z0 + h. */
const mirrorPane = (x: number, y: number, w: number, d: number, z0: number, h: number): Part => ({ k: 'box', x, y, w, d, z0, h, m: 'mirror' });

/**
 * Espejo rectangular colgado en (ox, oz), de cara al frente, con marco de f cm del color fc (sin marco
 * con f = 0): el marco, de todo el grueso; la luna, medio centímetro más adentro.
 */
function rectMirror(ox: number, oz: number, w: number, d: number, h: number, f: number, fc: string): Part[] {
  if (f <= 0) return [mirrorPane(ox, 0, w, d, oz, h)];
  return [
    cbox(ox, 0, w, d, oz, f, fc),
    cbox(ox, 0, w, d, oz + h - f, f, fc),
    cbox(ox, 0, f, d, oz + f, h - 2 * f, fc),
    cbox(ox + w - f, 0, f, d, oz + f, h - 2 * f, fc),
    mirrorPane(ox + f, 0, w - 2 * f, d - 0.5, oz + f, h - 2 * f),
  ];
}

/**
 * Espejo redondo u ovalado centrado en (cx, zc), de rx cm de radio a lo ancho y rz a lo alto, con un aro
 * de f cm del color fc (sin aro con f = 0): el aro es un disco detrás y la luna asoma medio centímetro.
 */
function roundMirror(cx: number, zc: number, rx: number, rz: number, d: number, f: number, fc: string): Part[] {
  const out: Part[] = f > 0 ? [cdisc(cx, 0, d - 0.5, rx, zc - rz, 2 * rz, fc)] : [];
  out.push(disc(cx, 0, d, rx - f, zc - rz + f, 2 * (rz - f), 'mirror'));
  return out;
}

/** Espejo cápsula (rectángulo con los extremos redondos), de pie o tumbado según sea más alto que ancho. */
function capsuleMirror(w: number, d: number, h: number, f: number, fc: string): Part[] {
  const r = Math.min(w, h) / 2;
  const tall = h >= w;
  // Los dos extremos: [centro a lo ancho, base] de un disco de radio r.
  const ends: [number, number][] = tall ? [[w / 2, 0], [w / 2, h - 2 * r]] : [[r, 0], [w - r, 0]];
  const mid = tall ? { x: 0, z: r, w, h: h - 2 * r } : { x: r, z: 0, w: w - 2 * r, h };
  return [
    cbox(mid.x, 0, mid.w, d - 0.5, mid.z, mid.h, fc),
    ...ends.map(([cx, z0]) => cdisc(cx, 0, d - 0.5, r, z0, 2 * r, fc)),
    tall ? mirrorPane(f, 0, w - 2 * f, d, r, h - 2 * r) : mirrorPane(r, 0, w - 2 * r, d, f, h - 2 * f),
    ...ends.map(([cx, z0]) => disc(cx, 0, d, r - f, z0 + f, 2 * (r - f), 'mirror')),
  ];
}

/** Tira de luz de t cm de ancho alrededor del rectángulo (x, z, w, h), de y a y + d. */
const ledBand = (x: number, y: number, w: number, d: number, z: number, h: number, t: number): Part[] =>
  [
    [x, z, w, t],
    [x, z + h - t, w, t],
    [x, z + t, t, h - 2 * t],
    [x + w - t, z + t, t, h - 2 * t],
  ].map(([bx, bz, bw, bh]) => ({ k: 'box', x: bx, y, w: bw, d, z0: bz, h: bh, m: 'light' }));

/** Pantalla encendida: cilindro de luz que se cierra hacia arriba. */
const shade = (cx: number, cy: number, r: number, z0: number, h: number, taper = 0.72): Part => ({ k: 'cyl', cx, cy, rx: r, ry: r, z0, h, m: 'light', taper });

/** Luz encendida plana o cilíndrica (la lente de un ojo de buey, la de un foco). */
const lit = (cx: number, cy: number, r: number, z0: number, h: number, taper = 1): Part => shade(cx, cy, r, z0, h, taper);

/** Una luz en el plano: el círculo con la cruz de los planos de electricidad. */
function lum(w: number, d: number): Prim[] {
  const R = Math.min(w, d) / 2;
  const k = R * 0.7;
  return [circle(w / 2, d / 2, R), line(w / 2 - k, d / 2 - k, w / 2 + k, d / 2 + k), line(w / 2 + k, d / 2 - k, w / 2 - k, d / 2 + k)];
}

/** Nota de los ojos de buey: el agujero del techo y la separación de siempre. */
const downInfo = (w: number) => `Agujero en el techo de unos ${Math.round(w * 0.85)} cm. Entre ojos de buey se suele dejar de 80 a 120 cm, y unos 50 cm hasta la pared.`;

/** Parte fraccionaria de i · φ: un reparto que parece al azar pero sale siempre igual. */
const jitter = (i: number) => (i * 0.618034) % 1;

// ---------------------------------------------------------------------------
// Complementos

export const DECOR: CatalogItem[] = [
  // Plantas
  {
    id: 'planta-grande',
    name: 'Planta grande (monstera)',
    cat: 'plantas',
    w: 70,
    d: 70,
    h: 140,
    plan(w, d) {
      const R = Math.min(w, d) / 2;
      return [rosette(w / 2, d / 2, R, 7, 0.5), rosette(w / 2, d / 2, R * 0.6, 7, 0.45, Math.PI / 7), circle(w / 2, d / 2, R * 0.1)];
    },
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      const ph = Math.min(42, h * 0.3);
      return [
        ...pot(w / 2, d / 2, R * 0.5, ph, C.terracotta),
        ccyl(w / 2, d / 2, R * 0.06, ph, (h - ph) * 0.4, C.leafDark),
        ...crown(w / 2, d / 2, R, ph, h, [
          [0, 0.05, 0.35, 0.62, C.leafDark],
          [0.42, -0.18, 0.5, 0.48, C.leaf],
          [-0.45, 0.2, 0.48, 0.46, C.leaf],
          [0.12, 0.45, 0.6, 0.42, C.leafLight],
          [-0.15, -0.42, 0.66, 0.42, C.leafDark],
          [0.05, 0, 0.84, 0.38, C.leaf],
        ]),
      ];
    },
  },
  {
    id: 'olivo',
    name: 'Olivo en maceta',
    cat: 'plantas',
    w: 80,
    d: 80,
    h: 190,
    plan: (w, d) => [rect(w * 0.2, d * 0.2, w * 0.6, d * 0.6, { fill: 'none', dash: true }), rosette(w / 2, d / 2, Math.min(w, d) / 2, 14, 0.82)],
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      const ph = Math.min(50, h * 0.26);
      const H = h - ph;
      return [
        cbox(w * 0.2, d * 0.2, w * 0.6, d * 0.6, 0, ph, C.concrete),
        cbox(w * 0.23, d * 0.23, w * 0.54, d * 0.54, ph - 1, 1.5, C.soil),
        ccyl(w / 2, d / 2, R * 0.07, ph, H * 0.55, C.woodDark),
        ccyl(w / 2 + R * 0.12, d / 2, R * 0.04, ph + H * 0.35, H * 0.25, C.woodDark),
        ...crown(
          w / 2,
          d / 2,
          R,
          ph,
          h,
          [
            [0, 0, 0.72, 0.68, C.olive],
            [0.42, 0.1, 0.62, 0.45, '#9eac7c'],
            [-0.4, -0.15, 0.66, 0.45, '#76875a'],
            [0.05, 0.42, 0.8, 0.4, '#9eac7c'],
            [-0.1, -0.38, 0.86, 0.38, C.olive],
          ],
          1.2,
        ),
      ];
    },
  },
  {
    id: 'cactus',
    name: 'Cactus',
    cat: 'plantas',
    w: 40,
    d: 40,
    h: 120,
    plan(w, d) {
      const r = (Math.min(w, d) / 2) * 0.32;
      return [
        circle(w / 2, d / 2, (Math.min(w, d) / 2) * 0.55, { fill: 'none', dash: true }),
        circle(w / 2, d / 2, r, { fill: 'plant' }),
        circle(w / 2 - 1.8 * r, d / 2, 0.55 * r, { fill: 'plant' }),
        circle(w / 2 + 1.8 * r, d / 2, 0.55 * r, { fill: 'plant' }),
      ];
    },
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      const ph = Math.min(28, h * 0.24);
      const H = h - ph;
      const r = R * 0.32;
      const cx = w / 2;
      const cy = d / 2;
      const arm = (side: -1 | 1, z: number, len: number): Part[] => [
        cball(cx + side * r * 1.1, cy, r, r * 0.6, z, r * 1.1, C.cactus),
        ccyl(cx + side * r * 1.8, cy, r * 0.55, z + r * 0.3, len, C.cactus),
        cball(cx + side * r * 1.8, cy, r * 0.55, r * 0.55, z + r * 0.3 + len - r * 0.4, r * 0.8, C.cactus),
      ];
      return [
        ...pot(cx, cy, R * 0.55, ph, C.terracotta, 1.1),
        ccyl(cx, cy, r, ph, h - r * 0.6 - ph, C.cactus),
        cball(cx, cy, r, r, h - r * 1.2, r * 1.2, C.cactus),
        ...arm(-1, ph + H * 0.3, H * 0.3),
        ...arm(1, ph + H * 0.48, H * 0.22),
      ];
    },
  },
  {
    id: 'sansevieria',
    name: 'Sansevieria (lengua de suegra)',
    cat: 'plantas',
    w: 35,
    d: 35,
    h: 90,
    plan: (w, d) => [circle(w / 2, d / 2, (Math.min(w, d) / 2) * 0.62, { fill: 'none', dash: true }), rosette(w / 2, d / 2, (Math.min(w, d) / 2) * 0.7, 8, 0.25, 0.2)],
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      const ph = Math.min(28, h * 0.3);
      const H = h - ph;
      const out: Part[] = [ccyl(w / 2, d / 2, R * 0.62, 0, ph, C.ceramic), ccyl(w / 2, d / 2, R * 0.56, ph - 1, 1.5, C.soil)];
      const colors = [C.leafDark, '#6f9a4a', C.leaf];
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + 0.3;
        const bw = R * 0.26;
        const bh = H * (0.55 + 0.45 * jitter(i + 1));
        out.push(cbox(w / 2 + R * 0.22 * Math.cos(a) - bw / 2, d / 2 + R * 0.22 * Math.sin(a) - 0.75, bw, 1.5, ph, bh, colors[i % 3]));
      }
      return out;
    },
  },
  {
    id: 'kentia',
    name: 'Palmera de interior (kentia)',
    cat: 'plantas',
    w: 90,
    d: 90,
    h: 180,
    plan(w, d) {
      const R = Math.min(w, d) / 2;
      return [rosette(w / 2, d / 2, R, 7, 0.22), rosette(w / 2, d / 2, R * 0.65, 7, 0.25, Math.PI / 7)];
    },
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      const ph = Math.min(40, h * 0.22);
      const H = h - ph;
      const cx = w / 2;
      const cy = d / 2;
      const out: Part[] = [...pot(cx, cy, R * 0.4, ph, C.clay, 1.1)];
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * Math.PI) / 5;
        out.push(ccyl(cx + R * 0.08 * Math.cos(a), cy + R * 0.08 * Math.sin(a), 1.2, ph, H * (0.55 + 0.15 * jitter(i + 2)), C.leafDark));
      }
      // Las hojas, en arco: suben desde el centro y caen hacia fuera, más largas en la dirección en que salen.
      for (let i = 0; i < 7; i++) {
        const a = (i * 2 * Math.PI) / 7 + 0.3;
        const ca = Math.abs(Math.cos(a));
        const sa = Math.abs(Math.sin(a));
        const lift = 0.06 * (i % 3);
        const color = i % 2 ? C.leafLight : C.leaf;
        const k1 = R * 0.3;
        const k2 = R * 0.3;
        out.push(cball(cx + R * 0.3 * Math.cos(a), cy + R * 0.3 * Math.sin(a), k1 * (0.45 + 0.55 * ca), k1 * (0.45 + 0.55 * sa), ph + H * (0.74 + lift), H * 0.07, color));
        out.push(cball(cx + R * 0.66 * Math.cos(a), cy + R * 0.66 * Math.sin(a), k2 * (0.4 + 0.6 * ca), k2 * (0.4 + 0.6 * sa), ph + H * (0.6 + lift), H * 0.07, color));
      }
      out.push(cball(cx, cy, R * 0.22, R * 0.22, h - H * 0.16, H * 0.16, C.leafLight));
      return out;
    },
  },
  {
    id: 'bambu',
    name: 'Bambú en jardinera',
    cat: 'plantas',
    w: 100,
    d: 30,
    h: 190,
    plan(w, d) {
      const n = Math.max(3, Math.round(w / 11));
      const out: Prim[] = [rect(0, 0, w, d)];
      for (let i = 0; i < n; i++) out.push(rosette(((i + 0.5) * w) / n, d * (i % 2 ? 0.35 : 0.65), Math.min(9, d * 0.4), 6, 0.45, i));
      return out;
    },
    body(w, d, h) {
      const ph = Math.min(45, h * 0.24);
      const H = h - ph;
      const n = Math.max(3, Math.round(w / 11));
      const out: Part[] = [cbox(0, 0, w, d, 0, ph, C.wood), cbox(2, 2, w - 4, d - 4, ph - 1, 1.5, C.soil)];
      const ry = Math.min(6, d * 0.3);
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) * w) / n;
        const y = d * (i % 2 ? 0.35 : 0.65);
        const top = ph + H * (0.7 + 0.3 * jitter(i + 1));
        out.push(ccyl(x, y, 1.4, ph, top - ph, '#93ad5c'));
        // Mechones de hojas, a un lado y a otro, cada vez más arriba.
        const rx = Math.min(6, (w / n) * 0.7);
        [0.5, 0.68, 0.84, 0.97].forEach((k, j) => {
          const side = (i + j) % 2 ? 1 : -1;
          const tx = Math.min(w - rx, Math.max(rx, x + side * rx * 0.6));
          out.push(cball(tx, y, rx, ry * 0.8, ph + (top - ph) * k - 6, 10, (i + j) % 3 ? C.leaf : C.leafLight));
        });
      }
      return out;
    },
  },
  {
    id: 'jardinera-flores',
    name: 'Jardinera con flores',
    cat: 'plantas',
    w: 80,
    d: 25,
    h: 45,
    plan(w, d) {
      const n = Math.max(3, Math.round(w / 9));
      const out: Prim[] = [rect(0, 0, w, d), rect(2, 2, w - 4, d - 4, { fill: 'plant' })];
      for (let i = 0; i < n; i++) out.push(circle(((i + 0.5) * w) / n, d * (i % 2 ? 0.35 : 0.65), Math.min(3.2, d * 0.15)));
      return out;
    },
    body(w, d, h) {
      const ph = h * 0.55;
      const n = Math.max(3, Math.round(w / 9));
      const flowers = [C.red, C.yellow, C.purple, C.pink, C.white, C.coral];
      const out: Part[] = [cbox(0, 0, w, d, 0, ph, C.terracotta), cball(w / 2, d / 2, (w / 2) * 0.97, (d / 2) * 0.9, ph - 4, (h - ph) * 0.8, C.leaf)];
      const r = Math.min(3.2, d * 0.15);
      for (let i = 0; i < n; i++) {
        const z = Math.min(h - 5, ph + (h - ph) * 0.5 + (i % 3) * 1.5);
        out.push(cball(((i + 0.5) * w) / n, d * (i % 2 ? 0.35 : 0.65), r, r, z, 5, flowers[i % flowers.length]));
      }
      return out;
    },
  },
  {
    id: 'planta-colgante',
    name: 'Planta colgante',
    cat: 'plantas',
    w: 45,
    d: 45,
    h: 100,
    z0: 150,
    plan: (w, d) => [rosette(w / 2, d / 2, Math.min(w, d) / 2, 6, 0.5), circle(w / 2, d / 2, (Math.min(w, d) / 2) * 0.45)],
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      const cx = w / 2;
      const cy = d / 2;
      const zp = h * 0.38;
      const ph = h * 0.17;
      const out: Part[] = [
        ccyl(cx, cy, 0.4, zp + ph, h - zp - ph, C.black),
        ccyl(cx, cy, (R * 0.45) / 1.35, zp, ph, C.ceramic, 1.35),
        cball(cx, cy, R * 0.6, R * 0.6, zp + ph - 7, 14, C.leaf),
        cball(cx + R * 0.15, cy - R * 0.1, R * 0.35, R * 0.35, zp + ph - 2, 9, C.leafLight),
      ];
      // Tallos que cuelgan por el borde de la maceta, con hojas a lo largo.
      for (let i = 0; i < 9; i++) {
        const a = (i * 2 * Math.PI) / 9 + 0.4;
        const x = cx + R * 0.5 * Math.cos(a);
        const y = cy + R * 0.5 * Math.sin(a);
        const len = zp * (0.45 + 0.55 * jitter(i + 3));
        const z0 = zp + ph * 0.6 - len;
        out.push(ccyl(x, y, 0.5, z0, len, C.leafDark));
        for (let k = 0; k < 3; k++) {
          const lz = z0 + (len * k) / 3;
          const side = k % 2 ? 1 : -1;
          out.push(cball(x + side * 1.8 * Math.cos(a + Math.PI / 2), y + side * 1.8 * Math.sin(a + Math.PI / 2), 2.6, 2.6, lz, 4, (i + k) % 2 ? C.leaf : C.leafLight));
        }
      }
      return out;
    },
  },
  {
    id: 'maceta-pequena',
    name: 'Maceta pequeña (para mesas y estantes)',
    cat: 'plantas',
    w: 22,
    d: 22,
    h: 30,
    rests: true,
    plan: (w, d) => [circle(w / 2, d / 2, (Math.min(w, d) / 2) * 0.75, { fill: 'none', dash: true }), rosette(w / 2, d / 2, (Math.min(w, d) / 2) * 0.95, 6, 0.6)],
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      const ph = h * 0.45;
      return [
        ...pot(w / 2, d / 2, R * 0.75, ph, C.terracotta, 1.12),
        ...crown(
          w / 2,
          d / 2,
          R,
          ph,
          h,
          [
            [0, 0, 0.45, 0.45, C.leafLight],
            [0.42, 0, 0.3, 0.34, C.cactus],
            [-0.42, 0.05, 0.3, 0.34, C.cactus],
            [0, 0.42, 0.28, 0.32, C.leaf],
            [0.05, -0.42, 0.3, 0.32, C.leaf],
          ],
          1.2,
        ),
      ];
    },
  },

  // Cuadros
  {
    id: 'cuadro-pequeno',
    name: 'Cuadro pequeño',
    cat: 'deco',
    w: 30,
    d: 3,
    h: 40,
    z0: 145,
    plan: onWall,
    body: (w, d, h) =>
      framed(0, 0, w, d, h, 1.5, C.black, C.cream, [
        { x: 0.2, z: 0.45, w: 0.6, h: 0.45, c: C.coral, shape: 'disc' },
        { x: 0.2, z: 0.12, w: 0.6, h: 0.2, c: C.ochre },
        { x: 0.2, z: 0.38, w: 0.6, h: 0.025, c: C.navy },
      ]),
  },
  {
    id: 'cuadro-mediano',
    name: 'Cuadro mediano (abstracto)',
    cat: 'deco',
    w: 60,
    d: 3,
    h: 80,
    z0: 120,
    plan: onWall,
    body: (w, d, h) =>
      framed(0, 0, w, d, h, 2.5, C.wood, C.cream, [
        { x: 0.08, z: 0.45, w: 0.5, h: 0.47, c: C.teal },
        { x: 0.6, z: 0.6, w: 0.32, h: 0.32, c: C.ochre },
        { x: 0.35, z: 0.1, w: 0.57, h: 0.3, c: C.coral },
        { x: 0.1, z: 0.08, w: 0.3, h: 0.3, c: C.blush, shape: 'disc' },
        { x: 0.08, z: 0.41, w: 0.84, h: 0.025, c: C.navy },
      ]),
  },
  {
    id: 'cuadro-grande',
    name: 'Cuadro grande (paisaje)',
    cat: 'deco',
    w: 120,
    d: 4,
    h: 80,
    z0: 110,
    plan: onWall,
    // Lienzo sin marco: cielo, sol, dos colinas y el campo delante.
    body: (w, d, h) =>
      framed(0, 0, w, d, h, 0, C.black, C.sky, [
        { x: 0.66, z: 0.56, w: 0.2, h: 0.3, c: C.coral, shape: 'disc' },
        { x: 0, z: 0.08, w: 0.72, h: 0.62, c: C.teal, shape: 'oval' },
        { x: 0.42, z: 0.05, w: 0.58, h: 0.5, c: C.leaf, shape: 'oval' },
        { x: 0, z: 0, w: 1, h: 0.3, c: C.olive },
      ]),
  },
  {
    id: 'triptico',
    name: 'Tríptico',
    cat: 'deco',
    w: 150,
    d: 3,
    h: 60,
    z0: 120,
    plan: (w, d) => {
      const gap = w * 0.03;
      const pw = (w - 2 * gap) / 3;
      return [0, 1, 2].map((i) => rect(i * (pw + gap), 0, pw, d));
    },
    // Tres lienzos que hacen un paisaje: el mar abajo, de lado a lado, y el sol en el del centro.
    body(w, d, h) {
      const gap = w * 0.03;
      const pw = (w - 2 * gap) / 3;
      const sea: Art = { x: 0, z: 0, w: 1, h: 0.32, c: C.navy };
      const stripes: Art[] = [
        { x: 0, z: 0.36, w: 1, h: 0.03, c: C.sand },
        { x: 0, z: 0.42, w: 1, h: 0.02, c: C.sand },
      ];
      return [
        ...framed(0, 0, pw, d, h, 0, C.black, C.blush, [...stripes, { x: 0.25, z: 0.66, w: 0.55, h: 0.14, c: C.white, shape: 'oval' }, sea]),
        ...framed(pw + gap, 0, pw, d, h, 0, C.black, C.blush, [{ x: 0.12, z: 0.3, w: 0.76, h: 0.62, c: C.ochre, shape: 'disc' }, sea]),
        ...framed(2 * (pw + gap), 0, pw, d, h, 0, C.black, C.blush, [...stripes, sea]),
      ];
    },
  },
  {
    id: 'galeria',
    name: 'Composición de cuadros',
    cat: 'deco',
    w: 160,
    d: 3,
    h: 100,
    z0: 100,
    plan: onWall,
    // Cinco marcos de tamaños distintos, como se cuelgan en una pared de galería.
    body(w, d, h) {
      const at = (x: number, z: number, fw: number, fh: number, f: number, fc: string, bg: string, art: Art[]) => framed(x * w, z * h, fw * w, d, fh * h, f, fc, bg, art);
      return [
        ...at(0, 0.32, 0.27, 0.68, 1.5, C.black, C.cream, [
          { x: 0.2, z: 0.45, w: 0.6, h: 0.35, c: C.coral, shape: 'disc' },
          { x: 0.2, z: 0.15, w: 0.6, h: 0.08, c: C.navy },
        ]),
        ...at(0.31, 0.56, 0.36, 0.44, 2, C.wood, C.sky, [
          { x: 0.68, z: 0.55, w: 0.18, h: 0.3, c: C.yellow, shape: 'disc' },
          { x: 0, z: 0.05, w: 0.75, h: 0.6, c: C.leaf, shape: 'oval' },
          { x: 0, z: 0, w: 1, h: 0.25, c: C.olive },
        ]),
        ...at(0.31, 0, 0.2, 0.5, 1.5, C.white, C.sand, [
          { x: 0.48, z: 0.05, w: 0.04, h: 0.45, c: C.leafDark },
          { x: 0.28, z: 0.3, w: 0.44, h: 0.6, c: C.leaf, shape: 'oval' },
        ]),
        ...at(0.55, 0.08, 0.14, 0.4, 1.2, C.black, C.teal, [{ x: 0.2, z: 0.2, w: 0.6, h: 0.6, c: C.ochre }]),
        ...at(0.73, 0.38, 0.27, 0.62, 2, C.wood, C.cream, [
          { x: 0.1, z: 0.5, w: 0.8, h: 0.4, c: C.navy },
          { x: 0.1, z: 0.1, w: 0.5, h: 0.32, c: C.ochre },
        ]),
      ];
    },
  },
  {
    id: 'lamina-botanica',
    name: 'Lámina botánica',
    cat: 'deco',
    w: 40,
    d: 2.5,
    h: 55,
    z0: 140,
    plan: onWall,
    body: (w, d, h) =>
      framed(0, 0, w, d, h, 1.5, C.white, C.cream, [
        { x: 0.49, z: 0.08, w: 0.02, h: 0.62, c: C.leafDark },
        { x: 0.17, z: 0.45, w: 0.33, h: 0.17, c: C.leaf, shape: 'oval' },
        { x: 0.5, z: 0.55, w: 0.33, h: 0.17, c: C.leaf, shape: 'oval' },
        { x: 0.19, z: 0.24, w: 0.31, h: 0.16, c: C.leafDark, shape: 'oval' },
        { x: 0.5, z: 0.32, w: 0.31, h: 0.16, c: C.leafDark, shape: 'oval' },
        { x: 0.38, z: 0.66, w: 0.24, h: 0.26, c: C.leafLight, shape: 'oval' },
      ]),
  },

  // Espejos: de recibidor, de baño (salen también en Baño) y de pie.
  {
    id: 'espejo-redondo',
    name: 'Espejo redondo (marco de latón)',
    cat: 'espejos',
    w: 60,
    d: 4,
    h: 60,
    z0: 130,
    plan: onWall,
    body: (w, d, h) => roundMirror(w / 2, h / 2, w / 2, h / 2, d, 3, C.brass),
  },
  {
    id: 'espejo-sol',
    name: 'Espejo sol (rayos de latón)',
    cat: 'espejos',
    w: 90,
    d: 4,
    h: 90,
    z0: 115,
    plan: onWall,
    body(w, d, h) {
      const cx = w / 2;
      const zc = h / 2;
      const R = Math.min(w, h) / 2;
      const out = roundMirror(cx, zc, R * 0.42, R * 0.42, d, R * 0.05, C.brass);
      // Dieciséis rayos de cuentas que menguan hacia fuera, largos y cortos alternos.
      const ry = (d - 1) / 2;
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8;
        const long = k % 2 === 0;
        let rho = R * 0.45;
        for (let j = 0; j < (long ? 7 : 4); j++) {
          const r = R * (0.06 - 0.007 * j) * (long ? 1 : 0.75);
          rho += j === 0 ? r : 0.95 * r;
          out.push(cball(cx + rho * Math.sin(a), ry, r, ry, zc + rho * Math.cos(a) - r, 2 * r, C.brass));
          rho += 0.95 * r;
        }
      }
      return out;
    },
  },
  {
    id: 'espejo-arco',
    name: 'Espejo de arco',
    cat: 'espejos',
    w: 60,
    d: 3,
    h: 110,
    z0: 90,
    plan: onWall,
    body(w, d, h) {
      // Arriba, medio óvalo del ancho del espejo; marco negro fino.
      const rz = Math.min(w, h) / 2;
      const f = 1.5;
      return [
        cbox(0, 0, w, d - 0.5, 0, h - rz, C.black),
        cdisc(w / 2, 0, d - 0.5, w / 2, h - 2 * rz, 2 * rz, C.black),
        mirrorPane(f, 0, w - 2 * f, d, f, h - rz - f),
        disc(w / 2, 0, d, w / 2 - f, h - 2 * rz + f, 2 * (rz - f), 'mirror'),
      ];
    },
  },
  {
    id: 'espejo-ventana',
    name: 'Espejo de ventana (seis cuarterones)',
    cat: 'espejos',
    w: 70,
    d: 3,
    h: 100,
    z0: 95,
    plan: onWall,
    body(w, d, h) {
      const f = 2.5;
      const b = 1.5;
      return [
        ...rectMirror(0, 0, w, d, h, f, C.black),
        cbox(w / 2 - b / 2, 0, b, d, f, h - 2 * f, C.black),
        ...[1 / 3, 2 / 3].map((k) => cbox(f, 0, w - 2 * f, d, f + k * (h - 2 * f) - b / 2, b, C.black)),
      ];
    },
  },
  {
    id: 'espejo-cuadrado',
    name: 'Espejo cuadrado grande (marco de madera)',
    cat: 'espejos',
    w: 90,
    d: 4,
    h: 90,
    z0: 105,
    plan: onWall,
    body: (w, d, h) => rectMirror(0, 0, w, d, h, Math.min(7, w * 0.08, h * 0.08), C.wood),
  },
  {
    id: 'espejo-clasico',
    name: 'Espejo ovalado clásico (marco dorado)',
    cat: 'espejos',
    w: 65,
    d: 5,
    h: 90,
    z0: 110,
    plan: onWall,
    body(w, d, h) {
      const cx = w / 2;
      const zc = h / 2;
      const rx = w / 2;
      const rz = h / 2;
      const out: Part[] = [cdisc(cx, 0, d - 1.5, rx, 0, h, C.gold)];
      // Un collar de cuentas en el marco y un filete más claro alrededor de la luna.
      const br = Math.min(rx, rz) * 0.045;
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI) / 12;
        out.push(cball(cx + rx * 0.9 * Math.sin(a), d - 1.5, br, 0.9, zc + rz * 0.9 * Math.cos(a) - br, 2 * br, C.brass));
      }
      out.push(cdisc(cx, 0, d - 1, rx * 0.8, zc - rz * 0.8, 1.6 * rz, C.brass), disc(cx, 0, d - 0.5, rx * 0.76, zc - rz * 0.76, 1.52 * rz, 'mirror'));
      return out;
    },
  },
  {
    id: 'espejos-trio',
    name: 'Composición de tres espejos redondos',
    cat: 'espejos',
    w: 100,
    d: 3,
    h: 80,
    z0: 115,
    plan: onWall,
    body(w, d, h) {
      // Uno grande, uno mediano y uno pequeño, cada uno con su aro: latón, negro y madera.
      const s = Math.min(w / 100, h / 80);
      return [
        ...roundMirror(w * 0.32, h * 0.575, 30 * s, 30 * s, d, 2.5 * s, C.brass),
        ...roundMirror(w * 0.81, h * 0.75, 16 * s, 16 * s, d, 2 * s, C.black),
        ...roundMirror(w * 0.76, h * 0.275, 11 * s, 11 * s, d, 2 * s, C.wood),
      ];
    },
  },
  {
    id: 'espejo-cuerpo',
    name: 'Espejo de cuerpo entero (de pared)',
    cat: 'espejos',
    w: 50,
    d: 3,
    h: 160,
    z0: 30,
    plan: onWall,
    body: (w, d, h) => rectMirror(0, 0, w, d, h, 3, C.wood),
  },
  {
    id: 'espejo-pie',
    name: 'Espejo de pie',
    cat: 'espejos',
    w: 60,
    d: 5,
    h: 170,
    plan: (w, d) => [rect(0, 0, w, d), rect(3, d * 0.5, w - 6, d * 0.5, { fill: 'glass' })],
    body: (w, d, h) => [cbox(0, 0, w, d - 0.5, 0, h, C.wood), mirrorPane(4, d - 1, w - 8, 1, 4, h - 8)],
  },
  {
    id: 'espejo-bano-led',
    name: 'Espejo de baño con luz',
    cat: 'espejos',
    also: ['bano'],
    w: 80,
    d: 3,
    h: 65,
    z0: 115,
    plan: onWall,
    body(w, d, h) {
      // Sin marco, con una tira de luz a unos centímetros del borde.
      const i = Math.min(4, w * 0.06, h * 0.06);
      return [mirrorPane(0, 0, w, d - 0.3, 0, h), ...ledBand(i, d - 0.3, w - 2 * i, 0.3, i, h - 2 * i, 1.2)];
    },
  },
  {
    id: 'espejo-bano-redondo-led',
    name: 'Espejo de baño redondo con luz',
    cat: 'espejos',
    also: ['bano'],
    w: 70,
    d: 3,
    h: 70,
    z0: 115,
    plan: onWall,
    body(w, d, h) {
      // Un anillo de luz: un disco de luz entre la luna de atrás y la de delante.
      const i = Math.min(4, w * 0.06, h * 0.06);
      const t = 1.2;
      return [
        disc(w / 2, 0, d - 0.6, w / 2, 0, h, 'mirror'),
        disc(w / 2, 0, d - 0.3, w / 2 - i, i, h - 2 * i, 'light'),
        disc(w / 2, 0, d, w / 2 - i - t, i + t, h - 2 * (i + t), 'mirror'),
      ];
    },
  },
  {
    id: 'espejo-bano-cuadrado',
    name: 'Espejo de baño cuadrado (marco negro)',
    cat: 'espejos',
    also: ['bano'],
    w: 60,
    d: 3,
    h: 60,
    z0: 120,
    plan: onWall,
    body: (w, d, h) => rectMirror(0, 0, w, d, h, 2, C.black),
  },
  {
    id: 'espejo-bano-ovalado',
    name: 'Espejo de baño ovalado',
    cat: 'espejos',
    also: ['bano'],
    w: 50,
    d: 3,
    h: 75,
    z0: 112,
    plan: onWall,
    body: (w, d, h) => roundMirror(w / 2, h / 2, w / 2, h / 2, d, 1, C.chrome),
  },
  {
    id: 'espejo-bano-capsula',
    name: 'Espejo de baño cápsula',
    cat: 'espejos',
    also: ['bano'],
    w: 45,
    d: 3,
    h: 90,
    z0: 105,
    plan: onWall,
    body: (w, d, h) => capsuleMirror(w, d, h, 1.5, C.black),
  },
  {
    id: 'espejo-bano-doble',
    name: 'Espejos redondos para lavabo doble',
    cat: 'espejos',
    also: ['bano'],
    w: 140,
    d: 3,
    h: 60,
    z0: 115,
    plan: onWall,
    // Uno encima de cada seno del lavabo doble (a un cuarto y a tres cuartos del ancho).
    body: (w, d, h) => [0.25, 0.75].flatMap((k) => roundMirror(w * k, h / 2, Math.min(w * 0.2, h / 2), Math.min(w * 0.2, h / 2), d, 1.5, C.brass)),
  },
  {
    id: 'espejo-bano-armario',
    name: 'Armario de baño con espejo',
    cat: 'espejos',
    also: ['bano'],
    w: 80,
    d: 14,
    h: 70,
    z0: 115,
    plan: (w, d) => [rect(0, 0, w, d), rect(0, d - 1.5, w, 1.5, { fill: 'glass' }), line(w / 2, d - 1.5, w / 2, d)],
    // Caja blanca con dos puertas de espejo.
    body: (w, d, h) => [box(0, 0, w, d - 1.5, 0, h), mirrorPane(0, d - 1.5, w / 2 - 0.2, 1.5, 0, h), mirrorPane(w / 2 + 0.2, d - 1.5, w / 2 - 0.2, 1.5, 0, h)],
  },
  {
    id: 'espejo-bano-aplique',
    name: 'Espejo de baño con aplique',
    cat: 'espejos',
    also: ['bano'],
    w: 90,
    d: 12,
    h: 75,
    z0: 115,
    plan: (w, d) => [rect(0, 0, w, 2.5), rect(w / 2 - 2, 2.5, 4, d - 6.5), rect(w * 0.2, d - 4, w * 0.6, 4)],
    body(w, d, h) {
      // Luna sin marco y, encima, un aplique cromado que sale de la pared con la luz por debajo.
      return [
        mirrorPane(0, 0, w, 2.5, 0, h - 12),
        cbox(w / 2 - 2, 0, 4, d - 4, h - 6, 2, C.chrome),
        cbox(w * 0.2, d - 4, w * 0.6, 4, h - 7, 3, C.chrome),
        { k: 'box', x: w * 0.2 + 0.5, y: d - 3.5, w: w * 0.6 - 1, d: 3, z0: h - 8.5, h: 1.5, m: 'light' },
      ];
    },
  },

  // Relojes
  {
    id: 'reloj-pared',
    name: 'Reloj de pared',
    cat: 'deco',
    w: 32,
    d: 5,
    h: 32,
    z0: 185,
    plan: onWall,
    body: (w, d, h) => clockFace(w, d, h, C.black, C.white, C.black, 3, C.red),
  },
  {
    id: 'reloj-grande',
    name: 'Reloj de pared grande',
    cat: 'deco',
    w: 70,
    d: 5,
    h: 70,
    z0: 160,
    plan: onWall,
    body: (w, d, h) => clockFace(w, d, h, C.brass, C.black, C.brass, 9),
  },
  {
    id: 'reloj-pie',
    name: 'Reloj de pie',
    cat: 'deco',
    w: 50,
    d: 30,
    h: 200,
    plan: (w, d) => [rect(0, 0, w, d), rect(w * 0.12, 0, w * 0.76, d * 0.85, { fill: 'none' })],
    // Peana, cuerpo con la puerta de cristal y el péndulo dentro, y capitel con la esfera.
    body(w, d, h) {
      const zb = h * 0.18;
      const zw = h * 0.5;
      const zh = zb + zw;
      const hh = h - zh - 6;
      const fd = d * 0.85;
      const face = Math.min(w * 0.72, hh * 0.86);
      const fz = zh + (hh - face) / 2;
      const t = face * 0.05;
      return [
        cbox(0, 0, w, d, 0, zb, C.woodDark),
        cbox(w * 0.12, 0, w * 0.76, 2, zb, zw, C.wood),
        cbox(w * 0.12, 0, 3, fd, zb, zw, C.wood),
        cbox(w * 0.88 - 3, 0, 3, fd, zb, zw, C.wood),
        { k: 'box', x: w * 0.12 + 3, y: fd - 1, w: w * 0.76 - 6, d: 1, z0: zb, h: zw, m: 'glass' },
        cbox(w / 2 - 0.5, d * 0.45, 1, 1, zb + zw * 0.3, zw * 0.62, C.brass),
        cball(w / 2, d * 0.45 + 0.5, w * 0.1, 1.2, zb + zw * 0.2, w * 0.2, C.brass),
        cbox(0, 0, w, d, zh, hh, C.woodDark),
        cbox(w * 0.08, 0, w * 0.84, d * 0.8, h - 6, 6, C.wood),
        cball(w / 2, d, face / 2, 0.6, fz, face, C.cream),
        cbox(w / 2, d + 0.4, face * 0.26, 0.4, fz + face / 2 - t / 2, t, C.black),
        cbox(w / 2 - t * 0.4, d + 0.6, t * 0.8, 0.4, fz + face / 2, face * 0.36, C.black),
      ];
    },
  },

  // Iluminación
  {
    id: 'lampara-pie',
    name: 'Lámpara de pie',
    cat: 'luz',
    w: 40,
    d: 40,
    h: 160,
    plan: (w, d) => [circle(w / 2, d / 2, Math.min(w, d) / 2), circle(w / 2, d / 2, (Math.min(w, d) / 2) * 0.72, { fill: 'none' }), circle(w / 2, d / 2, 1.5, { fill: 'dark' })],
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      const sh = Math.min(32, h * 0.25);
      return [ccyl(w / 2, d / 2, R * 0.6, 0, 2.5, C.black), ccyl(w / 2, d / 2, 1, 2.5, h - sh + 3 - 2.5, C.brass), shade(w / 2, d / 2, R, h - sh, sh)];
    },
  },
  {
    id: 'lampara-arco',
    name: 'Lámpara de arco',
    cat: 'luz',
    w: 40,
    d: 170,
    h: 210,
    // Peana contra la pared y el brazo que sale hacia delante, con la lámpara al final: para ponerla
    // detrás del sofá y que alumbre por encima.
    plan(w, d) {
      const r = Math.min(22, w / 2);
      return [rect(w / 2 - 15, 0, 30, 30), line(w / 2, 15, w / 2, d - r - 3, true), circle(w / 2, d - r - 3, r, { fill: 'none', dash: true })];
    },
    body(w, d, h) {
      const r = Math.min(22, w / 2);
      const cx = w / 2;
      const ly = d - r - 3;
      return [
        cbox(cx - 15, 0, 30, 30, 0, 6, C.cream),
        ccyl(cx, 15, 1.6, 6, h - 9, C.brass),
        cbox(cx - 1.2, 15, 2.4, ly - 15, h - 4, 2.4, C.brass),
        ccyl(cx, ly, 0.6, h - 55, 51, C.black),
        ccyl(cx, ly, r, h - 75, 20, C.brass, 0.3),
        ball(cx, ly, r * 0.45, r * 0.45, h - 82, r * 0.6, 'light'),
      ];
    },
  },
  {
    id: 'lampara-mesa',
    name: 'Lámpara de mesa',
    cat: 'luz',
    w: 30,
    d: 30,
    h: 50,
    rests: true,
    plan: (w, d) => [circle(w / 2, d / 2, Math.min(w, d) / 2), circle(w / 2, d / 2, (Math.min(w, d) / 2) * 0.75, { fill: 'none' })],
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      return [cball(w / 2, d / 2, R * 0.45, R * 0.45, 0, h * 0.42, C.teal), ccyl(w / 2, d / 2, 1, h * 0.42, h * 0.18, C.brass), shade(w / 2, d / 2, R, h * 0.58, h * 0.42, 0.75)];
    },
  },
  {
    id: 'lampara-techo',
    name: 'Lámpara de techo de campana',
    cat: 'luz',
    w: 45,
    d: 45,
    h: 75,
    z0: 175,
    ceiling: true,
    plan: (w, d) => [circle(w / 2, d / 2, Math.min(w, d) / 2), circle(w / 2, d / 2, 3)],
    // Florón en el techo, cable y campana abierta por abajo con la bombilla asomando.
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      return [
        ccyl(w / 2, d / 2, 6, h - 2, 2, C.black),
        ccyl(w / 2, d / 2, 0.4, 24, h - 26, C.black),
        ccyl(w / 2, d / 2, R, 4, 22, C.black, 0.25),
        ball(w / 2, d / 2, R * 0.35, R * 0.35, 0, R * 0.4, 'light'),
      ];
    },
  },
  {
    id: 'lampara-techo-plafon',
    name: 'Plafón de techo',
    cat: 'luz',
    w: 40,
    d: 40,
    h: 10,
    z0: 250,
    ceiling: true,
    plan: (w, d) => [circle(w / 2, d / 2, Math.min(w, d) / 2), circle(w / 2, d / 2, (Math.min(w, d) / 2) * 0.8, { fill: 'none' })],
    // Aro blanco pegado al techo y el difusor de luz debajo, un poco abombado.
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      return [ccyl(w / 2, d / 2, R, h * 0.75, h * 0.25, C.white), lit(w / 2, d / 2, R * 0.9, 0, h * 0.75, 1.1)];
    },
  },
  {
    id: 'lampara-techo-globo',
    name: 'Lámpara colgante de globo',
    cat: 'luz',
    w: 30,
    d: 30,
    h: 80,
    z0: 180,
    ceiling: true,
    plan: (w, d) => [circle(w / 2, d / 2, Math.min(w, d) / 2), circle(w / 2, d / 2, 2.5)],
    // Florón de latón, cable y globo de cristal opal encendido.
    body(w, d, h) {
      const R = Math.min(w, d, h * 0.6) / 2;
      const cable = 2 * R + 3;
      return [
        ccyl(w / 2, d / 2, Math.min(6, R * 0.5), h - 2, 2, C.brass),
        ccyl(w / 2, d / 2, 0.4, cable, Math.max(0.5, h - 2 - cable), C.black),
        ccyl(w / 2, d / 2, R * 0.2, 2 * R - 1, 4, C.brass),
        ball(w / 2, d / 2, R, R, 0, 2 * R, 'light'),
      ];
    },
  },
  {
    id: 'lampara-techo-ratan',
    name: 'Lámpara colgante de ratán',
    cat: 'luz',
    w: 50,
    d: 50,
    h: 75,
    z0: 185,
    ceiling: true,
    plan: (w, d) => [circle(w / 2, d / 2, Math.min(w, d) / 2), circle(w / 2, d / 2, (Math.min(w, d) / 2) * 0.55, { fill: 'none' }), circle(w / 2, d / 2, 3)],
    // Campana de fibra natural, ancha y baja, con la bombilla asomando por debajo.
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      const sh = Math.min(30, h * 0.45);
      return [
        ccyl(w / 2, d / 2, 6, h - 2, 2, C.wood),
        ccyl(w / 2, d / 2, 0.4, 3 + sh, Math.max(0.5, h - 5 - sh), C.black),
        ccyl(w / 2, d / 2, R, 3, sh, '#c8a165', 0.3),
        ball(w / 2, d / 2, R * 0.3, R * 0.3, 0, R * 0.45, 'light'),
      ];
    },
  },
  {
    id: 'lampara-techo-triple',
    name: 'Lámpara colgante triple (isla o mesa)',
    cat: 'luz',
    also: ['comedor', 'cocina'],
    w: 120,
    d: 25,
    h: 85,
    z0: 175,
    ceiling: true,
    plan(w, d) {
      const R = Math.min(w / 7, d / 2, 14);
      return [rect(0, d / 2 - 2, w, 4), ...[0, 1, 2].map((i) => circle((w * (i + 0.5)) / 3, d / 2, R))];
    },
    // Barra en el techo y tres campanas negras, cada una con su cable y su bombilla.
    body(w, d, h) {
      const R = Math.min(w / 7, d / 2, 14);
      const sh = Math.min(20, h * 0.3);
      const out: Part[] = [cbox(0, d / 2 - 2, w, 4, h - 2, 2, C.black)];
      for (let i = 0; i < 3; i++) {
        const cx = (w * (i + 0.5)) / 3;
        out.push(
          ccyl(cx, d / 2, R, 3, sh, C.black, 0.35),
          ccyl(cx, d / 2, Math.min(1.5, R * 0.3), 2 + sh, 2, C.brass),
          ccyl(cx, d / 2, 0.35, 4 + sh, Math.max(0.5, h - 6 - sh), C.black),
          ball(cx, d / 2, R * 0.35, R * 0.35, 0, R * 0.5, 'light'),
        );
      }
      return out;
    },
  },
  {
    id: 'lampara-techo-arana',
    name: 'Lámpara de araña',
    cat: 'luz',
    w: 70,
    d: 70,
    h: 85,
    z0: 175,
    ceiling: true,
    plan(w, d) {
      const R = Math.min(w, d) / 2;
      return [circle(w / 2, d / 2, R), circle(w / 2, d / 2, R - 3, { fill: 'none' }), circle(w / 2, d / 2, 4)];
    },
    // Florón y vástago de latón, cuerpo central, aro con ocho velas encendidas y lágrimas de cristal.
    body(w, d, h) {
      const cx = w / 2;
      const cy = d / 2;
      const Ra = Math.min(w, d) / 2 - 3;
      const za = Math.min(25, h * 0.3);
      const out: Part[] = [
        ccyl(cx, cy, 7, h - 2, 2, C.brass),
        ccyl(cx, cy, 0.8, za + 14, Math.max(0.5, h - 16 - za), C.brass),
        cball(cx, cy, 5, 5, za - 4, 18, C.brass),
        cbox(cx - Ra, cy - 0.6, 2 * Ra, 1.2, za, 1.2, C.brass),
        cbox(cx - 0.6, cy - Ra, 1.2, 2 * Ra, za, 1.2, C.brass),
      ];
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        out.push(cball(cx + Ra * Math.cos(a), cy + Ra * Math.sin(a), 1, 1, za, 1.6, C.brass));
      }
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const px = cx + Ra * Math.cos(a);
        const py = cy + Ra * Math.sin(a);
        out.push(ccyl(px, py, 2.2, za + 1, 1.5, C.brass, 1.3), ccyl(px, py, 1.1, za + 2.5, 7, C.cream), ball(px, py, 1.1, 1.1, za + 9.5, 3, 'light'));
        const b = a + Math.PI / 8;
        out.push({ k: 'ball', cx: cx + Ra * 0.8 * Math.cos(b), cy: cy + Ra * 0.8 * Math.sin(b), rx: 1.2, ry: 1.2, z0: za - 6, h: 4, m: 'glass' });
      }
      return out;
    },
  },
  {
    id: 'lampara-techo-carril',
    name: 'Carril de focos',
    cat: 'luz',
    w: 150,
    d: 6,
    h: 16,
    z0: 244,
    ceiling: true,
    plan(w, d) {
      const n = Math.max(2, Math.round(w / 40));
      return [rect(0, d / 2 - 1.5, w, 3), ...Array.from({ length: n }, (_, i) => circle((w * (i + 0.5)) / n, d / 2, Math.min(3.2, d / 2)))];
    },
    // Carril negro en el techo con un foco cada 40 cm, cada uno con su adaptador.
    body(w, d, h) {
      const n = Math.max(2, Math.round(w / 40));
      const r = Math.min(3.2, d / 2);
      const out: Part[] = [cbox(0, d / 2 - 1.5, w, 3, h - 3, 3, C.black)];
      for (let i = 0; i < n; i++) {
        const cx = (w * (i + 0.5)) / n;
        out.push(cbox(cx - 1.5, d / 2 - 1.5, 3, 3, h - 6, 3, C.black), ccyl(cx, d / 2, r, 1.2, Math.max(1, h - 7.2), C.black), lit(cx, d / 2, r * 0.75, 0, 1.2));
      }
      return out;
    },
  },
  {
    id: 'lampara-techo-ventilador',
    name: 'Ventilador de techo con luz',
    cat: 'luz',
    also: ['dormitorio'],
    w: 120,
    d: 120,
    h: 40,
    z0: 220,
    ceiling: true,
    plan(w, d) {
      const R = Math.min(w, d) / 2;
      return [
        circle(w / 2, d / 2, R, { fill: 'none', dash: true }),
        rect(w / 2 + 10, d / 2 - 7, R - 10, 14),
        rect(w / 2 - R, d / 2 - 7, R - 10, 14),
        rect(w / 2 - 7, d / 2 + 10, 14, R - 10),
        rect(w / 2 - 7, d / 2 - R, 14, R - 10),
        circle(w / 2, d / 2, 10),
      ];
    },
    // Florón, barra, motor y cuatro aspas de madera; debajo, la luz opal.
    body(w, d, h) {
      const cx = w / 2;
      const cy = d / 2;
      const R = Math.min(w, d) / 2;
      const zm = Math.min(8, h * 0.2);
      return [
        ccyl(cx, cy, 7, h - 3, 3, C.white),
        ccyl(cx, cy, 1.2, zm + 8, Math.max(0.5, h - 11 - zm), C.white),
        ccyl(cx, cy, 10, zm, 8, C.white),
        cbox(cx + 10, cy - 7, R - 10, 14, zm + 3, 0.8, C.wood),
        cbox(cx - R, cy - 7, R - 10, 14, zm + 3, 0.8, C.wood),
        cbox(cx - 7, cy + 10, 14, R - 10, zm + 3, 0.8, C.wood),
        cbox(cx - 7, cy - R, 14, R - 10, zm + 3, 0.8, C.wood),
        ball(cx, cy, 8, 8, 0, zm + 1, 'light'),
      ];
    },
  },

  // Ojos de buey y focos: van en el techo (o en el falso techo), del tamaño que se elija.
  {
    id: 'ojo-buey',
    name: 'Ojo de buey redondo',
    cat: 'luz',
    w: 9,
    d: 9,
    h: 1,
    z0: 259,
    ceiling: true,
    sizes: [7, 9, 12, 15, 20].map((s) => ({ label: `Ø ${s}`, w: s, d: s, h: 1 })),
    info: downInfo,
    plan: lum,
    // Aro blanco enrasado con el techo y la lente encendida.
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      return [ccyl(w / 2, d / 2, R, h * 0.3, h * 0.7, C.white), lit(w / 2, d / 2, R * 0.7, 0, h * 0.3)];
    },
  },
  {
    id: 'ojo-buey-cuadrado',
    name: 'Ojo de buey cuadrado',
    cat: 'luz',
    w: 9,
    d: 9,
    h: 1,
    z0: 259,
    ceiling: true,
    sizes: [9, 12, 17].map((s) => ({ label: `${s} × ${s}`, w: s, d: s, h: 1 })),
    info: downInfo,
    plan(w, d) {
      const k = Math.min(w, d) * 0.35;
      return [rect(0, 0, w, d), line(w / 2 - k, d / 2 - k, w / 2 + k, d / 2 + k), line(w / 2 + k, d / 2 - k, w / 2 - k, d / 2 + k)];
    },
    body: (w, d, h) => [cbox(0, 0, w, d, h * 0.3, h * 0.7, C.white), { k: 'box', x: w * 0.15, y: d * 0.15, w: w * 0.7, d: d * 0.7, z0: 0, h: h * 0.3, m: 'light' }],
  },
  {
    id: 'ojo-buey-orientable',
    name: 'Ojo de buey orientable',
    cat: 'luz',
    w: 9,
    d: 9,
    h: 2,
    z0: 258,
    ceiling: true,
    sizes: [9, 12].map((s) => ({ label: `Ø ${s}`, w: s, d: s, h: 2 })),
    info: (w) => `${downInfo(w)} La lente se inclina para alumbrar un cuadro o una pared.`,
    plan: lum,
    // Aro blanco, aro negro que asoma y la lente encendida, un poco ladeada hacia el frente.
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      return [ccyl(w / 2, d / 2, R, h * 0.65, h * 0.35, C.white), ccyl(w / 2, d / 2, R * 0.75, h * 0.15, h * 0.5, C.black), lit(w / 2, d / 2 + R * 0.12, R * 0.45, 0, h * 0.15)];
    },
  },
  {
    id: 'ojo-buey-cardan',
    name: 'Ojo de buey cardán (doble o triple)',
    cat: 'luz',
    w: 18,
    d: 9,
    h: 1.5,
    z0: 258.5,
    ceiling: true,
    sizes: [
      { label: 'Doble', w: 18, d: 9, h: 1.5 },
      { label: 'Triple', w: 27, d: 9, h: 1.5 },
    ],
    info: (w, d) => `Agujero rectangular en el techo de unos ${Math.round(w - 1)} × ${Math.round(d - 1)} cm, con ${Math.max(1, Math.round(w / d))} focos que se orientan por separado.`,
    plan(w, d) {
      const n = Math.max(1, Math.round(w / d));
      return [rect(0, 0, w, d), ...Array.from({ length: n }, (_, i) => circle((w * (i + 0.5)) / n, d / 2, Math.min(w / n, d) * 0.3, { fill: 'none' }))];
    },
    // Marco blanco con un cuadro negro por foco y su lente encendida.
    body(w, d, h) {
      const n = Math.max(1, Math.round(w / d));
      const c = w / n;
      const s = Math.min(c, d) * 0.8;
      const out: Part[] = [cbox(0, 0, w, d, h * 0.6, h * 0.4, C.white)];
      for (let i = 0; i < n; i++) {
        const cx = c * (i + 0.5);
        out.push(cbox(cx - s / 2, d / 2 - s / 2, s, s, h * 0.3, h * 0.3, C.black), lit(cx, d / 2, s * 0.32, 0, h * 0.3));
      }
      return out;
    },
  },
  {
    id: 'foco-superficie',
    name: 'Foco de superficie',
    cat: 'luz',
    w: 8,
    d: 8,
    h: 12,
    z0: 248,
    ceiling: true,
    sizes: [6, 8, 10].map((s) => ({ label: `Ø ${s}`, w: s, d: s, h: Math.round(s * 1.5) })),
    plan: lum,
    // Cilindro negro pegado al techo, con la luz por abajo.
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      return [ccyl(w / 2, d / 2, R * 0.8, h - 1, 1, C.black), ccyl(w / 2, d / 2, R, h * 0.08, h * 0.92 - 1, C.black), lit(w / 2, d / 2, R * 0.7, 0, h * 0.08)];
    },
  },

  // Apliques y lámparas de pie y de mesa
  {
    id: 'aplique-pared',
    name: 'Aplique de pared',
    cat: 'luz',
    w: 12,
    d: 12,
    h: 20,
    z0: 170,
    plan(w, d) {
      const R = Math.min(w / 2, d / 2 - 1, 5);
      return [rect(w / 2 - 3, 0, 6, 1.2), rect(w / 2 - 1, 1.2, 2, d - 2 * R - 1.2), circle(w / 2, d - R, R)];
    },
    // Cilindro negro separado de la pared que alumbra hacia arriba y hacia abajo.
    body(w, d, h) {
      const R = Math.min(w / 2, d / 2 - 1, 5);
      const cy = d - R;
      return [
        cbox(w / 2 - 3, 0, 6, 1.2, h * 0.3, h * 0.4, C.black),
        cbox(w / 2 - 1, 1.2, 2, Math.max(0.5, cy - R - 1.2 + 0.5), h / 2 - 1, 2, C.black),
        ccyl(w / 2, cy, R, 1.5, h - 3, C.black),
        lit(w / 2, cy, R * 0.8, h - 1.5, 1.5),
        lit(w / 2, cy, R * 0.8, 0, 1.5),
      ];
    },
  },
  {
    id: 'aplique-brazo',
    name: 'Aplique de brazo (lectura)',
    cat: 'luz',
    also: ['dormitorio'],
    w: 16,
    d: 45,
    h: 30,
    z0: 110,
    plan(w, d) {
      const R = Math.min(w / 2, 8);
      return [rect(w / 2 - 4, 0, 8, 1.5), line(w / 2, 1.5, w / 2, d - R), circle(w / 2, d - R, R)];
    },
    // Placa y brazo de latón y una pantalla de tela encendida al final, para leer en la cama o el sillón.
    body(w, d, h) {
      const R = Math.min(w / 2, 8);
      const sh = Math.min(14, h * 0.45);
      return [
        cbox(w / 2 - 4, 0, 8, 1.5, h - 14, 12, C.brass),
        cbox(w / 2 - 0.7, 1.5, 1.4, d - 1.5 - R, h - 8, 1.4, C.brass),
        ccyl(w / 2, d - R, 0.6, 2 + sh, Math.max(0.5, h - 8 - 2 - sh), C.brass),
        shade(w / 2, d - R, R, 2, sh, 0.7),
      ];
    },
  },
  {
    id: 'lampara-pie-tripode',
    name: 'Lámpara de pie de trípode',
    cat: 'luz',
    w: 55,
    d: 55,
    h: 155,
    plan(w, d) {
      const R = Math.min(w, d) / 2;
      return [circle(w / 2, d / 2, Math.min(R * 0.8, 22), { fill: 'none' }), ...[90, 210, 330].map((a) => circle(w / 2 + R * 0.85 * Math.cos((a * Math.PI) / 180), d / 2 + R * 0.85 * Math.sin((a * Math.PI) / 180), 1.5, { fill: 'dark' }))];
    },
    // Tres patas de madera que se juntan arriba, mástil y pantalla de tambor encendida.
    body(w, d, h) {
      const cx = w / 2;
      const cy = d / 2;
      const R = Math.min(w, d) / 2;
      const legs = h * 0.55;
      const sh = Math.min(30, h * 0.22);
      const out: Part[] = [];
      const n = 6;
      for (const a of [90, 210, 330]) {
        const ca = Math.cos((a * Math.PI) / 180);
        const sa = Math.sin((a * Math.PI) / 180);
        for (let i = 0; i < n; i++) {
          const r = (R - 1.2) * (1 - i / n) * 0.9 + 1;
          out.push(ccyl(cx + r * ca, cy + r * sa, 1.1, (legs * i) / n, legs / n + 0.5, C.wood));
        }
      }
      out.push(ccyl(cx, cy, 1, legs, Math.max(0.5, h - sh - legs + 3), C.black), shade(cx, cy, Math.min(R * 0.8, 22), h - sh, sh, 1));
      return out;
    },
  },
  {
    id: 'flexo',
    name: 'Flexo (lámpara de escritorio)',
    cat: 'luz',
    also: ['trabajo'],
    w: 18,
    d: 40,
    h: 45,
    rests: true,
    plan(w, d) {
      const r0 = Math.min(w / 2, 8);
      const hr = Math.min(w / 2, 7);
      return [circle(w / 2, r0, r0), line(w / 2, r0, w / 2, d - hr), circle(w / 2, d - hr, hr, { fill: 'none' })];
    },
    // Peana negra detrás, brazo de pie y brazo tumbado hacia delante, y la cabeza con la luz por abajo.
    body(w, d, h) {
      const r0 = Math.min(w / 2, 8);
      const hr = Math.min(w / 2, 7);
      return [
        ccyl(w / 2, r0, r0, 0, 2, C.black),
        cbox(w / 2 - 0.7, r0 - 0.7, 1.4, 1.4, 2, h - 8, C.black),
        cbox(w / 2 - 0.7, r0, 1.4, d - r0 - hr, h - 6, 1.4, C.black),
        ccyl(w / 2, d - hr, hr, h - 15, 10, C.black, 0.45),
        lit(w / 2, d - hr, hr * 0.8, h - 16, 1),
      ];
    },
  },

  // Objetos
  {
    id: 'estante-libros',
    name: 'Estante con libros',
    cat: 'deco',
    w: 80,
    d: 22,
    h: 32,
    z0: 140,
    plan: onWall,
    // Balda volada con libros de pie, una pila tumbada y una maceta pequeña al final.
    body(w, d, h) {
      const out: Part[] = [cbox(0, 0, w, d, 0, 2.5, C.wood)];
      const widths = [3, 2.5, 4, 3, 3.5, 2.5, 3];
      const heights = [0.85, 0.72, 0.92, 0.8, 0.68, 0.88, 0.75];
      const colors = [C.navy, C.coral, C.ochre, C.teal, C.cream, C.red, C.sand];
      let x = 2;
      for (let i = 0; x < w * 0.55; i++) {
        const bw = widths[i % widths.length];
        out.push(cbox(x, 1, bw, d * 0.8, 2.5, (h - 2.5) * heights[i % heights.length], colors[i % colors.length]));
        x += bw + 0.3;
      }
      const sw = Math.min(w * 0.18, w - x - 16);
      if (sw > 6) [C.navy, C.blush, C.teal].forEach((c, i) => out.push(cbox(x + 3 + i * 0.6, 2, sw - i * 1.2, d * 0.7, 2.5 + i * 2.6, 2.5, c)));
      const r = Math.min(6, d * 0.3, (h - 2.5) * 0.25);
      out.push(...pot(w - r - 2, d / 2, r, r * 1.6, C.terracotta, 1.12, 2.5));
      out.push(cball(w - r - 2, d / 2, r * 1.1, r * 1.1, 2.5 + r * 1.4, Math.min(r * 1.8, h - 2.5 - r * 1.4), C.leaf));
      return out;
    },
  },
  {
    id: 'libros',
    name: 'Pila de libros',
    cat: 'deco',
    w: 30,
    d: 22,
    h: 14,
    rests: true,
    plan: (w, d) => [rect(0, 0, w, d), rect(1.5, 1.5, w - 3, d - 3, { fill: 'none' })],
    body(w, d, h) {
      const t = h / 4;
      return [
        cbox(1, 1, w - 2, d - 2, 0, t, C.navy),
        cbox(0, 0.5, w - 3, d - 1.5, t, t * 0.9, C.coral),
        cbox(2, 2, w - 4, d - 3, t * 1.9, t * 1.1, C.ochre),
        cbox(1, 0, w - 2.5, d - 2, t * 3, t, C.teal),
      ];
    },
  },
  {
    id: 'jarron',
    name: 'Jarrón con ramas',
    cat: 'deco',
    w: 24,
    d: 24,
    h: 80,
    rests: true,
    plan(w, d) {
      const R = Math.min(w, d) / 2;
      return [circle(w / 2, d / 2, R * 0.75), ...[0, 1, 2, 3, 4].map((i) => circle(w / 2 + R * 0.55 * Math.cos(i * 1.3), d / 2 + R * 0.55 * Math.sin(i * 1.3), 1.5, { fill: 'none' }))];
    },
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      const vh = h * 0.3;
      const out: Part[] = [ccyl(w / 2, d / 2, R * 0.75, 0, vh, C.ceramic, 0.55), ccyl(w / 2, d / 2, R * 0.38, vh, h * 0.06, C.ceramic, 1.2)];
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3;
        const x = w / 2 + R * 0.3 * Math.cos(a);
        const y = d / 2 + R * 0.3 * Math.sin(a);
        const top = h * (0.72 + 0.28 * jitter(i + 1));
        out.push(ccyl(x, y, 0.5, vh, top - vh - 2, C.woodDark));
        for (let k = 0; k < 3; k++) out.push(cball(x + (k - 1) * 1.6, y, 1.6, 1.6, top - 3 - k * 7, 3, k % 2 ? C.white : C.pink));
      }
      return out;
    },
  },
  {
    id: 'frutero',
    name: 'Frutero',
    cat: 'deco',
    w: 32,
    d: 32,
    h: 14,
    rests: true,
    plan(w, d) {
      const R = Math.min(w, d) / 2;
      return [circle(w / 2, d / 2, R * 0.94), ...[[-0.3, -0.2], [0.3, 0.1], [-0.05, 0.35], [0.25, -0.35]].map(([x, y]) => circle(w / 2 + x * R, d / 2 + y * R, R * 0.28, { fill: 'none' }))];
    },
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      const bh = h * 0.55;
      const r = Math.min(R * 0.3, h * 0.42);
      const fruit = (x: number, y: number, c: string, long = 1) => cball(w / 2 + x * R, d / 2 + y * R, r * long, r, Math.max(0, Math.min(h - 2 * r, bh - r * 0.6)), 2 * r, c);
      return [ccyl(w / 2, d / 2, R * 0.55, 0, bh, C.ceramic, 1.7), fruit(-0.3, -0.2, C.orange), fruit(0.3, 0.1, C.orange), fruit(-0.05, 0.35, C.apple), fruit(0.22, -0.35, C.lemon, 1.3)];
    },
  },
  {
    id: 'acuario',
    name: 'Acuario',
    cat: 'deco',
    w: 80,
    d: 35,
    h: 50,
    rests: true,
    plan: (w, d) => [rect(0, 0, w, d), rect(2, 2, w - 4, d - 4, { fill: 'glass' })],
    // Peana, agua tras el cristal con grava, plantas y peces, y la tapa.
    body(w, d, h) {
      const zw = h - 8;
      const out: Part[] = [cbox(0, 0, w, d, 0, 4, C.black), cbox(0, 0, w, d, h - 4, 4, C.black), cbox(1, 1, w - 2, d - 2, 4, 4, C.sand), { k: 'box', x: 0, y: 0, w, d, z0: 4, h: zw, m: 'glass' }];
      for (let i = 0; i < 6; i++) {
        const x = w * (0.1 + 0.15 * i + 0.04 * jitter(i));
        out.push(cbox(x, d * (0.3 + 0.3 * jitter(i + 2)), 1.5, 1, 8, zw * (0.4 + 0.4 * jitter(i + 4)) - 4, i % 2 ? C.leaf : C.leafDark));
      }
      const fish: [number, number, number, string][] = [
        [0.25, 0.5, 0.55, C.orange],
        [0.55, 0.35, 0.7, C.yellow],
        [0.7, 0.6, 0.4, C.orange],
        [0.4, 0.65, 0.3, C.red],
      ];
      for (const [x, y, z, c] of fish) out.push(cball(w * x, d * y, 3, 1.2, 4 + zw * z, 2.4, c));
      return out;
    },
  },
  {
    id: 'puf',
    name: 'Puf',
    cat: 'deco',
    w: 50,
    d: 50,
    h: 42,
    plan: (w, d) => [circle(w / 2, d / 2, Math.min(w, d) / 2), circle(w / 2, d / 2, (Math.min(w, d) / 2) * 0.3, { fill: 'none' })],
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      return [ccyl(w / 2, d / 2, R, 0, h * 0.8, C.ochre), cball(w / 2, d / 2, R * 0.97, R * 0.97, h * 0.6, h * 0.4, '#e2b45c')];
    },
  },
  {
    id: 'alfombra-redonda',
    name: 'Alfombra redonda',
    cat: 'deco',
    w: 160,
    d: 160,
    h: 1,
    plan: (w, d) => [ellipse(w / 2, d / 2, w / 2, d / 2, { fill: 'none', dash: true }), ellipse(w / 2, d / 2, w * 0.39, d * 0.39, { fill: 'none', dash: true })],
    // Anillos de colores, cada uno un pelo más alto para que se vea encima del de fuera.
    body: (w, d, h) =>
      [
        [1, C.sand],
        [0.82, C.terracotta],
        [0.7, C.cream],
        [0.25, C.terracotta],
      ].map(([k, c], i) => ({ k: 'cyl', cx: w / 2, cy: d / 2, rx: (w / 2) * (k as number), ry: (d / 2) * (k as number), z0: 0, h: h * (0.6 + 0.13 * i), m: 'furn', color: c as string }) as Part),
  },
  {
    id: 'cortinas',
    name: 'Cortinas',
    cat: 'deco',
    w: 200,
    d: 12,
    h: 250,
    // Dos paños recogidos a los lados, con sus pliegues, y la barra arriba: delante de una ventana.
    plan(w, d) {
      const pw = w * 0.22;
      const nf = Math.max(3, Math.round(pw / 6));
      const out: Prim[] = [line(0, d * 0.4, w, d * 0.4, true)];
      for (const x0 of [0, w - pw]) for (let i = 0; i < nf; i++) out.push(line(x0 + (i * pw) / nf, i % 2 ? d * 0.45 : d, x0 + ((i + 1) * pw) / nf, i % 2 ? d : d * 0.45));
      return out;
    },
    body(w, d, h) {
      const pw = w * 0.22;
      const nf = Math.max(3, Math.round(pw / 6));
      const out: Part[] = [cbox(0, d * 0.4, w, 2, h - 4, 2, C.black), cball(2.5, d * 0.4 + 1, 2.5, 2.5, h - 5.5, 5, C.black), cball(w - 2.5, d * 0.4 + 1, 2.5, 2.5, h - 5.5, 5, C.black)];
      for (const x0 of [0, w - pw]) for (let i = 0; i < nf; i++) out.push(cbox(x0 + (i * pw) / nf, 1, pw / nf, (i % 2 ? d * 0.55 : d) - 1, 0, h - 6, C.linen));
      return out;
    },
  },
  {
    id: 'perchero',
    name: 'Perchero de pie',
    cat: 'deco',
    w: 45,
    d: 45,
    h: 180,
    plan(w, d) {
      const R = Math.min(w, d) / 2;
      return [circle(w / 2, d / 2, R * 0.75, { fill: 'none' }), circle(w / 2, d / 2, 2, { fill: 'dark' }), line(w / 2 - R * 0.35, d / 2, w / 2 + R * 0.35, d / 2), line(w / 2, d / 2 - R * 0.35, w / 2, d / 2 + R * 0.35)];
    },
    // Peana, palo de madera, cuatro colgadores y una bufanda colgada.
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      const cx = w / 2;
      const cy = d / 2;
      const out: Part[] = [ccyl(cx, cy, R * 0.75, 0, 3, C.black), ccyl(cx, cy, 1.6, 3, h - 6, C.wood), cball(cx, cy, 3, 3, h - 6, 6, C.wood)];
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) out.push(cball(cx + x * R * 0.32, cy + y * R * 0.32, 2, 2, h - 18, 4, C.brass));
      out.push(cbox(cx + R * 0.32 - 1, cy - 5, 2.5, 10, h - 80, 62, C.red));
      return out;
    },
  },
  {
    id: 'globo',
    name: 'Globo terráqueo',
    cat: 'deco',
    w: 30,
    d: 30,
    h: 42,
    rests: true,
    plan: (w, d) => [circle(w / 2, d / 2, (Math.min(w, d) / 2) * 0.8), circle(w / 2, d / 2, (Math.min(w, d) / 2) * 0.6, { fill: 'none', dash: true })],
    body(w, d, h) {
      const R = Math.min(w, d) / 2;
      const r = Math.min(R * 0.8, (h - 2 - h * 0.18) / 2);
      const zc = h - r;
      const out: Part[] = [ccyl(w / 2, d / 2, R * 0.6, 0, 2, C.woodDark), ccyl(w / 2, d / 2, 0.8, 2, zc - r - 2 + 1, C.brass), cball(w / 2, d / 2, r, r, zc - r, 2 * r, C.blue)];
      // Tierras que asoman de la esfera.
      for (const [az, el, k] of [[0.6, 0.4, 0.42], [2.4, -0.1, 0.36], [4.2, 0.6, 0.3], [5.3, -0.5, 0.28]]) {
        const nx = Math.cos(el) * Math.cos(az);
        const ny = Math.cos(el) * Math.sin(az);
        const nz = Math.sin(el);
        const s = r * k;
        out.push(cball(w / 2 + nx * r * 0.82, d / 2 + ny * r * 0.82, s, s, zc + nz * r * 0.82 - s * 0.8, s * 1.6, C.leaf));
      }
      return out;
    },
  },
];
