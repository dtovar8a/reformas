// Grabación en vídeo de la visita virtual: cada fotograma de la vista 3D se copia en un lienzo con el
// nombre de la estancia encima, y ese lienzo se graba con MediaRecorder (MP4 si el navegador sabe;
// si no, WebM).

const TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

/** Formato de vídeo que sabe grabar este navegador, o null si no sabe. */
export function videoMime(): string | null {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return null;
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

export class TourRecorder {
  readonly ext: string;
  private readonly out: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly rec: MediaRecorder;
  private readonly chunks: Blob[] = [];
  /** Se cumple cuando la grabación ha empezado de verdad (el codificador tarda un poco en arrancar). */
  readonly ready: Promise<void>;

  constructor(
    private readonly src: HTMLCanvasElement,
    private readonly mime: string,
    /** Rótulo de cada fotograma: número y nombre de la estancia. */
    private readonly caption: () => { count: string; name: string },
  ) {
    this.out = document.createElement('canvas');
    // Los codificadores quieren medidas pares.
    this.out.width = Math.max(2, src.width & ~1);
    this.out.height = Math.max(2, src.height & ~1);
    this.g = this.out.getContext('2d')!;
    this.ext = mime.startsWith('video/mp4') ? 'mp4' : 'webm';
    this.frame();
    this.rec = new MediaRecorder(this.out.captureStream(30), { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    this.rec.ondataavailable = (e) => {
      if (e.data.size) this.chunks.push(e.data);
    };
    this.ready = new Promise((resolve) => {
      this.rec.onstart = () => resolve();
    });
    this.rec.start(500);
  }

  /** Copia lo que se ve con el rótulo encima (después de dibujar la escena). */
  frame(): void {
    const { g, out } = this;
    g.drawImage(this.src, 0, 0, out.width, out.height);
    const { count, name } = this.caption();
    const k = out.height / 720;
    const s = getComputedStyle(document.documentElement);
    const ink = s.getPropertyValue('--text').trim() || '#1a2129';
    const muted = s.getPropertyValue('--muted').trim() || '#5a6672';
    const bg = s.getPropertyValue('--label-bg').trim() || 'rgba(255,255,255,.88)';
    g.font = `600 ${30 * k}px "Barlow Condensed", sans-serif`;
    g.letterSpacing = `${2 * k}px`;
    const label = name.toUpperCase();
    const nameW = g.measureText(label).width;
    g.font = `500 ${17 * k}px "IBM Plex Mono", monospace`;
    g.letterSpacing = '0px';
    const countW = g.measureText(count).width;
    const pad = 16 * k;
    const w = countW + nameW + pad * 3;
    const h = 52 * k;
    const x = 24 * k;
    const y = out.height - h - 24 * k;
    g.fillStyle = bg;
    g.beginPath();
    g.roundRect(x, y, w, h, 4 * k);
    g.fill();
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = muted;
    g.fillText(count, x + pad, y + h / 2 + 1 * k);
    g.font = `600 ${30 * k}px "Barlow Condensed", sans-serif`;
    g.letterSpacing = `${2 * k}px`;
    g.fillStyle = ink;
    g.fillText(label, x + pad * 2 + countW, y + h / 2 + 1 * k);
    g.letterSpacing = '0px';
  }

  pause(): void {
    if (this.rec.state === 'recording') this.rec.pause();
  }

  resume(): void {
    if (this.rec.state === 'paused') this.rec.resume();
  }

  /**
   * Acaba la grabación y da el vídeo. En MP4 casi todo llega al parar, en varios trozos seguidos; se
   * espera al aviso de parada y un momento más, por si algún trozo llega detrás.
   */
  stop(): Promise<Blob> {
    return new Promise((resolve) => {
      const finish = () => resolve(new Blob(this.chunks, { type: this.mime.split(';')[0] }));
      this.rec.onstop = () => setTimeout(finish, 400);
      if (this.rec.state === 'inactive') finish();
      else this.rec.stop();
    });
  }

  /** Acaba sin guardar nada. */
  cancel(): void {
    this.rec.ondataavailable = null;
    if (this.rec.state !== 'inactive') this.rec.stop();
  }
}
