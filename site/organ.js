'use strict'
// The living map: shared by the site and the app.
const $ = (id) => document.getElementById(id)
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const clamp = (v, a, b) => Math.min(Math.max(v, a), b)

/** Text goes in as text: no page content is ever parsed as HTML. */
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) if (k in e) e[k] = v; else e.setAttribute(k, v)
  e.append(...kids)
  return e
}

/** A row of tabs with the arrow keys working. `show(i)` draws tab `i`. */
function tabs(box, names, show) {
  const pick = (i, focus) => {
    all.forEach((b, k) => { b.setAttribute('aria-selected', k === i); b.tabIndex = k === i ? 0 : -1 })
    if (focus) all[i].focus()
    show(i)
  }
  const all = names.map((name, i) => el('button', { type: 'button', role: 'tab', onclick: () => pick(i) }, name))
  box.append(...all)
  box.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (step) { e.preventDefault(); pick((all.indexOf(document.activeElement) + step + all.length) % all.length, true) }
  })
  pick(0)
}

/** Calls `draw(seconds)` about 30 times a second while `node` is on screen; once if motion is unwanted. */
function animate(node, draw) {
  let seen = false, id = 0, last = 0
  const frame = (now) => {
    id = 0
    if (now - last >= 32) { last = now; draw(now / 1000) }
    if (seen && !calm.matches) id = requestAnimationFrame(frame)
  }
  const wake = () => { if (!id) { last = 0; id = requestAnimationFrame(frame) } }
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake() }).observe(node)
  calm.addEventListener('change', wake)
  return wake
}

// ---------- the organ: a heart, bulbs and the vessels between them, as one skin ----------
const FRAGMENT = (MAX, STEPS) => `#version 300 es
precision highp float;
uniform vec2 size; uniform float dpr, beat;
uniform int bulbs, vessels;
uniform vec4 bulb[${MAX}];              // x, y, radius, heat
uniform float clot[${MAX}];             // how blocked a bulb is, 0..1
uniform vec4 line[${MAX * STEPS}];      // each vessel as short straight pieces
uniform vec4 box[${MAX}];
uniform vec4 look[${MAX}];              // radius at the start, at the end, heat, smoothness
out vec4 color;
// Distance, heat, local radius: joined softly, so branches grow out of each other.
vec3 join(vec3 a, vec3 b, float k) {
  float h = clamp(.5 + .5 * (b.x - a.x) / k, 0., 1.);
  vec3 m = mix(b, a, h); m.x -= k * h * (1. - h); return m;
}
vec3 body(vec2 p) {
  vec3 all = vec3(1e4, 0., 1.);
  for (int v = 0; v < vessels; v++) {
    vec4 b = box[v];
    if (p.x < b.x || p.y < b.y || p.x > b.z || p.y > b.w) continue;
    vec3 near = vec3(1e4, look[v].z, 1.);
    for (int i = 0; i < ${STEPS}; i++) {
      vec4 s = line[v * ${STEPS} + i]; vec2 ab = s.zw - s.xy, ap = p - s.xy;
      float t = clamp(dot(ap, ab) / dot(ab, ab), 0., 1.), u = (float(i) + t) / ${STEPS}.;
      float wave = (u - beat * 1.6 + .3) * 5.;
      float r = mix(look[v].x, look[v].y, smoothstep(0., .8, u)) * (1. + .16 * exp(-wave * wave));
      float d = length(ap - ab * t) - r;
      if (d < near.x) { near.x = d; near.z = r; }
    }
    all = join(all, near, look[v].w);
  }
  for (int i = 0; i < bulbs; i++) all = join(all, vec3(distance(p, bulb[i].xy) - bulb[i].z, bulb[i].w, bulb[i].z), min(bulb[i].z * .8, 34.));
  return all;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * dpr - gl_FragCoord.y) / dpr;
  vec3 f = body(p);
  float heat = f.y, r = max(f.z, 1.), deep = max(-f.x, 0.);
  if (f.x > 30.) { color = vec4(0.); return; }
  vec2 n = normalize(vec2(body(p + vec2(.7, 0.)).x, body(p + vec2(0., .7)).x) - f.x + 1e-5);
  float rim = exp(-deep / (2.2 + r * .07)), q = clamp(deep / r, 0., 1.);
  vec3 core = mix(vec3(.085, .014, .026), mix(vec3(.80, .075, .13), vec3(.36, .02, .05), smoothstep(12., 60., r)), heat);
  vec3 edge = mix(vec3(.33, .055, .09), vec3(1., .16, .24), heat);
  vec3 c = mix(core, edge, rim * .85 + .15 * (1. - q));
  // Light from the top left, sliding along the wet skin just inside the edge.
  float lit = max(dot(n, normalize(vec2(-.55, -.8))), 0.);
  float band = exp(-pow((deep - (2. + r * .16)) / (1. + r * .045), 2.));
  c += vec3(1., .74, .74) * band * pow(lit, 5.) * mix(.30, .62, heat);
  for (int i = 0; i < bulbs; i++) if (clot[i] > .01) {
    // A clot: dark, uneven, and in the way.
    vec2 o = p - bulb[i].xy; float a = atan(o.y, o.x), R = bulb[i].z * (.60 + .07 * sin(a * 3. + .6) + .05 * sin(a * 7.)) * clot[i], e = length(o) - R;
    c = mix(c, vec3(.05, .004, .012) + vec3(.5, .05, .08) * exp(-max(-e, 0.) / 2.) , smoothstep(1.2, -1.2, e));
  }
  float skin = smoothstep(.7, -.7, f.x), glow = exp(-max(f.x, 0.) / 8.) * heat * .34;
  color = vec4(mix(vec3(.86, .10, .18) * glow, c, skin), mix(glow, 1., skin));
}`

/**
 * Draws bulbs and vessels in `box`, with cells moving on top.
 * At most MAX of each are drawn as one skin, with vessels of STEPS pieces.
 * bulbs: [x, y, radius, heat, clot]; vessels: { from, to, bend, r: [start, end], heat, soft }.
 */
function organ(box, MAX = 8, STEPS = 14) {
  const skin = el('canvas', { 'aria-hidden': 'true' }), over = el('canvas', { 'aria-hidden': 'true' })
  box.prepend(skin, over)
  const g = over.getContext('2d'), gl = skin.getContext('webgl2', { premultipliedAlpha: true, antialias: false })
  let at = null
  if (gl) {
    const prog = gl.createProgram()
    for (const [type, text] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}'], [gl.FRAGMENT_SHADER, FRAGMENT(MAX, STEPS)]]) {
      const sh = gl.createShader(type); gl.shaderSource(sh, text); gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh))
      gl.attachShader(prog, sh)
    }
    gl.linkProgram(prog)
    if (gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl.useProgram(prog); at = (n) => gl.getUniformLocation(prog, n) }
  }
  const o = { w: 0, h: 0, g }
  o.fit = () => {
    const w = box.clientWidth, h = box.clientHeight, d = Math.min(devicePixelRatio || 1, 2)
    if (w === o.w && h === o.h && d === o.d) return
    o.w = w; o.h = h; o.d = d
    for (const c of [skin, over]) { c.width = Math.round(w * d); c.height = Math.round(h * d) }
    gl?.viewport(0, 0, skin.width, skin.height)
  }
  /** Points along a vessel: leaves and arrives level, like something grown. */
  o.path = (a, b, bend) => Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS, k = 1 - t, c1 = [a[0] + (b[0] - a[0]) * bend[0], a[1] + bend[1]], c2 = [b[0] - (b[0] - a[0]) * bend[0], b[1] + bend[2]]
    return [0, 1].map((x) => k * k * k * a[x] + 3 * k * k * t * c1[x] + 3 * k * t * t * c2[x] + t * t * t * b[x])
  })
  o.along = (pts, u) => {
    const x = clamp(u, 0, .9999) * STEPS, i = Math.floor(x), f = x - i, a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1
    return [a[0] + dx * f, a[1] + dy * f, dx / m, dy / m]
  }
  o.draw = (bulbs, vessels, beat) => {
    g.setTransform(o.d, 0, 0, o.d, 0, 0); g.clearRect(0, 0, o.w, o.h)
    if (gl && at) gl.clear(gl.COLOR_BUFFER_BIT)
    if (!at || bulbs.length > MAX || vessels.length > MAX) { // No WebGL, or too much for it: the same shape, flat.
      g.lineCap = 'round'
      const ink = (h) => h > .5 ? '#dc1f3a' : '#4a1220'
      for (const v of vessels) { g.strokeStyle = ink(v.heat); g.lineWidth = v.r[0] + v.r[1]; g.beginPath(); v.pts.forEach((p) => g.lineTo(...p)); g.stroke() }
      for (const b of bulbs) { g.fillStyle = b[4] > .5 ? '#2a060d' : ink(b[3]); g.beginPath(); g.arc(b[0], b[1], b[2], 0, 7); g.fill() }
      return
    }
    const line = new Float32Array(MAX * STEPS * 4), bb = new Float32Array(MAX * 4), look = new Float32Array(MAX * 4), bu = new Float32Array(MAX * 4), cl = new Float32Array(MAX)
    vessels.forEach((v, k) => {
      const pad = Math.max(...v.r) * 1.3 + 46, xs = v.pts.map((p) => p[0]), ys = v.pts.map((p) => p[1])
      for (let i = 0; i < STEPS; i++) line.set([...v.pts[i], ...v.pts[i + 1]], (k * STEPS + i) * 4)
      bb.set([Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad], k * 4); look.set([...v.r, v.heat, v.soft ?? 12], k * 4)
    })
    bulbs.forEach((b, k) => { bu.set(b.slice(0, 4), k * 4); cl[k] = b[4] ?? 0 })
    gl.uniform2f(at('size'), o.w, o.h); gl.uniform1f(at('dpr'), o.d); gl.uniform1f(at('beat'), beat)
    gl.uniform1i(at('bulbs'), bulbs.length); gl.uniform1i(at('vessels'), vessels.length)
    gl.uniform4fv(at('bulb'), bu); gl.uniform1fv(at('clot'), cl); gl.uniform4fv(at('line'), line); gl.uniform4fv(at('box'), bb); gl.uniform4fv(at('look'), look)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  /** One blood cell, tumbling: a ring seen at an angle. */
  o.cell = (x, y, r, spin, bright, alpha) => {
    g.save(); g.translate(x, y); g.rotate(spin); g.scale(1, .45 + .5 * Math.abs(Math.sin(spin * 1.7))); g.globalAlpha = alpha
    g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = bright ? '#ff7a74' : '#8d3b46'; g.fill()
    g.beginPath(); g.arc(0, 0, r * .45, 0, 7); g.fillStyle = bright ? '#c92336' : '#4a1520'; g.fill()
    g.restore()
  }
  return o
}
const chance = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }
/** Two thumps and a rest. */
const thump = (u) => Math.exp(-Math.pow((u - .08) * 18, 2)) + .55 * Math.exp(-Math.pow((u - .27) * 18, 2))

