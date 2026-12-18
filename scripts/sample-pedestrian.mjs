/** Sample a posed Cesium Man GLB as local, texture-free point data. See src/assets/pedestrian-credit.md.
 * Run with: node scripts/sample-pedestrian.mjs path/to/CesiumMan.glb path/to/output.json */
import fs from 'node:fs/promises';
import { AnimationMixer, Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createRandom } from '../src/lib/pixelGlass.js';

const [source, destination] = process.argv.slice(2);
if (!source || !destination) throw Error('Supply source GLB and output JSON paths');
const file = await fs.readFile(source);
if (file.toString('ascii', 0, 4) !== 'glTF') throw Error('Expected binary glTF');
const end = 20 + file.readUInt32LE(12);
const doc = JSON.parse(file.toString('utf8', 20, end));
if (doc.buffers.length !== 1 || doc.buffers[0].uri) throw Error('Expected one embedded buffer');
doc.buffers[0].uri = 'data:application/octet-stream;base64,' + file.subarray(end+8, end+8+doc.buffers[0].byteLength).toString('base64');
delete doc.images; delete doc.textures; delete doc.materials;
for (const mesh of doc.meshes) for (const primitive of mesh.primitives) delete primitive.material;
globalThis.ProgressEvent ??= class { constructor(type, fields) { Object.assign(this, {type}, fields); } };
const model = await new GLTFLoader().parseAsync(JSON.stringify(doc), '');
const mixer = new AnimationMixer(model.scene);
mixer.clipAction(model.animations[0]).play();
mixer.setTime(.34);
model.scene.updateMatrixWorld(true);
const triangles = [], bounds = new Box3();
let area = 0;
model.scene.traverse(mesh => {
  if (!mesh.isMesh) return;
  mesh.skeleton?.update();
  const geom = mesh.geometry;
  const vertices = Array.from({length:geom.attributes.position.count}, (_,i) =>
    mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld));
  vertices.forEach(v => bounds.expandByPoint(v));
  const indices = geom.index?.array ?? vertices.map((_,i)=>i);
  for(let i=0;i<indices.length;i+=3){
    const [a,b,c] = Array.from(indices.slice(i,i+3), index=>vertices[index]);
    const normal = new Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
    const weight = normal.length()*.5;
    if (weight < 1e-12) continue;
    area += weight;
    triangles.push({a,b,c,normal:normal.normalize(),end:area});
  }
});
const center = bounds.getCenter(new Vector3()), height = bounds.max.y-bounds.min.y;
if (!(height > 0 && area > 0)) throw Error('No human mesh surface');
const random=createRandom(1709), packed=[];
const light=new Vector3(-.5,.85,.65).normalize();
for(let i=0;i<4400;i++){
  const target=random()*area;
  let lo=0,hi=triangles.length-1;
  while(lo<hi){const mid=(lo+hi)>>1; if(triangles[mid].end<target) lo=mid+1; else hi=mid;}
  const {a,b,c,normal}=triangles[lo], r=Math.sqrt(random()), s=random();
  const v=a.clone().multiplyScalar(1-r).addScaledVector(b,r*(1-s)).addScaledVector(c,r*s);
  packed.push(Math.round(1000*(v.x-center.x)/height),Math.round(1000*(v.y-bounds.min.y)/height),
    Math.round(1000*(v.z-center.z)/height), Math.max(0,Math.min(2,Math.round(1+normal.dot(light)))));
}
await fs.writeFile(destination, JSON.stringify(packed)+'\n',{flag:'wx'});
console.log(`Sampled ${packed.length/4} points from ${triangles.length} posed triangles; normalized height is 1000 units.`);
