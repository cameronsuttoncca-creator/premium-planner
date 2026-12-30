// The JARVIS hologram (Step 268): a globe of circuit lines, or a brain-like web, with turning rings around it.
// Drawn from scratch with WebGL: no pictures, no library, and nothing taken from a film.
//
// const sphere = createSphere(canvas, target, { sphere, colour, still })
//   target: the element the sphere is drawn over, so the stylesheet decides where it is and how big
//   still: no movement (the device asks for less motion); it's then only redrawn when something changes
// Returns null when this browser can't draw it.

const TARGETS = {
  ready: { scale: 1, energy: 0.2, spin: 0.7, bars: 0, core: 0.4 },
  listening: { scale: 1, energy: 0.3, spin: 1, bars: 1, core: 0.45 },
  thinking: { scale: 0.82, energy: 0.9, spin: 5, bars: 0, core: 0.95 },
  speaking: { scale: 1.02, energy: 0.5, spin: 1.5, bars: 0.7, core: 0.75 },
}
const COLOURS = { gold: { main: [1, 0.52, 0.1], hot: [1, 0.9, 0.62] }, ice: { main: [0.16, 0.62, 1], hot: [0.82, 0.97, 1] } }
const TURN = Math.PI * 2
const MOST_PIXELS = 2.4e6 // a big screen is drawn a little coarser, to stay smooth

// ---------- The shaders ----------

const COMMON = `#version 300 es
precision highp float;
uniform float uT,uScatter,uScale,uEnergy,uLevel,uAlpha,uPx;uniform vec2 uView,uOff;uniform mat3 uRot;
vec4 proj(vec3 q){float w=3.7-q.z;return vec4(q.xy*uView*3.7/w+uOff,0.,1.);}
vec3 place(vec3 p,float s,out float gone){
  float n=sin(p.x*3.1+uT*1.3+s*2.)*sin(p.y*2.7-uT*1.1)*sin(p.z*3.3+uT*.9)+.5*sin(p.y*7.+uT*2.3)*sin(p.x*6.-uT*1.7);
  p*=1.+n*(.02+.05*uEnergy+.26*uLevel);
  gone=smoothstep(s*.45,s*.45+.55,uScatter);
  float a=gone*2.6;p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz;
  p*=1.+gone*(1.2+s*2.6);
  return uRot*p*uScale;
}
in vec3 a;in vec2 b;out float vI;
`
const FRAG = `#version 300 es
precision highp float;in float vI;out vec4 o;uniform vec3 uCol,uHot;
`
const POINTS = [
  `${COMMON}void main(){float g;vec3 q=place(a,b.x,g);gl_Position=proj(q);float d=smoothstep(-1.2,1.1,q.z/max(uScale,.2));
  gl_PointSize=max(1.,uPx*b.y*(1.+uLevel*.7)*(.7+d*.8));
  vI=(.12+.88*d*d)*(.55+.45*sin(uT*(1.+b.x*3.)+b.x*40.))*uAlpha*(1.-.75*g);}`,
  `${FRAG}void main(){float k=smoothstep(1.,0.,length(gl_PointCoord-.5)*2.);k*=k;o=vec4(mix(uCol,uHot,k*vI*.7)*k*vI*1.7,1.);}`,
]
const LINES = [
  `${COMMON}uniform float uDim;void main(){float g;vec3 q=place(a,b.x,g);gl_Position=proj(q);float d=smoothstep(-1.1,1.1,q.z/max(uScale,.2));
  float pulse=smoothstep(.86,1.,fract(b.y-uT*(.12+.3*uEnergy)-b.x*7.));
  vI=(.06+.6*d*d)*(uDim+pulse*(2.2+2.*uEnergy)+uLevel*.8)*uAlpha*(1.-g);}`,
  `${FRAG}void main(){o=vec4(mix(uCol,uHot,clamp(vI*.3,0.,1.))*vI*.8,1.);}`,
]
const RINGS = [
  `${COMMON}out float vA;uniform mat3 uRing;uniform float uI;void main(){vec3 q=uRing*vec3(a.xy,0.)*uScale*(1.+uScatter*.7+uLevel*.03);
  gl_Position=proj(q);vA=fract(b.x);vI=uI*(.35+.65*smoothstep(-1.4,1.2,q.z))*uAlpha;}`,
  `${FRAG}in float vA;uniform float uScatter,uEnergy;void main(){if(vA>(1.-uScatter)*1.02)discard;
  o=vec4(mix(uCol,uHot,.15+uEnergy*.25)*vI*(1.1+uEnergy*.5),1.);}`,
]
const BARS = [
  `${COMMON}uniform float uBars;void main(){float i=b.x;float h=abs(sin(i*50.27+uT*6.))*.5+abs(sin(i*94.2-uT*9.))*.5;
  h=.012+h*(.6+.4*sin(i*12.566+uT*2.))*uLevel*.34*uBars;float r=1.66+a.z*h;float t=i*6.28318+a.x*.012;
  gl_Position=proj(vec3(sin(t)*r,cos(t)*r,0.)*uScale);vI=uBars*uAlpha*(1.-uScatter)*(.35+uLevel);}`,
  `${FRAG}void main(){o=vec4(mix(uCol,uHot,.2)*vI,1.);}`,
]
const FULL = `#version 300 es
in vec3 a;out vec2 v;void main(){v=a.xy*.5+.5;gl_Position=vec4(a.xy,0.,1.);}`
const BLUR = [
  FULL,
  `#version 300 es
  precision highp float;in vec2 v;out vec4 o;uniform sampler2D t;uniform vec2 d;
  void main(){vec3 c=texture(t,v).rgb*.227;c+=(texture(t,v+d*1.385).rgb+texture(t,v-d*1.385).rgb)*.316;
  c+=(texture(t,v+d*3.23).rgb+texture(t,v-d*3.23).rgb)*.07;o=vec4(c,1.);}`,
]
const FINISH = [
  FULL,
  `#version 300 es
  precision highp float;in vec2 v;out vec4 o;uniform sampler2D t,b1,b2;uniform vec2 uC,uS;uniform vec3 uCol,uHot;uniform float uCore,uFlash;
  void main(){float d=length((v-uC)*uS);vec3 c=texture(t,v).rgb+texture(b1,v).rgb*.75+texture(b2,v).rgb*.95;
  c+=uHot*uCore*.5*exp(-d*d*26.)+uCol*uCore*.42*exp(-d*3.4)+mix(uCol,uHot,.7)*uFlash*exp(-d*9.);
  c=1.-exp(-c*1.25);o=vec4(c,max(c.r,max(c.g,c.b)));}`,
]

// ---------- The shapes ----------

/** The same "random" numbers every time, so the sphere always looks the same. */
function dice(seed) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

/** A flat ring of dashes. `fill` is how much of its place a dash takes, or a function saying so for each. */
function ringShape(r, width, dashes, fill) {
  const a = []
  const b = []
  for (let i = 0; i < dashes; i++) {
    const f = typeof fill === 'function' ? fill() : fill
    if (!f) continue
    const from = (i / dashes) * TURN
    const long = (f / dashes) * TURN
    const n = Math.max(1, Math.ceil(long / 0.05))
    const point = (t, side) => {
      a.push(Math.cos(t) * (r + (side * width) / 2), Math.sin(t) * (r + (side * width) / 2), 0)
      b.push(t / TURN, side)
    }
    for (let k = 0; k < n; k++) {
      const p = from + (long * k) / n
      const q = from + (long * (k + 1)) / n
      point(p, -1)
      point(q, -1)
      point(q, 1)
      point(p, -1)
      point(q, 1)
      point(p, 1)
    }
  }
  return { a, b }
}

/** { points, lines, rings, dim }: each { a: [x,y,z…], b: [seed, size or place along the line…] }. */
export function shapeOf(kind) {
  const R = dice(kind === 'mind' ? 23 : 7)
  const points = { a: [], b: [] }
  const lines = { a: [], b: [] }
  const point = (p, size) => {
    points.a.push(...p)
    points.b.push(R(), size)
  }
  const line = (p, q, seed, from, to) => {
    lines.a.push(...p, ...q)
    lines.b.push(seed, from, seed, to)
  }
  const onBall = (r) => {
    const z = R() * 2 - 1
    const t = R() * TURN
    const q = Math.sqrt(1 - z * z)
    return [q * Math.cos(t) * r, z * r, q * Math.sin(t) * r]
  }
  const some = (p) => () => (R() < p ? 0.5 + R() * 0.5 : 0)
  // tilt x, tilt y, how fast it turns, how bright
  const ring = (r, width, dashes, fill, tx, ty, speed, bright = 0.8) => ({ ...ringShape(r, width, dashes, fill), tx, ty, speed, bright, angle: R() * TURN })

  if (kind === 'mind') {
    const nodes = []
    while (nodes.length < 760) {
      const d = onBall(1)
      const lump = 0.78 + 0.22 * Math.sin(d[0] * 4.2 + 1) * Math.sin(d[1] * 3.7) * Math.sin(d[2] * 4.6 + 2) + 0.12 * R()
      const r = lump * (R() < 0.68 ? 0.9 + R() * 0.18 : 0.25 + R() * 0.65) * 1.12
      nodes.push(d.map((x) => x * r))
    }
    nodes.forEach((p, i) => {
      point(p, 1.4 + R() * R() * 4.5)
      const seed = R()
      nodes
        .map((q, j) => [(p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2, j])
        .filter(([, j]) => j !== i)
        .sort((x, y) => x[0] - y[0])
        .slice(0, 4)
        .forEach(([far, j]) => {
          if (far >= 0.12 || (j < i && R() >= 0.35)) return
          const middle = p.map((x, k) => ((x + nodes[j][k]) / 2) * 1.02)
          line(p, middle, seed, 0, 0.1)
          line(middle, nodes[j], seed, 0.1, 0.2)
        })
    })
    for (let i = 0; i < 1700; i++) point(onBall(0.3 + Math.sqrt(R()) * 0.95), 0.5 + R() * 0.8)
    return { points, lines, dim: 0.5, rings: [ring(1.36, 0.008, 2, 0.7, 1.1, -0.45, 0.2, 0.6), ring(1.5, 0.022, 90, some(0.3), 0.15, 0.1, -0.1, 0.55)] }
  }

  const at = (lat, lon, r) => [Math.cos(lat) * Math.cos(lon) * r, Math.sin(lat) * r, Math.cos(lat) * Math.sin(lon) * r]
  // Circuits: lines that run along the globe and turn at right angles, with a dot at each end.
  const circuits = (count, r, size, cells) => {
    for (let i = 0; i < count; i++) {
      let lat = (R() - 0.5) * 2.6
      let lon = (Math.floor(R() * cells) / cells) * TURN
      let up = R() < 0.5
      let along = 0
      const seed = R()
      point(at(lat, lon, r), 2.6)
      const turns = 3 + R() * 5
      for (let k = 0; k < turns; k++) {
        const part = ((1 + Math.floor(R() * 4)) * size * (R() < 0.5 ? -1 : 1)) / 4
        const slant = R() < 0.3
        for (let j = 0; j < 4; j++) {
          const lat2 = lat + (up || slant ? part : 0)
          const lon2 = lon + (!up || slant ? part : 0)
          if (Math.abs(lat2) > 1.42) break
          line(at(lat, lon, r), at(lat2, lon2, r), seed, along, along + 0.04)
          lat = lat2
          lon = lon2
          along += 0.04
        }
        up = !up
      }
      point(at(lat, lon, r), 3.4)
    }
  }
  for (let i = 0; i < 2600; i++) point(onBall(0.985 + R() * 0.03), 0.7 + R() * 1.1)
  for (let i = 0; i < 700; i++) point(onBall(0.35 + R() * 0.5), 0.6 + R())
  circuits(150, 1, 0.085, 72)
  circuits(50, 0.66, 0.12, 48)
  const rings = [
    ring(1.16, 0.012, 3, 0.9, 1.25, 0.3, 0.35, 0.9),
    ring(1.22, 0.035, 60, some(0.5), 1.25, 0.3, -0.22, 0.55),
    ring(1.34, 0.01, 2, 0.82, -0.5, 0.95, 0.28),
    ring(1.4, 0.05, 120, 0.18, -0.5, 0.95, -0.12, 0.5),
    ring(1.52, 0.012, 5, 0.62, 0.12, -0.2, 0.16),
    ring(1.58, 0.03, 24, some(0.35), 0.12, -0.2, -0.3, 0.7),
  ]
  return { points, lines, rings, dim: 0.62 }
}

/** The bars that jump with a voice, in a circle around the sphere. */
function barShape() {
  const a = []
  const b = []
  for (let i = 0; i < 150; i++)
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      a.push(x, 0, y)
      b.push(i / 150, 0)
    }
  return { a, b }
}

// ---------- Turning things (3 × 3, column by column) ----------

const times = (a, b) => {
  const out = []
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) out.push(a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2])
  return out
}
const aboutX = (t) => [1, 0, 0, 0, Math.cos(t), Math.sin(t), 0, -Math.sin(t), Math.cos(t)]
const aboutY = (t) => [Math.cos(t), 0, -Math.sin(t), 0, 1, 0, Math.sin(t), 0, Math.cos(t)]
const aboutZ = (t) => [Math.cos(t), Math.sin(t), 0, -Math.sin(t), Math.cos(t), 0, 0, 0, 1]

// ---------- Drawing ----------

function makePainter(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true })
  if (!gl) return null
  gl.getExtension('EXT_color_buffer_float')
  gl.getExtension('EXT_color_buffer_half_float')

  const program = ([vertex, fragment]) => {
    const p = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(type)
      gl.shaderSource(s, source)
      gl.compileShader(s)
      gl.attachShader(p, s)
    }
    gl.bindAttribLocation(p, 0, 'a')
    gl.bindAttribLocation(p, 1, 'b')
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('The hologram could not be drawn')
    const u = {}
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(p, i)
      u[name] = gl.getUniformLocation(p, name)
    }
    return { p, u }
  }
  const mesh = ({ a, b, ...rest }) => {
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    const buffers = [[a, 3], [b, 2]].map(([list, size], i) => {
      const buffer = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.STATIC_DRAW)
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0)
      return buffer
    })
    gl.bindVertexArray(null)
    return { ...rest, vao, buffers, n: a.length / 3 }
  }
  const drop = (m) => {
    gl.deleteVertexArray(m.vao)
    m.buffers.forEach((x) => gl.deleteBuffer(x))
  }

  /** A picture to draw on out of sight. `smooth`: with several samples a pixel, for fine lines. */
  const sheet = (w, h, smooth) => {
    const out = { w, h, texture: gl.createTexture(), frame: gl.createFramebuffer() }
    let fine = true // more than 256 steps of brightness, where the device can
    gl.bindTexture(gl.TEXTURE_2D, out.texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out.texture, 0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      fine = false
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    }
    if (smooth) {
      const format = fine ? gl.RGBA16F : gl.RGBA8
      const samples = Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES)?.[0] ?? 0)
      out.store = gl.createRenderbuffer()
      gl.bindRenderbuffer(gl.RENDERBUFFER, out.store)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h)
      out.drawn = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, out.drawn)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, out.store)
    }
    return out
  }

  const programs = { points: program(POINTS), lines: program(LINES), rings: program(RINGS), bars: program(BARS), blur: program(BLUR), finish: program(FINISH) }
  const bars = mesh(barShape())
  const whole = mesh({ a: [-1, -1, 0, 3, -1, 0, -1, 3, 0], b: [0, 0, 0, 0, 0, 0] })
  let shape = null
  let sheets = null
  let W = 0
  let H = 0

  const fit = () => {
    const { width, height } = canvas.getBoundingClientRect()
    const sharp = Math.min(globalThis.devicePixelRatio || 1, 2, Math.sqrt(MOST_PIXELS / Math.max(1, width * height)))
    const w = Math.round(width * sharp)
    const h = Math.round(height * sharp)
    if (!w || !h) return 0
    if (w !== W || h !== H) {
      W = canvas.width = w
      H = canvas.height = h
      for (const s of Object.values(sheets ?? {})) {
        gl.deleteTexture(s.texture)
        gl.deleteFramebuffer(s.frame)
        if (s.drawn) {
          gl.deleteFramebuffer(s.drawn)
          gl.deleteRenderbuffer(s.store)
        }
      }
      const small = (n) => [Math.max(1, W >> n), Math.max(1, H >> n)]
      sheets = { scene: sheet(W, H, true), half1: sheet(...small(1)), half2: sheet(...small(1)), glow1: sheet(...small(3)), glow2: sheet(...small(3)) }
    }
    return sharp
  }

  return {
    gl,
    shape(kind) {
      if (shape) [shape.points, shape.lines, ...shape.rings].forEach(drop)
      const s = shapeOf(kind)
      shape = { points: mesh(s.points), lines: mesh(s.lines), rings: s.rings.map(mesh), dim: s.dim }
    },
    turn(by) {
      for (const r of shape.rings) r.angle += by * r.speed
    },
    /** s: the state; where: { x, y, r } in CSS pixels on the canvas. */
    paint(s, where, clock, globe, colours) {
      const sharp = fit()
      if (!sharp) return
      const r = where.r * sharp
      const cx = (where.x * sharp) / W
      const cy = 1 - (where.y * sharp) / H
      const spin = times(aboutX(0.32 + 0.12 * Math.sin(clock * 0.3)), aboutY(globe * 0.22))
      const setUp = ({ p, u }) => {
        gl.useProgram(p)
        const one = { uT: clock, uScatter: s.scatter, uScale: s.scale, uEnergy: s.energy, uLevel: s.level, uAlpha: s.alpha, uPx: Math.max(1.6, r / 75) }
        for (const [k, v] of Object.entries(one)) if (u[k]) gl.uniform1f(u[k], v)
        if (u.uView) gl.uniform2f(u.uView, (r * 2) / W, (r * 2) / H)
        if (u.uOff) gl.uniform2f(u.uOff, cx * 2 - 1, cy * 2 - 1)
        if (u.uRot) gl.uniformMatrix3fv(u.uRot, false, spin)
        if (u.uCol) gl.uniform3fv(u.uCol, colours.main)
        if (u.uHot) gl.uniform3fv(u.uHot, colours.hot)
        return u
      }
      const draw = (m, how) => {
        gl.bindVertexArray(m.vao)
        gl.drawArrays(how, 0, m.n)
      }
      // The scene: everything adds light to what's already there.
      gl.bindFramebuffer(gl.FRAMEBUFFER, sheets.scene.drawn)
      gl.viewport(0, 0, W, H)
      gl.clearColor(0, 0, 0, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      if (s.alpha > 0.004) {
        setUp(programs.points)
        draw(shape.points, gl.POINTS)
        gl.uniform1f(setUp(programs.lines).uDim, shape.dim)
        draw(shape.lines, gl.LINES)
        const u = setUp(programs.rings)
        for (const ring of shape.rings) {
          gl.uniformMatrix3fv(u.uRing, false, times(times(aboutX(ring.tx + 0.08 * Math.sin(clock * 0.4)), aboutY(ring.ty)), aboutZ(ring.angle)))
          gl.uniform1f(u.uI, ring.bright)
          draw(ring, gl.TRIANGLES)
        }
        gl.uniform1f(setUp(programs.bars).uBars, s.bars)
        draw(bars, gl.TRIANGLES)
      }
      gl.disable(gl.BLEND)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sheets.scene.drawn)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sheets.scene.frame)
      gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST)
      // The glow: the scene, blurred a little and a lot.
      gl.useProgram(programs.blur.p)
      gl.activeTexture(gl.TEXTURE0)
      const blur = (from, to, x, y) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame)
        gl.viewport(0, 0, to.w, to.h)
        gl.bindTexture(gl.TEXTURE_2D, from.texture)
        gl.uniform2f(programs.blur.u.d, x / to.w, y / to.h)
        draw(whole, gl.TRIANGLES)
      }
      blur(sheets.scene, sheets.half1, 1, 0)
      blur(sheets.half1, sheets.half2, 0, 1)
      blur(sheets.half2, sheets.glow1, 1, 0)
      blur(sheets.glow1, sheets.glow2, 0, 1)
      blur(sheets.glow2, sheets.glow1, 2, 0)
      blur(sheets.glow1, sheets.glow2, 0, 2)
      // All of it together, on the page.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, W, H)
      const u = setUp(programs.finish)
      ;[['t', sheets.scene], ['b1', sheets.half2], ['b2', sheets.glow2]].forEach(([name, from], i) => {
        gl.activeTexture(gl.TEXTURE0 + i)
        gl.bindTexture(gl.TEXTURE_2D, from.texture)
        gl.uniform1i(u[name], i)
      })
      gl.uniform2f(u.uC, cx, cy)
      gl.uniform2f(u.uS, W / r, H / r)
      gl.uniform1f(u.uCore, s.alpha * (1 - s.scatter) * (s.core + s.level * 0.7))
      gl.uniform1f(u.uFlash, s.flash)
      draw(whole, gl.TRIANGLES)
    },
  }
}

// ---------- Moving ----------

export function createSphere(canvas, target, { sphere = 'globe', colour = 'gold', still = false } = {}) {
  let painter = null
  try {
    painter = makePainter(canvas)
    painter?.shape(sphere)
  } catch {
    painter = null
  }
  if (!painter) return null

  const state = { scatter: 1, scale: 1, energy: 0.3, spin: 1, bars: 0, core: 0, alpha: 0, level: 0, flash: 0 }
  let mode = 'closed'
  let colours = COLOURS[colour] ?? COLOURS.gold
  let clock = 2
  let globe = 0
  let bump = 0 // jumps with each word spoken
  let heard = false // someone is talking to it
  let motion = null // waking or closing: { from, ms, step, done }
  let last = 0
  let frame = 0
  let changed = true

  // Where it is glides when the page around it changes (a list appears beside it).
  let spot = null
  const settle = (dt) => {
    const to = where()
    if (!to.r) return spot ?? to
    const k = !spot || still || motion ? 1 : 1 - Math.exp(-dt * 7)
    return (spot = { x: (spot?.x ?? 0) + (to.x - (spot?.x ?? 0)) * k, y: (spot?.y ?? 0) + (to.y - (spot?.y ?? 0)) * k, r: (spot?.r ?? 0) + (to.r - (spot?.r ?? 0)) * k })
  }
  const where = () => {
    const page = canvas.getBoundingClientRect()
    const box = target.getBoundingClientRect()
    return { x: box.left - page.left + box.width / 2, y: box.top - page.top + box.height / 2, r: Math.min(box.width, box.height) / 2 / 1.86 }
  }

  const loop = (now) => {
    frame = requestAnimationFrame(loop)
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016)
    last = now
    if (document.hidden || (mode === 'closed' && !motion && !changed) || (still && !motion && !changed)) return
    if (!still) {
      clock += dt * (mode === 'thinking' ? 1.8 : 1)
      globe += dt * state.spin
      painter.turn(dt * state.spin)
    }
    let level = 0
    if (mode === 'listening') level = heard ? Math.max(0.15, 0.5 + 0.3 * Math.sin(clock * 9) * Math.sin(clock * 2.7) + 0.2 * Math.sin(clock * 19)) : 0.06 + 0.04 * Math.sin(clock * 2)
    if (mode === 'speaking') {
      bump *= Math.exp(-dt * 5)
      level = Math.min(1, bump * (0.75 + 0.25 * Math.sin(clock * 31)))
    }
    if (still) level = mode === 'speaking' ? 0.5 : mode === 'listening' ? 0.25 : 0
    state.level += (level - state.level) * (still ? 1 : Math.min(1, dt * (level > state.level ? 22 : 9)))
    const goal = TARGETS[mode]
    if (goal) for (const k in goal) state[k] += (goal[k] - state[k]) * (still ? 1 : 1 - Math.exp(-dt * 5))
    state.flash *= Math.exp(-dt * 6)
    if (motion) {
      const { step, done, ms, from } = motion
      const x = Math.min(1, (now - from) / ms)
      step(x)
      if (x === 1) {
        motion = null
        done()
      }
    }
    painter.paint(state, settle(dt), clock, globe, colours)
    changed = false
  }
  const move = (ms, step) =>
    new Promise((done) => {
      motion = { from: performance.now(), ms: still ? 1 : ms, step, done }
    })
  const resized = new ResizeObserver(() => (changed = true))
  resized.observe(canvas)
  resized.observe(target)
  frame = requestAnimationFrame(loop)

  return {
    set(next) {
      mode = next
      changed = true
    },
    /** A word was just spoken. */
    word: () => (bump = 1),
    hearing: (yes) => (heard = yes),
    restyle(next) {
      if (next.colour) colours = COLOURS[next.colour] ?? colours
      if (next.sphere && next.sphere !== sphere) painter.shape((sphere = next.sphere))
      changed = true
    },
    wake() {
      Object.assign(state, TARGETS.ready, { scatter: 1, alpha: 0, bars: 0, core: 0, level: 0, flash: 0 })
      mode = 'waking'
      return move(1100, (x) => {
        state.scatter = (1 - x) ** 3
        state.alpha = Math.min(1, x * 2.5)
        if (x > 0.8 && x < 1 && state.flash < 0.6) state.flash = 0.8
      })
    },
    shut() {
      mode = 'closing'
      const from = state.scale
      return move(520, (x) => {
        state.scatter = 0
        state.scale = from * (1 - x ** 2.4) + 0.002
        state.spin = 1 + x * 9
        state.core = 0.6 + x
        state.alpha = x < 0.94 ? state.alpha : 0
        if (x > 0.75 && x < 1) state.flash = 1.6
        if (x === 1) Object.assign(state, { core: 0, flash: still ? 0 : state.flash })
      })
    },
    stop() {
      cancelAnimationFrame(frame)
      resized.disconnect()
      motion?.done()
      motion = null
      painter.gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
