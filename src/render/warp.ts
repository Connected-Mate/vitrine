import { makeCanvas } from './util';

/** A projected point: screen position in pixels plus perspective weight. */
export interface Projected {
  x: number;
  y: number;
  w: number;
}

export interface Tilt {
  rotX: number;
  rotY: number;
  rotZ: number;
}

/**
 * Maps a point of a flat card (u, v in 0..1) to the screen after a 3D rotation
 * around the card centre and a perspective projection.
 */
export function projector(cx: number, cy: number, cw: number, ch: number, tilt: Tilt): (u: number, v: number) => Projected {
  const rad = Math.PI / 180;
  const ax = tilt.rotX * rad;
  const ay = tilt.rotY * rad;
  const az = tilt.rotZ * rad;
  const sx = Math.sin(ax), cxr = Math.cos(ax);
  const sy = Math.sin(ay), cyr = Math.cos(ay);
  const sz = Math.sin(az), czr = Math.cos(az);
  const D = 2.6 * Math.max(cw, ch);
  return (u, v) => {
    const x = (u - 0.5) * cw;
    const y = (v - 0.5) * ch;
    // rotate around X
    const y1 = y * cxr;
    const z1 = y * sx;
    // rotate around Y
    const x2 = x * cyr + z1 * sy;
    const z2 = -x * sy + z1 * cyr;
    // rotate around Z
    const x3 = x2 * czr - y1 * sz;
    const y3 = x2 * sz + y1 * czr;
    const w = Math.max(0.05, (D - z2) / D);
    return { x: cx + x3 / w, y: cy + y3 / w, w };
  };
}

const VERT = `#version 300 es
in vec3 aPos;
in vec2 aUv;
uniform vec2 uSize;
out vec2 vUv;
void main() {
  vec2 ndc = vec2(aPos.x / uSize.x * 2.0 - 1.0, 1.0 - aPos.y / uSize.y * 2.0);
  gl_Position = vec4(ndc * aPos.z, 0.0, aPos.z);
  vUv = aUv;
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
out vec4 outColor;
void main() {
  outColor = texture(uTex, vUv);
}`;

/**
 * Draws a flat card texture as a quad seen in perspective.
 * WebGL does the perspective-correct mapping; when WebGL is not available a
 * triangulated Canvas 2D mapping gives the same geometry.
 */
export class Warp {
  private glCanvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private uSize: WebGLUniformLocation | null = null;
  private buffer: WebGLBuffer | null = null;
  private tex: WebGLTexture | null = null;
  private texSource: HTMLCanvasElement | null = null;
  private uploaded: HTMLCanvasElement | null = null;
  private maxSize = 4096;
  readonly webgl: boolean;

  constructor() {
    this.webgl = this.init();
  }

  private init(): boolean {
    try {
      const canvas = makeCanvas(2, 2);
      const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true, alpha: true });
      if (!gl) return false;
      const compile = (type: number, src: string) => {
        const sh = gl.createShader(type)!;
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
        return sh;
      };
      const prog = gl.createProgram()!;
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.bindAttribLocation(prog, 0, 'aPos');
      gl.bindAttribLocation(prog, 1, 'aUv');
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
      gl.useProgram(prog);
      this.uSize = gl.getUniformLocation(prog, 'uSize');
      this.buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.enableVertexAttribArray(0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
      this.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
      if (aniso) {
        const max = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number;
        gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max));
      }
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      this.maxSize = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 8192);
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.uploaded = null;
      });
      canvas.addEventListener('webglcontextrestored', () => {
        this.gl = null;
        this.init();
      });
      this.glCanvas = canvas;
      this.gl = gl;
      return true;
    } catch {
      this.gl = null;
      return false;
    }
  }

  /** Largest texture side this device accepts. */
  get maxTexture(): number {
    return this.maxSize;
  }

  setTexture(source: HTMLCanvasElement): void {
    this.texSource = source;
  }

  /**
   * Draw the card into `out` (cleared first). `map` gives the screen position
   * of any point of the card.
   */
  draw(out: HTMLCanvasElement, map: (u: number, v: number) => Projected): void {
    const src = this.texSource;
    const ctx = out.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, out.width, out.height);
    if (!src) return;
    const gl = this.gl;
    const glCanvas = this.glCanvas;
    if (gl && glCanvas && !gl.isContextLost() && out.width <= this.maxSize && out.height <= this.maxSize) {
      if (glCanvas.width !== out.width || glCanvas.height !== out.height) {
        glCanvas.width = out.width;
        glCanvas.height = out.height;
      }
      gl.viewport(0, 0, out.width, out.height);
      if (this.uploaded !== src) {
        gl.bindTexture(gl.TEXTURE_2D, this.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
        gl.generateMipmap(gl.TEXTURE_2D);
        this.uploaded = src;
      }
      const p = [map(0, 0), map(1, 0), map(0, 1), map(1, 1)];
      const uv = [0, 0, 1, 0, 0, 1, 1, 1];
      const data = new Float32Array(20);
      p.forEach((pt, i) => data.set([pt.x, pt.y, pt.w, uv[i * 2], uv[i * 2 + 1]], i * 5));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.uniform2f(this.uSize, out.width, out.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      ctx.drawImage(glCanvas, 0, 0);
      return;
    }
    this.draw2d(ctx, src, map);
  }

  /** Canvas 2D fallback: the card is cut into small triangles, each mapped with an affine transform. */
  private draw2d(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, map: (u: number, v: number) => Projected): void {
    const N = 20;
    const sw = src.width;
    const sh = src.height;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const pts: Projected[][] = [];
    for (let j = 0; j <= N; j++) {
      pts.push([]);
      for (let i = 0; i <= N; i++) pts[j].push(map(i / N, j / N));
    }
    const tri = (
      a: Projected, b: Projected, c: Projected,
      ua: number, va: number, ub: number, vb: number, uc: number, vc: number,
    ) => {
      const x0 = ua * sw, y0 = va * sh, x1 = ub * sw, y1 = vb * sh, x2 = uc * sw, y2 = vc * sh;
      const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(det) < 1e-6) return;
      const m11 = ((b.x - a.x) * (y2 - y0) - (c.x - a.x) * (y1 - y0)) / det;
      const m12 = ((b.y - a.y) * (y2 - y0) - (c.y - a.y) * (y1 - y0)) / det;
      const m21 = ((c.x - a.x) * (x1 - x0) - (b.x - a.x) * (x2 - x0)) / det;
      const m22 = ((c.y - a.y) * (x1 - x0) - (b.y - a.y) * (x2 - x0)) / det;
      const dx = a.x - m11 * x0 - m21 * y0;
      const dy = a.y - m12 * x0 - m22 * y0;
      // grow the clip a little so neighbouring triangles overlap and leave no seam
      const gx = (a.x + b.x + c.x) / 3;
      const gy = (a.y + b.y + c.y) / 3;
      const grow = (p: Projected) => {
        const vx = p.x - gx, vy = p.y - gy;
        const len = Math.hypot(vx, vy) || 1;
        return [p.x + (vx / len) * 0.75, p.y + (vy / len) * 0.75];
      };
      const [ax, ay] = grow(a), [bx, by] = grow(b), [cx, cy] = grow(c);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(cx, cy);
      ctx.closePath();
      ctx.clip();
      ctx.setTransform(m11, m12, m21, m22, dx, dy);
      ctx.drawImage(src, 0, 0);
      ctx.restore();
    };
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const u0 = i / N, u1 = (i + 1) / N, v0 = j / N, v1 = (j + 1) / N;
        tri(pts[j][i], pts[j][i + 1], pts[j + 1][i], u0, v0, u1, v0, u0, v1);
        tri(pts[j][i + 1], pts[j + 1][i + 1], pts[j + 1][i], u1, v0, u1, v1, u0, v1);
      }
    }
  }
}
