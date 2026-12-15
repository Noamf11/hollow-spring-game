// hdr.js: brighter than white, on screens that can show it (an HDR screen such as a MacBook Pro's).
//
// An ordinary picture stops at "white": the brightest the screen shows for a web page. An HDR
// screen can go several times brighter than that for small bright things: the sun, a lamp's bulb,
// sunlight glinting on water. Our renderer already computes those real brightnesses (in half-float
// pictures) and then squeezes them under white at the end (tone mapping). In HDR mode the last step
// leaves room above white instead.
//
// Browsers show brighter-than-white only from a WebGPU canvas set to `toneMapping: extended`, and
// our renderer is WebGL. So the hand-over is:
//   1. post.js's final pass writes the picture divided by `peak` (how many times brighter than
//      white the brightest pixel may be), sRGB-encoded, into the ordinary 8-bit WebGL canvas;
//   2. here, every frame, that canvas is copied into a WebGPU texture, multiplied back up by
//      `peak` and drawn on a WebGPU canvas laid exactly over it, as extended sRGB: values above
//      1.0 are brighter than white.
// The film grain the final pass adds hides the coarser 8-bit steps this leaves.
//
// If anything here is missing or fails, the game simply stays in the ordinary picture.

const WGSL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> u: vec4f;   // x = peak
struct V { @builtin(position) p: vec4f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;   // one triangle covering the screen
  return V(vec4f(xy, 0.0, 1.0));
}
fn toLinear(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn toSrgb(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
@fragment fn fs(v: V) -> @location(0) vec4f {
  let e = textureLoad(src, vec2i(v.p.xy), 0).rgb;
  return vec4f(toSrgb(toLinear(e) * u.x), 1.0);
}`;

export class HDRPresenter {
  // Whether this browser and screen can show HDR at all. `force` skips the screen check (tests).
  static possible(force = false) {
    return typeof navigator !== 'undefined' && !!navigator.gpu &&
      (force || (typeof matchMedia === 'function' && matchMedia('(dynamic-range: high)').matches));
  }

  constructor(glCanvas, { peak = 4 } = {}) {
    this.gl = glCanvas; this.peak = peak; this.active = false; this._u = new Float32Array(4);
  }

  async init() {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('no WebGPU adapter');
    this.device = await adapter.requestDevice();
    this.device.lost.then(() => this.stop('the graphics device was lost'));
    const c = (this.canvas = document.createElement('canvas'));
    c.id = 'viewHDR';
    // Laid over the game's canvas; clicks pass through to it (pointer lock and focus live there).
    c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;pointer-events:none;';
    this.gl.after(c);
    this.ctx = c.getContext('webgpu');
    this.ctx.configure({ device: this.device, format: 'rgba16float', toneMapping: { mode: 'extended' }, alphaMode: 'opaque', colorSpace: 'srgb' });
    const cfg = this.ctx.getConfiguration && this.ctx.getConfiguration();
    if (cfg && cfg.toneMapping && cfg.toneMapping.mode !== 'extended') throw new Error('extended tone mapping not supported');
    const mod = this.device.createShaderModule({ code: WGSL });
    this.pipeline = this.device.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'vs' },
      fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] }, primitive: { topology: 'triangle-list' } });
    this.ubo = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.active = true;
    return this;
  }

  _size(w, h) {
    if (this.tex && this.tex.width === w && this.tex.height === h) return;
    if (this.tex) this.tex.destroy();
    this.canvas.width = w; this.canvas.height = h;
    this.tex = this.device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
    this.bind = this.device.createBindGroup({ layout: this.pipeline.getBindGroupLayout(0), entries: [
      { binding: 0, resource: this.tex.createView() }, { binding: 1, resource: { buffer: this.ubo } }] });
  }

  // Called right after the WebGL frame is drawn, in the same task (the WebGL picture is only
  // guaranteed to exist until the browser shows it).
  present() {
    if (!this.active) return;
    try {
      const w = this.gl.width, h = this.gl.height;
      this._size(w, h);
      this.device.queue.copyExternalImageToTexture({ source: this.gl }, { texture: this.tex }, [w, h]);
      this._u[0] = this.peak; this.device.queue.writeBuffer(this.ubo, 0, this._u);
      const enc = this.device.createCommandEncoder();
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: this.ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
      pass.setPipeline(this.pipeline); pass.setBindGroup(0, this.bind); pass.draw(3); pass.end();
      this.device.queue.submit([enc.finish()]);
    } catch (e) {
      this.stop(e.message);
    }
  }

  // Back to the ordinary picture (the WebGL canvas underneath is still there).
  stop(why) {
    if (!this.active) return;
    this.active = false;
    if (this.canvas) this.canvas.remove();
    if (this.onStop) this.onStop(why);
  }
}
