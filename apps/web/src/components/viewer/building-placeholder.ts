import { addFloorAssembly } from './floor-assembly.ts';
import * as THREE from 'three';
import { generateFloorOutline, pointInOutline, type FloorPlanGeometry } from '@binora/geometry';
import { outlineShape } from '../geometry/floor-surface.ts';
import type { ViewerSetting } from './courtyard.ts';

export type SceneMode = 'walk' | 'overview' | 'apartment';
export function effectiveSceneMode(requested: SceneMode, furniture: boolean): SceneMode {
  return furniture ? 'apartment' : requested;
}
/** Apartment-local heights. The building roof is independent of the selected floor. */
export function buildingDimensions(setting: ViewerSetting, roomHeight: number) {
  const ceiling = Math.max(roomHeight, 2.4);
  return {
    bottom: -setting.elevation,
    ceiling,
    roof: ceiling + Math.max(0, setting.floorsCount - setting.floorNumber) * setting.floorHeight,
  };
}
export type WingSide = 'left' | 'right' | 'front' | 'back';
/** Choose a side facing away from window walls; never rotate the apartment itself. */
export function neighbourSide(plan: FloorPlanGeometry | undefined, bounds: THREE.Box3): WingSide {
  if (!plan || bounds.isEmpty()) return 'right';
  const outline = generateFloorOutline(plan);
  if (!outline) return 'right';
  const points = new Map(plan.points.map(p => [p.id,p]));
  const scores = {left:0,right:0,front:0,back:0};
  for(const wall of plan.walls) {
    if(!wall.windows?.length) continue;
    const a=points.get(wall.startPointId)!, b=points.get(wall.endPointId)!;
    const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
    if(!len) continue;
    let nx=-dz/len,nz=dx/len;
    const mid={x:(a.x+b.x)/2,z:(a.z+b.z)/2};
    if(pointInOutline({x:mid.x+nx*0.4,z:mid.z+nz*0.4},outline)) {nx=-nx;nz=-nz;}
    // Concave plans can have window walls away from the bounding-box edge.
    const weight=wall.windows.reduce((sum,w)=>sum+w.width,0);
    scores.left+=weight*Math.max(0,-nx);
    scores.right+=weight*Math.max(0,nx);
    scores.front+=weight*Math.max(0,-nz);
    scores.back+=weight*Math.max(0,nz);
  }
  return (['right','back','left','front'] as const).reduce((best,side)=>scores[side]<scores[best]?side:best,'right' as WingSide);
}
export function addBuildingPlaceholder(scene: THREE.Scene, setting: ViewerSetting, bounds: THREE.Box3, roomHeight: number, day: boolean, plan?: FloorPlanGeometry, detailed = true) {
  const {bottom, ceiling, roof} = buildingDimensions(setting, roomHeight);
  const safeBounds=bounds.isEmpty()?new THREE.Box3(new THREE.Vector3(-2,0,-2),new THREE.Vector3(2,3,2)):bounds;
  const center=safeBounds.getCenter(new THREE.Vector3()),size=safeBounds.getSize(new THREE.Vector3());
  const outline=plan?generateFloorOutline(plan):null;
  const footprint=outline??[{x:safeBounds.min.x,z:safeBounds.min.z},{x:safeBounds.max.x,z:safeBounds.min.z},{x:safeBounds.max.x,z:safeBounds.max.z},{x:safeBounds.min.x,z:safeBounds.max.z}];
  const side=neighbourSide(plan,safeBounds);
  const horizontal=side==='left'||side==='right';
  const sign=side==='left'||side==='front'?-1:1;
  const wingWidth=horizontal?Math.max(6,size.x*0.8):Math.max(6,size.x);
  const wingDepth=horizontal?Math.max(6,size.z):Math.max(6,size.z*0.8);
  const wingX=center.x+(horizontal?sign*((size.x+wingWidth)/2+0.1):0);
  const wingZ=center.z+(!horizontal?sign*((size.z+wingDepth)/2+0.1):0);
  const wing=[{x:wingX-wingWidth/2,z:wingZ-wingDepth/2},{x:wingX+wingWidth/2,z:wingZ-wingDepth/2},{x:wingX+wingWidth/2,z:wingZ+wingDepth/2},{x:wingX-wingWidth/2,z:wingZ+wingDepth/2}];
  const group=new THREE.Group();group.name='building-placeholder';group.userData.exterior=true;group.userData.wingSide=side;
  const geometries:THREE.BufferGeometry[]=[];
  const wall=new THREE.MeshStandardMaterial({color:day?0xc5bbaa:0x746f69,roughness:1});
  const trim=new THREE.MeshStandardMaterial({color:0x666e72,roughness:1});
  const glass=new THREE.MeshStandardMaterial({color:day?0x7296a8:0x435665,roughness:0.35});
  function prism(name:string,shape:readonly {x:number;z:number}[],low:number,high:number,material:THREE.Material) {
    if(high<=low) return;
    const geometry=new THREE.ExtrudeGeometry(outlineShape(shape),{depth:high-low,bevelEnabled:false,steps:1});
    geometry.rotateX(-Math.PI/2);geometry.translate(0,low,0);geometries.push(geometry);
    const mesh=new THREE.Mesh(geometry,material);mesh.name=name;group.add(mesh);
  }
  // No bounding rectangle above/below concave window walls: follow their true footprint.
  prism('lower-storeys',footprint,bottom,-0.18,wall);
  prism('upper-storeys',footprint,ceiling+0.18,roof,wall);
  prism('building-roof',footprint,roof+0.18,roof+0.42,trim);
  prism('neighbour-section',wing,bottom,roof,wall);
  prism('neighbour-roof',wing,roof+0.18,roof+0.42,trim);
  // A narrow accent denotes the provisional stair/lift part inside the neighbour wing.
  const stairX=wingX-wingWidth/2;
  prism('stair-core',[{x:stairX,z:wingZ-1.5},{x:stairX+0.1,z:wingZ-1.5},{x:stairX+0.1,z:wingZ+1.5},{x:stairX,z:wingZ+1.5}],bottom,roof,trim);
  const box=new THREE.BoxGeometry(1,1,1);geometries.push(box);
  const transforms:THREE.Matrix4[]=[];
  if(detailed) for(const [shape,skipCurrent] of [[footprint,true],[wing,false]] as const) {
    const step=Math.max(1,Math.ceil(setting.floorsCount/60));
    for(let floor=1;floor<=setting.floorsCount;floor+=step) {
      if(skipCurrent&&floor===setting.floorNumber) continue;
      for(let edge=0;edge<shape.length;edge++) {
        const a=shape[edge]!,b=shape[(edge+1)%shape.length]!;
        const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
        if(length<2) continue;
        const columns=Math.min(8,Math.floor(length/2.5));
        let nx=dz/length,nz=-dx/length;
        if(pointInOutline({x:(a.x+b.x)/2+nx*0.1,z:(a.z+b.z)/2+nz*0.1},shape)) {nx=-nx;nz=-nz;}
        for(let col=0;col<columns && transforms.length<4000;col++) {
          const t=(col+0.5)/columns;
          const matrix=new THREE.Matrix4().makeRotationY(-Math.atan2(dz,dx));
          matrix.scale(new THREE.Vector3(Math.min(1.2,length/(columns+1)),1.3,0.06));
          matrix.setPosition(a.x+dx*t+nx*0.025,bottom+0.6+(floor-1)*setting.floorHeight+1.5,a.z+dz*t+nz*0.025);transforms.push(matrix);
        }
      }
    }
  }
  const windows=new THREE.InstancedMesh(box,glass,transforms.length);windows.name='placeholder-windows';
  transforms.forEach((matrix,i)=>windows.setMatrixAt(i,matrix));if(transforms.length)group.add(windows);
  scene.add(group);
  // The external view uses the same reserved envelope as neighbouring buildings.
  // Walking retains the open apartment storey and its actual window outline.
  const assembly = addFloorAssembly(scene, setting, day, bounds);
  const pose = setting.environment?.buildings.find(b => b.id === setting.buildingId);
  const external = new THREE.Group(); external.name = 'building-envelope'; external.userData.exterior = true;
  if (pose) {
    const height = pose.groundHeight + setting.floorsCount * pose.floorHeight;
    const envelope = new THREE.Mesh(box, wall);
    envelope.position.set(center.x, bottom + height / 2, center.z);
    envelope.scale.set(pose.width, height, pose.length);
    external.add(envelope);
    scene.add(external);
  }
  external.visible = false;
  let visible = true;
  const framingBounds=assembly?.bounds ?? new THREE.Box3().setFromObject(pose ? external : group);
  const focus = framingBounds.getCenter(new THREE.Vector3());
  const radius = framingBounds.getSize(new THREE.Vector3()).length() / 2;
  let detailsVisible = true;
  return {bounds:framingBounds, viewDirection:assembly?.viewDirection,
    setVisible(next: boolean) { visible = next; group.visible = next; external.visible = false; assembly?.setVisible(false); },
    updateDetail(camera: THREE.Camera, overview: boolean) {
      group.visible = visible && !((pose || assembly) && overview);
      assembly?.setVisible(visible && overview);
      external.visible = visible && Boolean(pose) && !assembly && overview;
      const distance = Math.max(0, camera.position.distanceTo(focus) - radius);
      detailsVisible = distance < (detailsVisible ? 220 : 190);
      windows.visible = overview && detailsVisible;
    },
    dispose(){scene.remove(group);scene.remove(external);assembly?.dispose();windows.dispose();geometries.forEach(g=>g.dispose());wall.dispose();trim.dispose();glass.dispose();}};
}
/** Cover the actual footprint, including rooms, rather than its bounding rectangle. */
export function addApartmentCeiling(scene:THREE.Scene,plan:FloorPlanGeometry,height:number,color:THREE.Color) {
  const outline=generateFloorOutline(plan);
  if(!outline) return Object.assign(()=>{}, {setVisible(visible: boolean) { void visible; }});
  const geometry=new THREE.ShapeGeometry(outlineShape(outline));
  geometry.rotateX(-Math.PI/2);geometry.translate(0,height+0.02,0);
  const material=new THREE.MeshStandardMaterial({color,side:THREE.DoubleSide,roughness:1});
  const mesh=new THREE.Mesh(geometry,material);mesh.name='apartment-ceiling';scene.add(mesh);
  return Object.assign(()=>{scene.remove(mesh);geometry.dispose();material.dispose();}, {setVisible(visible: boolean) { mesh.visible = visible; }});
}
