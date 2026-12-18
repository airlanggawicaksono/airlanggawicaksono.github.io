/** Street dimensions and sampling surfaces for the parked hatchback. No faces are rendered. */
export const STREET = {
  floor: -.32, curb: .045, halfLength: 2.85, near: -.23, far: -1.65,
  // Leave the west end open for planting. Two low buildings sit behind the eastern sidewalk.
  fronts: [[.34,1.15,.65],[1.90,1.48,.84]],
};

// Each longitudinal station specifies x, bottom height, top height, lower and upper half-width.
// Close both ends: the body reads as a volume from either side, including in the canvas fallback.
function shell(faces, stations, shades) {
  const rings = stations.map(([x,bottom,top,base,roof]) =>
    [[x,bottom,-base],[x,bottom,base],[x,top,roof],[x,top,-roof]]);
  faces.push({color:shades[3], vertices:rings[0]});
  for (let i=1;i<rings.length;i++) {
    for (let j=0;j<4;j++) {
      const k=(j+1)%4;
      faces.push({color:shades[j], vertices:[rings[i-1][j],rings[i][j],rings[i][k],rings[i-1][k]]});
    }
  }
  faces.push({color:shades[1], vertices:rings.at(-1)});
}

function createCarSurfaces() {
  const faces=[];
  shell(faces,[
    [-.41,.083,.174,.143,.148],[-.335,.077,.216,.166,.161],
    [.19,.077,.208,.166,.157],[.342,.084,.181,.157,.148],[.412,.093,.154,.140,.140],
  ],['#34353a','#858489','#b3b1b2','#64666e']);
  shell(faces,[
    [-.318,.214,.22,.154,.151],[-.211,.214,.319,.155,.126],
    [.082,.212,.327,.154,.124],[.229,.205,.214,.151,.15],
  ],['#484950','#676a71','#a6a8ac','#50535a']);
  for (const side of [-1,1]) {
    const frontGlass=[[.096,.313,.130],[.207,.222,.153],[.034,.225,.156],[.029,.314,.131]];
    const rearGlass=[[-.205,.307,.133],[.005,.314,.131],[.012,.225,.156],[-.283,.227,.153]];
    for(const window of [frontGlass,rearGlass]) {
      faces.push({color:side>0?'#282c32':'#393c42', vertices:window.map(([x,y,z])=>[x,y,side*z])});
    }
  }
  faces.push({color:'#353a42',vertices:[[.094,.32,-.122],[.094,.32,.122],[.216,.223,.144],[.216,.223,-.144]]});
  faces.push({color:'#42474d',vertices:[[-.218,.314,.121],[-.218,.314,-.121],[-.303,.232,-.143],[-.303,.232,.143]]});
  for(const x of [-.255,.252]) for(const side of [-1,1]) {
    const n=16;
    const circle=(r,z)=>Array.from({length:n},(_,i)=>{
      const a=i*2*Math.PI/n;
      return [x+Math.cos(a)*r,.079+Math.sin(a)*r,side*z];
    });
    const inner=circle(.076,.141), outer=circle(.076,.173);
    for(let i=0;i<n;i++) {
      const j=(i+1)%n;
      faces.push({color:'#2c2d30',vertices:[inner[i],outer[i],outer[j],inner[j]]});
    }
    faces.push({color:'#212227',vertices:outer},{color:'#77777a',vertices:circle(.041,.175)},
      {color:'#41434a',vertices:circle(.023,.176)});
  }
  let revealDistance=0;
  for (const v of new Set(faces.flatMap(face => face.vertices))) {
    v[0]+=1.54; v[1]+=STREET.floor; v[2]-=.52;
    revealDistance=Math.max(revealDistance,Math.hypot(v[0],v[2]));
  }
  return {faces,revealDistance};
}

/** Sample the panels once, proportional to triangle area. Glass and tyres return fewer,
 * darker grains than paint and hubcaps. Faces are discarded before rendering. */
export function sampleParkedCar(random) {
  const { faces, revealDistance } = createCarSurfaces();
  const points = [];
  for (const {color,vertices} of faces) {
    const brightness = parseInt(color.slice(1,3),16);
    const ink = brightness < 85 ? 0 : brightness < 150 ? 1 : 2;
    const a = vertices[0];
    for (let i=1; i+1<vertices.length; i++) {
      const ab=vertices[i].map((v,j)=>v-a[j]), ac=vertices[i+1].map((v,j)=>v-a[j]);
      const area=.5*Math.hypot(ab[1]*ac[2]-ab[2]*ac[1], ab[2]*ac[0]-ab[0]*ac[2], ab[0]*ac[1]-ab[1]*ac[0]);
      const n=Math.round(area*(ink===0 ? 620 : 1000));
      for (let j=0; j<n; j++) {
        const r=Math.sqrt(random()), s=random();
        const [x,y,z]=a.map((v,k)=>v+r*((1-s)*ab[k]+s*ac[k]));
        points.push({x,y,z,ink});
      }
    }
  }
  return {points,revealDistance};
}
