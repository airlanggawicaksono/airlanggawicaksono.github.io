/** A pedestrian on the near sidewalk of a two-lane street. All coordinates are world units; Y is up. */
import { createRandom } from './pixelGlass.js';

import { STREET, sampleParkedCar } from './streetSurfaces.js';

// Negative ids have no prop threshold: the pedestrian, surface details, and the faint context.
export const PEDESTRIAN = -1, DETAIL = -2, CONTEXT = -3;

export const FLOOR = STREET.floor;
export const SCAN_RADIUS = 4.35;
const CURB = .045;
const CLEARANCE = .08;
const TAU = Math.PI * 2;
const clamp = n => Math.min(1, Math.max(0, n));

// No clock: stopping, reversing and restoring a scroll position must reproduce the same returns.
export function scanState(progress, reduced) {
  const t = reduced ? Number(progress >= .5) : clamp(progress);
  const radius = t * SCAN_RADIUS;
  return { radius, revealed: Math.max(0, radius - CLEARANCE),
    wave: reduced ? 0 : Math.min(1, t * 22, (1 - t) * 12) };
}

export function createScanScene() {
  const random = createRandom(9421);
  const points = [], objects = [];
  let origin = [0, 0, 0], object = -2;
  function grain(x, y, z, ink = 1) {
    const px = x + origin[0], pz = z + origin[2];
    points.push({ x: px, y: FLOOR + y + origin[1], z: pz, ink, object, scanDistance: Math.hypot(px, pz) });
  }
  function line(a, b, ink = 1, density = 62) {
    const count = Math.max(2, Math.ceil(Math.hypot(...b.map((v,i)=>v-a[i])) * density));
    for (let i=0;i<=count;i++) {
      const t=i/count;
      grain(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t,ink);
    }
  }
  function block(x,y,z,w,h,d,ink=1) {
    const corners=Array.from({length:8},(_,i)=>[x+(i&1?w:-w)/2,y+(i&2?h:0),z+(i&4?d:-d)/2]);
    for(let i=0;i<8;i++) for(const bit of [1,2,4]) if(!(i&bit)) line(corners[i],corners[i|bit],ink);
  }
  function prop(label,x,z,level,build) {
    origin=[x,level,z]; object=objects.length;
    const start=points.length;
    build();
    let far=0;
    for(let i=start;i<points.length;i++) far=Math.max(far,points[i].scanDistance);
    objects.push({label, revealDistance:far});
    origin=[0,0,0];object=-2;
  }

  // Sample a walking silhouette independently of the park's random sequence.
  object=PEDESTRIAN;
  const bodyRandom=createRandom(137);
  function bodyPart(x,y,z,width,height,depth,tilt,count) {
    for(let i=0;i<count;i++) {
      const up=2*bodyRandom()-1, angle=TAU*bodyRandom(), ring=Math.sqrt(1-up*up);
      const side=width*ring*Math.cos(angle), forward=depth*ring*Math.sin(angle);
      grain(x+side,CURB+y+height*up*Math.cos(tilt)-forward*Math.sin(tilt),
        z+height*up*Math.sin(tilt)+forward*Math.cos(tilt), up>.4 ? 4 : 3);
    }
  }
  bodyPart(0,.393,.008,.028,.036,.030,0,90);
  bodyPart(0,.286,0,.055,.086,.033,.08,240);
  bodyPart(0,.205,0,.041,.038,.032,0,70);
  for(const side of [-1,1]) {
    bodyPart(side*.023,.109,side*.022,.020,.105,.023,-side*.23,120);
    bodyPart(side*.023,.014,side*.046+.010,.019,.013,.031,0,40);
    bodyPart(side*.057,.271,-side*.019,.014,.065,.016,side*.33,70);
  }
  object=DETAIL;

  // Both curbs follow the same bend. The near footpath widens into a small sitting area
  // west of the pedestrian; its outer edge is also the planting line for the shrubs.
  const {halfLength, near, far} = STREET;
  const bend = x => .16*Math.sin(x*.94);
  const nearPath = x => .43 + bend(x) + .26*Math.exp(-((x+1.15)**2)/.35);
  const farPath = x => far + bend(x) - .42;
  function dottedCurve(zAt, y, density, ink) {
    const count = Math.ceil(2*halfLength*density);
    for(let i=0;i<=count;i++){
      const x = halfLength*(2*i/count-1);
      grain(x,y,zAt(x),ink);
    }
  }
  object=CONTEXT;
  for(let i=0;i<2300;i++){
    const x=(random()-.5)*2*halfLength, z=farPath(x)+random()*(nearPath(x)-farPath(x));
    grain(x,z<far+bend(x) || z>near+bend(x) ? CURB : 0,z,0);
  }
  object=DETAIL;
  for(const edge of [near,far]) dottedCurve(x=>edge+bend(x),CURB,66,1);
  dottedCurve(nearPath,CURB,44,1);
  dottedCurve(farPath,CURB,44,0);
  for(let x=-2.65;x<halfLength;x+=.61) {
    line([x,CURB,near+bend(x)],[x,CURB,nearPath(x)],0,30);
    line([x,CURB,far+bend(x)],[x,CURB,farPath(x)],0,30);
  }
  for(let r=.15;r<3.8;r+=.092){
    const samples=Math.ceil(TAU*r*47);
    for(let i=0;i<samples;i++){
      const a=(i+random()*.34)/samples*TAU,x=r*Math.cos(a),z=r*Math.sin(a);
      if(Math.abs(x)>halfLength || z < farPath(x) || z > nearPath(x) || random()<.2) continue;
      grain(x,z<far+bend(x) || z>near+bend(x)?CURB:0,z,random()<.13?1:0);
    }
  }

  // A continuous low street frontage, recessed doors, window bays and parapets give depth cues.
  for(const [x,w,h] of STREET.fronts) {
    const z=-2.43;
    // The shell has no openings or window-shaped holes. Only this shell exists before scanning.
    object=CONTEXT;
    for(let n=0;n<Math.round(w*h*460);n++) grain(x+(random()-.5)*w,CURB+random()*h,z,0);
    for(let n=0;n<Math.round(w*90);n++) grain(x+(random()-.5)*w,CURB+h,z-random()*.48,1);
    for(const side of [-1,1]) for(let n=0;n<85;n++)
      grain(x+side*w/2,CURB+random()*h,z-random()*.48,0);
    object=DETAIL;
    block(x,CURB,z-.24,w,h,.48,0);
    line([x-w/2,CURB+h-.05,z],[x+w/2,CURB+h-.05,z],1);
    // Thresholds are per grain: the beam can expose windows at one end while the other end stays blank.
    const doorX=x-w/2+.14;
    block(doorX,CURB,z+.016,.16,.35,.02,1);
    for(let bx=doorX+.28;bx<x+w/2-.12;bx+=.29) {
      block(bx,CURB+.24,z+.012,.19,.26,.012,2);
      line([bx,CURB+.24,z+.02],[bx,CURB+.5,z+.02],1,35);
      for(let n=0;n<10;n++) grain(bx+(random()-.5)*.16,CURB+.26+random()*.21,z+.018,0);
    }
  }

  prop('bench',-1.10,nearPath(-1.10)-.19,CURB,()=>{
    for(const z of [-.06,0,.06]) block(0,.105,z,.43,.018,.044);
    for(const y of [.17,.22]) block(0,y,.083,.43,.029,.016);
    for(const x of [-.15,.15]) for(const z of [-.065,.065]) line([x,0,z],[x,z>0?.24:.11,z]);
  });
  prop('bicycle',-1.89,nearPath(-1.89)-.16,CURB,()=>{
    const a=[-.16,.115,0],b=[0,.09,0],c=[-.078,.28,0],d=[.10,.29,0],e=[.16,.115,0];
    for(const wheel of [a,e]){
      for(let i=0;i<110;i++){const t=i/110*TAU;grain(wheel[0]+.114*Math.cos(t),wheel[1]+.114*Math.sin(t),0,2);}
      for(let i=0;i<8;i++){const t=i/8*TAU;line(wheel,[wheel[0]+.114*Math.cos(t),wheel[1]+.114*Math.sin(t),0],0);}
    }
    for(const [u,v] of [[a,b],[a,c],[c,b],[c,d],[b,d],[d,e]]) line(u,v,2,110);
    block(c[0],c[1],0,.082,.012,.025);line(d,[.13,.33,.04]);
  });
  // Low two-rail fences follow the outside of the planted path. Leave a gate at the bench
  // and keep the central pedestrian sightline clear. Each bay appears after the scan clears it.
  function fenceRun(from, to, bays) {
    for (let bay = 0; bay < bays; bay++) {
      const x = from + (to - from) * bay / bays;
      const nextX = from + (to - from) * (bay + 1) / bays;
      const depth = nearPath(x) + .39;
      const end = [nextX - x, 0, nearPath(nextX) + .39 - depth];
      prop('garden fence', x, depth, CURB, () => {
        line([0,0,0], [0,.25,0], 2);
        if (bay === bays - 1) line(end, [end[0],.25,end[2]], 2);
        for (const y of [.095,.195]) line([0,y,0], [end[0],y,end[2]], 1);
      });
    }
  }
  fenceRun(-2.65,-1.34,4);
  fenceRun(-.91,-.40,2);
  fenceRun(.71,2.32,5);

  // Separate planting beds leave space around the pedestrian, bench and parked bicycle.
  function shrub(x,z,width,height,depth) {
    prop('shrub',x,z,CURB,()=>{
      for(let lobe=0;lobe<5;lobe++){
        const center=(lobe/4-.5)*width*.66;
        const rise=height*(.65+.35*Math.sin((lobe+1)*Math.PI/6));
        const offset=(random()-.5)*depth*.42;
        for(let i=0;i<95;i++){
          const angle=random()*TAU, up=random(), ring=Math.sqrt(1-up*up);
          const rough=.82+.29*random();
          grain(center+width*.24*rough*ring*Math.cos(angle),.016+rise*up*rough,
            offset+depth*.45*rough*ring*Math.sin(angle),up>.72?1:0);
        }
      }
    });
  }
  for(const [x,w,h] of [[-2.29,.73,.18],[-1.47,.65,.22],[-.83,.48,.15],[.96,.73,.22],[1.77,.65,.17]]) {
    shrub(x,nearPath(x)+.18,w,h,.30);
  }
  shrub(-.74,farPath(-.74)-.16,.62,.23,.37);

  // The pines occupy the open end of the far path. Tapered whorls and drooping tips
  // distinguish their distant silhouettes from the low, rounded shrubs.
  function pine(x,z,height) {
    prop('pine',x,z,CURB,()=>{
      line([0,0,0],[0,height,0],1,95);
      for(let tier=0;tier<8;tier++){
        const up=.23+tier*.094, length=(1-up)*height*.36;
        const start=random()*TAU, branches=9-tier%3;
        for(let branch=0;branch<branches;branch++){
          const angle=start+TAU*branch/branches;
          const reach=length*(.86+.26*random());
          for(let i=0;i<33;i++){
            const t=Math.sqrt(random()), side=(random()-.5)*reach*.33*Math.sin(Math.PI*t);
            grain(reach*t*Math.cos(angle)-side*Math.sin(angle),height*up-reach*.26*t+random()*.04,
              reach*t*Math.sin(angle)+side*Math.cos(angle),i%5===0?2:1);
          }
        }
      }
    });
  }
  pine(-2.07,-2.34,1.31);
  pine(-1.39,-2.66,.94);

  // A slender post, a curved arm and a small pool of warm returns, all made of dots.
  function pathLamp(x,z,direction) {
    prop('path lamp',x,z,CURB,()=>{
      for(let i=0;i<180;i++){
        const a=random()*TAU;
        grain(.019*Math.cos(a),random()*.87,.019*Math.sin(a),1);
      }
      for(let i=0;i<40;i++){
        const t=i/39;
        grain(.068*t,.87+.075*Math.sin(Math.PI*t*.82),direction*.19*t,2);
      }
      for(let i=0;i<80;i++){
        const a=random()*TAU, r=Math.sqrt(random());
        grain(.068+.062*r*Math.cos(a),.90+.018*(1-r*r),direction*.19+.087*r*Math.sin(a),4);
      }
      for(let i=0;i<65;i++){
        const a=random()*TAU,r=Math.sqrt(random());
        grain(.068+.17*r*Math.cos(a),.008,direction*.20+.12*r*Math.sin(a),3);
      }
    });
  }
  pathLamp(-.53,nearPath(-.53)-.06,-1);
  pathLamp(1.01,farPath(1.01)+.10,1);

  const car=sampleParkedCar(random);
  const carId=objects.length;
  objects.push({label:'parked car', revealDistance:car.revealDistance});
  for(const p of car.points) points.push({...p, object:carId, scanDistance:Math.hypot(p.x,p.z)});
  return {points,objects,carId};
}
