/** A feed-forward network assembles on scroll. Red pulses follow successive paths from inputs to output. */
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, PointsMaterial,
  PerspectiveCamera, Points, Scene, ShaderMaterial, Vector3, WebGLRenderer } from 'three';
import { createRandom } from './pixelGlass.js';
import { CONTEXT, PEDESTRIAN, createScanScene, FLOOR, scanState } from './scanScene.js';

const LAYER_WIDTHS = [3, 5, 6, 4, 1];
const ROUTES = [[1, 3, 2, 0, 0], [0, 1, 4, 2, 0], [2, 2, 1, 3, 0]];
const HOPS = LAYER_WIDTHS.length - 1;
const PERIOD = HOPS * ROUTES.length;
const HOP_SECONDS = .70;
const TRAIL_LENGTH = 1.55;
const NODE_RADIUS = .035;
const NODE_GRAINS = 64;
const EDGE_GRAINS = 32;
const GREYS = ['#69676d', '#a6a2a5', '#d5d1d2'];
const REDS = ['#a33539', '#f34950', '#ff9087'];
const TURN = Math.PI * 2;
const clamp = (value) => Math.max(0, Math.min(1, value));
const mix = (start, end, t) => start + (end - start) * t;

function createParticles() {
  const random = createRandom(719);
  const particles = [];
  function add(x, y, z, ink, size, visits) {
    particles.push({ x, y, z, ink, size, visits, delay: random() * .24,
      driftX: (random() - .5) * 1.1, driftY: (random() - .5) * 1.6 });
  }
  // Each layer occupies a plane perpendicular to signal travel. Stagger the angular
  // positions between planes so front and back neurons separate when the camera orbits.
  const layers = LAYER_WIDTHS.map((count, layer) =>
    Array.from({ length: count }, (_, index) => {
      const angle = index * TURN / count + layer * .71;
      const radius = count === 1 ? 0 : .24 + count * .057;
      return [(layer - HOPS / 2) * .54, Math.cos(angle) * radius, Math.sin(angle) * radius];
    }),
  );
  const sphere = Array.from({ length: NODE_GRAINS }, (_, i) => {
    const depth = 1 - 2 * (i + .5) / NODE_GRAINS;
    const ring = Math.sqrt(1 - depth * depth) * NODE_RADIUS;
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    return [Math.cos(angle) * ring, Math.sin(angle) * ring, depth * NODE_RADIUS,
      Math.min(2, Math.floor((1 - depth) * 1.5))];
  });

  layers.forEach((nodes, layer) => nodes.forEach((from, index) => {
    const visits = ROUTES.flatMap((route, run) => route[layer] === index ? [run * HOPS + layer] : []);
    // All neurons use the same sphere. Only their ink changes as the signal passes.
    for (const [x, y, z, ink] of sphere) {
      add(from[0] + x, from[1] + y, from[2] + z, ink, 1.25, visits);
    }
    layers[layer + 1]?.forEach((to, nextIndex) => {
      const departures = ROUTES.flatMap((route, run) =>
        route[layer] === index && route[layer + 1] === nextIndex ? [run * HOPS + layer] : []);
      for (let dot = 1; dot < EDGE_GRAINS; dot++) {
        const t = dot / EDGE_GRAINS;
        add(mix(from[0], to[0], t), mix(from[1], to[1], t), mix(from[2], to[2], t),
          0, .95, departures.map((start) => start + t));
      }
    });
  }));
  return particles;
}

const ease = t => t * t * (3 - 2 * t);
const palette = [...GREYS, ...REDS].map(hex => new Color(hex));
const scanPalette = [...GREYS, '#bb8b31', '#ffd257', '#ffe9a6'].map(hex => new Color(hex));
const scanAccent = scanPalette[4];
const fieldOfView = 36;

function networkInk(particle, head) {
  for (const visit of particle.visits) {
    const behind = (head - visit + PERIOD) % PERIOD;
    if (behind < TRAIL_LENGTH) return GREYS.length + Math.min(2, Math.floor(3 * (1 - behind / TRAIL_LENGTH)));
  }
  return particle.ink;
}

/** @param {HTMLElement | null} element Transparent sticky surface shared by the two studies.
 * @param {boolean} reducedMotion Show settled poses without camera, particle or sweep motion. */
export function startCircuitScene(element, reducedMotion) {
  if (!element) return;
  const section = element.parentElement;
  const camera = new PerspectiveCamera(fieldOfView, 1, .05, 100);
  const scene = new Scene();
  let renderer;
  try {
    renderer = new WebGLRenderer({ alpha: true, antialias: true });
    renderer.setClearColor(0, 0);
  } catch {
    // Keep the same perspective projection and the complete scan on devices without WebGL.
  }
  const canvas = renderer?.domElement ?? document.createElement('canvas');
  const fallback = renderer ? null : canvas.getContext('2d');
  if (!renderer && !fallback) return;
  element.append(canvas);

  const network = createParticles();
  const scan = createScanScene();
  // Distribute each source layer across the whole destination scene, not sequentially into one prop.
  const random = createRandom(307);
  for (let i = scan.points.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [scan.points[i], scan.points[j]] = [scan.points[j], scan.points[i]];
  }
  const count = Math.max(network.length, scan.points.length);
  const geometry = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage);
  const colors = new BufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', colors);
  const visibility = new BufferAttribute(new Float32Array(count), 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute('grainVisible', visibility);
  geometry.setAttribute('grainSize', new BufferAttribute(
    Float32Array.from({length:count}, (_,i) => network[i % network.length].size), 1));
  const material = new ShaderMaterial({
    vertexColors: true,
    uniforms: { pointScale: { value: 1 }, scanDotPixels: { value: 1 } },
    vertexShader: `attribute float grainSize; attribute float grainVisible; uniform float pointScale;
      uniform float scanDotPixels; varying vec3 ink;
      void main() { if (grainVisible < .5) { gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; ink=vec3(0.); return; }
        vec4 view = modelViewMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = grainVisible > 1.5 ? scanDotPixels : clamp(grainSize * pointScale / -view.z, 1.0, 8.0); ink=color; }`,
    fragmentShader: `varying vec3 ink;
      void main() { vec2 d=gl_PointCoord-.5; if(dot(d,d)>.25) discard; gl_FragColor=vec4(ink,1.);
        #include <colorspace_fragment>
      }`,
  });
  const cloud = new Points(geometry, material);
  cloud.frustumCulled = false;
  scene.add(cloud);

  // Only the leading edge moves. The concentric ground returns it leaves behind belong
  // to the street geometry and stay put until the visitor scrolls back.
  const beamPoints = new BufferAttribute(new Float32Array(480 * 3), 3).setUsage(DynamicDrawUsage);
  const beamGeometry = new BufferGeometry();
  beamGeometry.setAttribute('position', beamPoints);
  const beam = new Points(beamGeometry,
    new PointsMaterial({color:scanAccent, size:1.3, sizeAttenuation:false, transparent:true, depthWrite:false}));
  beam.frustumCulled = false;
  scene.add(beam);
  function updateBeam(radius) {
    let count = 0;
    for (let i = 0; i < beamPoints.count; i++) {
      const a = TURN * i / beamPoints.count, x = radius * Math.cos(a), z = radius * Math.sin(a);
      if (Math.abs(x) <= 2.86 && z >= -2.99 && z <= 1.10) {
        beamPoints.setXYZ(count++, x, FLOOR + .052, z);
      }
    }
    beamGeometry.setDrawRange(0, count);
    beamPoints.needsUpdate = true;
  }

  let width = 0, height = 0, ratio = 1, frame = 0, visible = false;
  let lastDraw = -Infinity, lastScroll = NaN;
  const projected = new Vector3();
  function draw(now) {
    frame = 0;
    if (!visible || !width || !height) return;
    const top = section.getBoundingClientRect().top;
    const screens = -top / height;
    const progress = reducedMotion ? Number(screens >= .5) : clamp((screens-.10)/.76);
    const settled = progress >= 1;
    if (Math.abs(top-lastScroll) > .1 || !Number.isFinite(lastScroll) || (!settled && now-lastDraw >= 1000/30)) {
      lastScroll = top; lastDraw = now;
      const scanProgress = clamp((-top-height) / Math.max(1, section.offsetHeight - 2*height));
      const sweep = scanState(scanProgress, reducedMotion);
      const entry = reducedMotion ? 1 : clamp(1 - top / height);
      const blend = ease(progress), narrow = width <= 760;
      const seconds = reducedMotion ? 2 : now/1000;
      const head = (seconds/HOP_SECONDS) % PERIOD;
      const cx = mix(narrow ? .62 : .73, narrow ? .50 : .30, blend);
      const cy = narrow ? .65 : .52;
      const scale = Math.min(width * mix(narrow ? .29 : .195, narrow ? .143 : .082, blend), height * .39);
      const distance = height / (2*Math.tan(fieldOfView*Math.PI/360)*scale);
      const yaw = mix(.52+.27*Math.sin(seconds*.27), -.30 + (reducedMotion ? 0 : .10*scanProgress), blend);
      const pitch = mix(.20+.055*Math.sin(seconds*.24),.57,blend);
      const targetZ = -1.05 * blend;
      camera.position.set(distance*Math.cos(pitch)*Math.sin(yaw), distance*Math.sin(pitch),
        targetZ + distance*Math.cos(pitch)*Math.cos(yaw));
      camera.lookAt(0,0,targetZ);
      camera.setViewOffset(width,height,width*(.5-cx),height*(.5-cy),width,height);
      camera.updateMatrixWorld();
      material.uniforms.pointScale.value = distance*ratio*(narrow ? 1.15 : 1.65);
      material.uniforms.scanDotPixels.value = ratio*(narrow ? 1 : 1.35);

      // Keep individual grains legible even where projected surfaces overlap on a small screen.
      const gap = narrow ? 1.7 : 2.4;
      const cell = gap / Math.SQRT2;
      const stride = Math.ceil(width/cell) + 8;
      const occupied = new Map();
      for (let i=0; i<count; i++) {
        const p = network[i%network.length], q = scan.points[i%scan.points.length];
        const t = ease(clamp((progress-p.delay)/.76));
        // Road returns accumulate directly behind the beam. Props stay completely invisible
        // until their farthest point has cleared it. Reverse scroll uses the identical thresholds.
        const threshold = q.object >= 0 ? scan.objects[q.object].revealDistance : q.scanDistance;
        const shown = q.object === PEDESTRIAN || q.object === CONTEXT || t < .25 + p.delay ||
          (settled && sweep.revealed >= threshold);
        visibility.setX(i, Number(shown));
        if (!shown) continue;
        const spread = 4*t*(1-t) + (1-ease(clamp((entry-p.delay)/.76)));
        const x = mix(p.x,q.x,t)+p.driftX*spread, y = mix(p.y,q.y,t)+p.driftY*spread;
        const z = mix(p.z,q.z,t)+(p.driftX-p.driftY)*spread*.39;
        if (t > .9) {
          projected.set(x,y,z).project(camera);
          const px=(1+projected.x)*width/2, py=(1-projected.y)*height/2;
          const key=Math.floor(px/cell)+stride*Math.floor(py/cell);
          let blocked=false;
          for(let dy=-2;dy<=2 && !blocked;dy++) for(let dx=-2;dx<=2;dx++) {
            const neighbor=occupied.get(key+dx+stride*dy);
            if(neighbor && (px-neighbor[0])**2+(py-neighbor[1])**2 < gap*gap) { blocked=true; break; }
          }
          if(blocked){visibility.setX(i,0);continue;}
          occupied.set(key,[px,py]);
          // A value of two selects a fixed dot diameter smaller than the gap.
          visibility.setX(i,2);
        }
        positions.setXYZ(i,x,y,z);
        const start = palette[networkInk(p,head)];
        const end = scanPalette[q.ink];
        const brightness = q.object === CONTEXT ? .36 : 1;
        const wave = settled && sweep.wave > 0
          ? clamp(1-Math.abs(q.scanDistance-sweep.radius)/.16)*sweep.wave : 0;
        colors.setXYZ(i,mix(start.r,mix(end.r*brightness,scanAccent.r,wave),t),
          mix(start.g,mix(end.g*brightness,scanAccent.g,wave),t),
          mix(start.b,mix(end.b*brightness,scanAccent.b,wave),t));
      }
      colors.needsUpdate = positions.needsUpdate = visibility.needsUpdate = true;
      beam.visible = settled && sweep.wave > 0;
      beam.material.opacity = .9*sweep.wave;
      if (beam.visible) updateBeam(sweep.radius);
      if (renderer) renderer.render(scene,camera);
      else {
        fallback.clearRect(0,0,width,height);
        const tint = new Color();
        for (let i=0;i<count;i++) {
          if (!visibility.getX(i)) continue;
          projected.fromBufferAttribute(positions,i).project(camera);
          fallback.fillStyle = tint.fromBufferAttribute(colors,i).getStyle();
          const px=(projected.x+1)*width/2, py=(1-projected.y)*height/2;
          if (visibility.getX(i) === 2) {
            fallback.beginPath();
            fallback.arc(px,py,narrow ? .5 : .675,0,TURN);
            fallback.fill();
          } else {
            fallback.fillRect(px,py,1.25,1.25);
          }
        }
        if (beam.visible) {
          fallback.fillStyle=scanAccent.getStyle();
          fallback.globalAlpha=beam.material.opacity;
          for (let i = 0; i < beamGeometry.drawRange.count; i++) {
            projected.fromBufferAttribute(beamPoints,i).project(camera);
            fallback.beginPath();
            fallback.arc((1+projected.x)*width/2,(1-projected.y)*height/2,.65,0,TURN);
            fallback.fill();
          }
          fallback.globalAlpha=1;
        }
      }
    }
    if (!reducedMotion) frame=requestAnimationFrame(draw);
  }
  function schedule() { if (visible && !frame) frame=requestAnimationFrame(draw); }
  function resize() {
    width=element.clientWidth; height=element.clientHeight;
    ratio=Math.min(2,window.devicePixelRatio || 1);
    if (renderer) { renderer.setPixelRatio(ratio);renderer.setSize(width,height,false); }
    else {canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);fallback.setTransform(ratio,0,0,ratio,0,0);}
    lastScroll=NaN;schedule();
  }
  new ResizeObserver(resize).observe(element);
  new IntersectionObserver(([entry]) => {
    visible=entry.isIntersecting;
    if(visible) schedule(); else {cancelAnimationFrame(frame);frame=0;}
  }).observe(section);
  if(reducedMotion) window.addEventListener('scroll',schedule,{passive:true});
  resize();
}
