// gpumem.js: how much video memory the game has asked WebGL for, counted as it is asked.
//
// three.js only counts textures and geometries (renderer.info.memory), not their size. Here the
// WebGL2 calls that allocate memory are watched (texture storage and uploads, render buffers,
// vertex and index buffers) and their sizes added up; deleted ones are taken off again. Textures
// that a framebuffer draws into are counted as render targets. Only switched on in test mode
// (tools/shots.js prints it for every bookmark); a normal game does not pay for the bookkeeping.
//
// It is the memory the game asks for. What a driver really uses is more (alignment, copies; a
// software renderer such as SwiftShader also keeps compiled shaders), but this is the part the
// game controls.

const GL = globalThis.WebGL2RenderingContext || {};   // (Node: no WebGL, nothing is watched)
// bytes per pixel of the sized formats (and the unsized ones, by their type below)
const SIZED = {
  [GL.RGBA8]: 4, [GL.SRGB8_ALPHA8]: 4, [GL.RGB8]: 4, [GL.SRGB8]: 4, [GL.RGBA16F]: 8, [GL.RGBA32F]: 16, [GL.RGB16F]: 8,
  [GL.RGB32F]: 16, [GL.R8]: 1, [GL.RG8]: 2, [GL.R16F]: 2, [GL.RG16F]: 4, [GL.R32F]: 4, [GL.RG32F]: 8,
  [GL.R11F_G11F_B10F]: 4, [GL.RGB9_E5]: 4, [GL.RGB10_A2]: 4, [GL.RGB565]: 2, [GL.RGBA4]: 2, [GL.RGB5_A1]: 2,
  [GL.DEPTH_COMPONENT16]: 2, [GL.DEPTH_COMPONENT24]: 4, [GL.DEPTH_COMPONENT32F]: 4, [GL.DEPTH24_STENCIL8]: 4,
  [GL.DEPTH32F_STENCIL8]: 8, [GL.STENCIL_INDEX8]: 1, [GL.R8UI]: 1, [GL.RGBA8UI]: 4, [GL.R32UI]: 4, [GL.RGBA32UI]: 16,
};
const CHANNELS = { [GL.RGBA]: 4, [GL.RGB]: 4, [GL.RG]: 2, [GL.RED]: 1, [GL.LUMINANCE]: 1, [GL.LUMINANCE_ALPHA]: 2, [GL.ALPHA]: 1, [GL.DEPTH_COMPONENT]: 1, [GL.DEPTH_STENCIL]: 1 };
const TYPE = { [GL.UNSIGNED_BYTE]: 1, [GL.HALF_FLOAT]: 2, [GL.FLOAT]: 4, [GL.UNSIGNED_SHORT]: 2, [GL.UNSIGNED_INT]: 4, [GL.UNSIGNED_INT_24_8]: 4, [GL.UNSIGNED_SHORT_5_6_5]: 2 / 3, [GL.UNSIGNED_SHORT_4_4_4_4]: 0.5, [GL.UNSIGNED_SHORT_5_5_5_1]: 0.5 };
const bpp = (fmt, format, type) => SIZED[fmt] || (CHANNELS[format || fmt] || 4) * (TYPE[type] || 1);
const BINDING = {
  [GL.TEXTURE_2D]: GL.TEXTURE_BINDING_2D, [GL.TEXTURE_CUBE_MAP]: GL.TEXTURE_BINDING_CUBE_MAP, [GL.TEXTURE_3D]: GL.TEXTURE_BINDING_3D,
  [GL.TEXTURE_2D_ARRAY]: GL.TEXTURE_BINDING_2D_ARRAY,
  [GL.ARRAY_BUFFER]: GL.ARRAY_BUFFER_BINDING, [GL.ELEMENT_ARRAY_BUFFER]: GL.ELEMENT_ARRAY_BUFFER_BINDING, [GL.UNIFORM_BUFFER]: GL.UNIFORM_BUFFER_BINDING,
  [GL.PIXEL_UNPACK_BUFFER]: GL.PIXEL_UNPACK_BUFFER_BINDING, [GL.COPY_READ_BUFFER]: GL.COPY_READ_BUFFER_BINDING, [GL.COPY_WRITE_BUFFER]: GL.COPY_WRITE_BUFFER_BINDING,
};
const CUBE_FACES = new Set([0, 1, 2, 3, 4, 5].map((i) => GL.TEXTURE_CUBE_MAP_POSITIVE_X + i));
const texTarget = (t) => (CUBE_FACES.has(t) ? GL.TEXTURE_CUBE_MAP : t);

const textures = new Map();   // WebGLTexture -> { parts: Map(face/level -> bytes), storage, w, h, fmt, rt }
const buffers = new Map();    // WebGLBuffer -> bytes
const renderbuffers = new Map();
let on = false;

function texOf(gl, target) { return gl.getParameter(BINDING[texTarget(target)]); }
function entry(tex) { let e = textures.get(tex); if (!e) textures.set(tex, (e = { parts: new Map(), storage: 0, w: 0, h: 0, fmt: 0, rt: false, mips: false })); return e; }

// Starts watching every WebGL2 context made from now on (call before the renderer is made).
export function watchGpuMemory() {
  if (on || !globalThis.WebGL2RenderingContext) return;
  on = true;
  const P = WebGL2RenderingContext.prototype, wrap = (name, after) => {
    const f = P[name];
    P[name] = function (...a) { const r = f.apply(this, a); try { after.call(this, a, r); } catch (e) { /* bookkeeping only */ } return r; };
  };
  wrap('texStorage2D', function ([target, levels, fmt, w, h]) {
    const e = entry(texOf(this, target)), faces = target === GL.TEXTURE_CUBE_MAP ? 6 : 1;
    let n = 0; for (let l = 0; l < levels; l++) n += Math.max(1, w >> l) * Math.max(1, h >> l);
    Object.assign(e, { storage: n * faces * bpp(fmt), w, h, fmt, mips: levels > 1 });
  });
  wrap('texStorage3D', function ([target, levels, fmt, w, h, d]) {
    const e = entry(texOf(this, target));
    let n = 0; for (let l = 0; l < levels; l++) n += Math.max(1, w >> l) * Math.max(1, h >> l) * (target === GL.TEXTURE_3D ? Math.max(1, d >> l) : d);
    Object.assign(e, { storage: n * bpp(fmt), w, h: h * d, fmt, mips: levels > 1 });
  });
  wrap('texImage2D', function (a) {
    const [target, level, fmt] = a;
    let w, h, format, type;
    if (a.length >= 8) [, , , w, h, , format, type] = a;
    else { [, , , format, type] = a; const s = a[5]; w = s.videoWidth || s.naturalWidth || s.width; h = s.videoHeight || s.naturalHeight || s.height; }
    const e = entry(texOf(this, target));
    e.parts.set(target + ':' + level, w * h * bpp(fmt, format, type));
    if (level === 0) Object.assign(e, { w, h, fmt });
  });
  wrap('texImage3D', function ([target, level, fmt, w, h, d, , format, type]) {
    const e = entry(texOf(this, target));
    e.parts.set(target + ':' + level, w * h * d * bpp(fmt, format, type));
    if (level === 0) Object.assign(e, { w, h: h * d, fmt });
  });
  wrap('compressedTexImage2D', function ([target, level, fmt, w, h, , data]) {
    const e = entry(texOf(this, target));
    e.parts.set(target + ':' + level, data ? data.byteLength : 0);
    if (level === 0) Object.assign(e, { w, h, fmt });
  });
  wrap('generateMipmap', function ([target]) { const e = textures.get(texOf(this, target)); if (e) e.mips = true; });
  wrap('deleteTexture', function ([tex]) { textures.delete(tex); });
  wrap('framebufferTexture2D', function ([, , , tex]) { if (tex) entry(tex).rt = true; });
  wrap('framebufferTextureLayer', function ([, , tex]) { if (tex) entry(tex).rt = true; });
  wrap('bufferData', function ([target, data]) {
    const buf = this.getParameter(BINDING[target]);
    if (buf) buffers.set(buf, typeof data === 'number' ? data : data ? data.byteLength : 0);
  });
  wrap('deleteBuffer', function ([buf]) { buffers.delete(buf); });
  const rbStore = function (fmt, w, h, samples = 1) { const rb = this.getParameter(GL.RENDERBUFFER_BINDING); if (rb) renderbuffers.set(rb, w * h * bpp(fmt) * Math.max(1, samples)); };
  wrap('renderbufferStorage', function ([, fmt, w, h]) { rbStore.call(this, fmt, w, h); });
  wrap('renderbufferStorageMultisample', function ([, samples, fmt, w, h]) { rbStore.call(this, fmt, w, h, samples); });
  wrap('deleteRenderbuffer', function ([rb]) { renderbuffers.delete(rb); });
}

const MB = (n) => Math.round(n / 1048576 * 10) / 10;

// What is held now, in MB: textures (pictures), render targets (with render buffers), vertex and
// index buffers, and the largest single items. names: WebGLTexture -> a readable name.
export function gpuMemory(names = new Map()) {
  if (!on) return null;
  let tex = 0, rt = 0, nt = 0, nr = 0;
  const items = [];
  for (const [t, e] of textures) {
    let b = e.storage; for (const v of e.parts.values()) b += v;
    if (!e.storage && e.mips && e.parts.size <= 6) b *= 4 / 3;     // mipmaps made by generateMipmap
    if (e.rt) { rt += b; nr++; } else { tex += b; nt++; }
    items.push([b, `${names.get(t) || '?'} ${e.w}x${e.h}${e.rt ? ' (target)' : ''}`]);
  }
  let rbs = 0; for (const b of renderbuffers.values()) rbs += b;
  let buf = 0; for (const b of buffers.values()) buf += b;
  items.sort((a, b) => b[0] - a[0]);
  return {
    total: MB(tex + rt + rbs + buf), textures: MB(tex), textureCount: nt, targets: MB(rt + rbs), targetCount: nr + renderbuffers.size,
    buffers: MB(buf), bufferCount: buffers.size, top: items.slice(0, 12).map(([b, s]) => `${MB(b)} MB ${s}`),
  };
}
