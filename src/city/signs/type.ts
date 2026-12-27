import * as THREE from 'three/webgpu';

/** Lettering comes from the fonts of the machine; every list ends in something that is always there, and lines are fitted by width, so a missing font never breaks a layout. */
export const FONT = {
  didone: '"Didot","Bodoni 72","Bodoni MT","Playfair Display",Georgia,serif', roman: '"Baskerville","Iowan Old Style","Palatino Linotype",Georgia,serif', slab: '"SuperClarendon","Rockwell","Clarendon","Courier New",serif',
  geo: '"Futura","Avenir Next","Century Gothic","Trebuchet MS",sans-serif', soft: '"Avenir Next","Avenir","Segoe UI","Helvetica Neue",sans-serif', grot: '"Helvetica Neue","Arial",sans-serif', cond: '"DIN Condensed","Avenir Next Condensed","Arial Narrow","Impact",sans-serif',
  heavy: '"Arial Black","Helvetica Neue","Arial",sans-serif', copper: '"Copperplate","Baskerville",Georgia,serif', script: '"Snell Roundhand","Savoye LET","Brush Script MT","Segoe Script",cursive', brush: '"SignPainter","Brush Script MT","Snell Roundhand","Segoe Script",cursive',
} as const;
export interface Face { family: string; weight?: number | string; italic?: boolean; /** Space between letters, in parts of the size. */ track?: number }
/** A piece of a sheet: texture coordinates (v is up) and its shape. */
export interface Cut { u0: number; v0: number; u1: number; v1: number; /** Width by height. */ aspect: number }

export const css = (f: Face, px: number) => `${f.italic ? 'italic ' : ''}${f.weight ?? 400} ${px}px ${f.family}`;
export function setFace(g: CanvasRenderingContext2D, f: Face, px: number) { g.font = css(f, px); g.letterSpacing = `${((f.track ?? 0) * px).toFixed(2)}px`; }
/** The box of the ink itself, for a baseline at 0,0. */
export function ink(g: CanvasRenderingContext2D, text: string, f: Face, px: number) { setFace(g, f, px); const m = g.measureText(text), x0 = -m.actualBoundingBoxLeft, x1 = m.actualBoundingBoxRight; return { x0, x1, up: m.actualBoundingBoxAscent, down: m.actualBoundingBoxDescent, w: Math.max(1, x1 - x0), h: Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) }; }
/** Writes a line so that its ink fills this box exactly in the asked direction and is centred in the other. */
export function fit(g: CanvasRenderingContext2D, text: string, f: Face, x: number, y: number, w: number, h: number, o: { align?: 'l' | 'c' | 'r'; stretch?: boolean } = {}) {
  const b = ink(g, text, f, 100), s = Math.min(w / b.w, h / b.h), px = 100 * s, c = ink(g, text, f, px), sx = o.stretch ? Math.min(1.25, w / c.w) : 1;
  const left = o.align === 'l' ? x : o.align === 'r' ? x + w - c.w * sx : x + (w - c.w * sx) / 2;
  g.save(); g.translate(left - c.x0 * sx, y + (h - c.h) / 2 + c.up); g.scale(sx, 1); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(text, 0, 0); g.restore();
  return { x: left, w: c.w * sx, h: c.h, px };
}

/** One canvas for many small drawings, drawn once. Pieces are put on shelves. */
export class Sheet {
  readonly canvas = document.createElement('canvas'); readonly g: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;
  private shelves: { y: number; h: number; x: number; cols: { x: number; w: number; used: number }[] }[] = []; private end = 0;
  constructor(readonly w: number, readonly h: number, srgb: boolean) {
    this.canvas.width = w; this.canvas.height = h; this.g = this.canvas.getContext('2d')!;
    const t = (this.texture = new THREE.CanvasTexture(this.canvas)); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.premultiplyAlpha = false;
  }
  /** Room for a drawing, with `gap` empty pixels around it so that neighbours never leak in. */
  room(w: number, h: number, gap = 4) {
    w = Math.ceil(w); h = Math.ceil(h); const W = w + gap * 2, H = h + gap * 2;
    // First on top of a neighbour of about this width, then at the end of a shelf, then on a new shelf.
    let col = this.shelves.flatMap((q) => q.cols.map((k) => ({ q, k }))).filter(({ q, k }) => k.w >= W && k.w <= W * 1.5 && k.used + H <= q.h).sort((m, n) => m.k.w - n.k.w)[0];
    if (!col) {
      const fits = this.shelves.filter((m) => m.h >= H && m.x + W <= this.w).sort((m, n) => m.h - n.h); let q = fits[0]; if (!q || (q.h > H * 1.4 && this.end + H <= this.h)) { q = { y: this.end, h: H, x: 0, cols: [] }; if (q.y + H > this.h) throw new Error(`sheet is full at ${w}x${h}`); this.shelves.push(q); this.end += H; }
      col = { q, k: { x: q.x, w: W, used: 0 } }; q.cols.push(col.k); q.x += W;
    }
    const x = col.k.x + gap, y = col.q.y + col.k.used + gap; col.k.used += H; return { x, y, w, h, cut: this.cut(x, y, w, h) };
  }
  cut(x: number, y: number, w: number, h: number): Cut { return { u0: x / this.w, u1: (x + w) / this.w, v0: 1 - (y + h) / this.h, v1: 1 - y / this.h, aspect: w / h }; }
  /** Width by height of the ink of a line. */
  shape(text: string, f: Face) { const b = ink(this.g, text, f, 100); return b.w / b.h; }
  /** White lettering, `px` high from the lowest to the highest ink. */
  line(text: string, f: Face, px: number): Cut {
    const b = ink(this.g, text, f, 100), s = px / b.h, r = this.room(b.w * s + 4, px + 4, 3); this.g.fillStyle = '#fff'; fit(this.g, text, f, r.x + 2, r.y + 2, r.w - 4, r.h - 4); return r.cut;
  }
  get used() { return this.end / this.h; }
  done() { this.texture.needsUpdate = true; return this.texture; }
}
