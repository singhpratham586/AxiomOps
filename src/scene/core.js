// A deforming double membrane of points. No textures or models cross the network.
// Object coordinates are expressed in the same 800 x 720 space as the SVG orbits.
import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  OrthographicCamera,
  Points,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderer,
} from 'three'

const vert = /*glsl*/ `
  uniform float uTime, uScale;
  uniform vec2 uLight;
  attribute vec4 seed;
  varying float intensity;
  varying float warmth;
  void main() {
    float t = uTime;
    vec3 n = position;
    float phase = seed.w * 2.4;
    // Undulations have different angular velocities to keep the silhouette changing.
    vec3 p = n + .14*sin(3.4*n.yzx + vec3(.26,-.22,.35)*t + phase);
    float d = .092*sin(4.6*p.x + 3.2*p.y + .28*t + phase)
            + .069*sin(5.3*p.z - 2.8*p.y + .25*t - phase)
            + .043*cos(7.8*p.y + 3.0*p.z + 2.0*p.x - .42*t)
            + .024*sin(10.2*p.z + 7.2*p.x + .52*t + phase)
            + .010*cos(19.*p.y - 5.5*p.x + .37*t);
    float scatter = seed.x * seed.x;
    float radius = 1. + d - .113 * seed.w + seed.y*(.013 + scatter*scatter*.20);
    vec3 pt = radius * n;
    pt.y += .068*sin(6.*pt.x - 3.*pt.z + t*.35 + phase);
    pt.x += .093*cos(5.*pt.y + t*.26 + phase + 2.4*pt.z);
    vec4 v = modelViewMatrix * vec4(pt*237.,1.);
    vec3 normal = normalize(mat3(modelViewMatrix) * n);
    float z = normal.z;
    float rim = 1. - abs(z);
    float lum = dot(normal, normalize(vec3(-.45,.8,.28)))*.32 + .73;
    float hotspot = 1. - smoothstep(.04,.68,distance(v.xy/240.,uLight));
    float shimmer = .90+.10*sin(t*1.35+seed.x*340.);
    float glow = .087+.91*rim+.11*max(0.,z)+.49*hotspot;
    intensity = glow * (.49 + .77*lum) * (.11+.94*seed.z) * (1.-.24*seed.w) * shimmer;
    warmth=hotspot*.2;
    gl_Position = projectionMatrix * v;
    gl_PointSize = max(1., uScale * (1.08 + seed.z*.92 + (seed.z>.976?1.05:0.0)));
  }`
const frag = /*glsl*/ `
  varying float intensity, warmth;
  void main(){
    float r = length(gl_PointCoord-vec2(.5));
    float a = 1.-smoothstep(.12,.5,r);
    gl_FragColor = vec4(mix(vec3(.95,.97,1.),vec3(.81,1.,.58),warmth),a*intensity);
  }`

function randomize() {
  let s = 8728192
  return () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296
}

export function createCore(canvas, light, size, low) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    powerPreference: 'low-power',
    premultipliedAlpha: true,
  })
  if (!gl) return null
  const renderer = new WebGLRenderer({ canvas, context: gl, alpha: true })
  renderer.setClearColor(0, 0)
  const scene = new Scene(),
    camera = new OrthographicCamera(-400, 400, 360, -360, 1, 2200)
  camera.position.z = 900
  const rand = randomize()
  const count = low ? 53000 : 168000
  const positions = new Float32Array(count * 3),
    seeds = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const z = rand() * 2 - 1,
      a = rand() * 2 * Math.PI,
      r = Math.sqrt(1 - z * z)
    positions.set([r * Math.cos(a), r * Math.sin(a), z], 3 * i)
    seeds.set([rand(), rand() + rand() - 1, rand(), rand() < 0.61 ? 0 : 1], 4 * i)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('seed', new Float32BufferAttribute(seeds, 4))
  const uniforms = { uTime: { value: 0 }, uScale: { value: 1 }, uLight: { value: new Vector2(-4, 4) } }
  const shader = new ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: frag,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  })
  const cloud = new Points(geometry, shader)
  cloud.frustumCulled = false
  scene.add(cloud)
  function resize(width) {
    const px = Math.min(
      low ? 720 : 1540,
      Math.ceil(width * Math.min(2, Math.max(1.35, window.devicePixelRatio || 1)))
    )
    if (canvas.width !== px) renderer.setSize(px, Math.round(px * 0.9), false)
    uniforms.uScale.value = (px / 800) * (low ? 1.51 : 1)
  }
  resize(size)
  return {
    resize,
    render(time, rx, ry) {
      cloud.rotation.set(rx + Math.sin(time * 0.095) * 0.12, ry + time * 0.054, Math.sin(time * 0.082) * 0.12)
      uniforms.uTime.value = time
      uniforms.uLight.value.set(light.x, light.y)
      renderer.render(scene, camera)
    },
    dispose() {
      geometry.dispose()
      shader.dispose()
      renderer.dispose()
    },
  }
}
