import { generateWallSegments, generateWallJunctions, generateWindowParts, snapRoomVertex, pointInOutline, type FloorPlanGeometry, type RoomVertex } from "@binora/geometry";

/** Follow small inward changes of wall faces between snapped corners. */
export function followRoomWallEdges(plan: FloorPlanGeometry, outline: readonly RoomVertex[], maxDeviation: number): RoomVertex[] {
  const {rooms: _rooms, ...core} = plan;
  void _rooms;
  const footprint = (b: ReturnType<typeof generateWallSegments>[number]) =>
    [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,z])=>({
      x:b.position[0]+x!*b.size[0]/2*Math.cos(b.rotationY)+z!*b.size[2]/2*Math.sin(b.rotationY),
      z:b.position[2]-x!*b.size[0]/2*Math.sin(b.rotationY)+z!*b.size[2]/2*Math.cos(b.rotationY),
    }));
  const corners = [
    ...generateWallSegments(core).filter(b=>b.position[1]-b.size[1]/2<1e-7).flatMap(footprint),
    ...generateWallJunctions(core).flatMap(j=>j.outline),
    ...generateWindowParts(core).glass.flatMap(footprint),
  ];
  const sign = Math.sign(outline.reduce((s,a,i)=>{const b=outline[(i+1)%outline.length]!;return s+a.x*b.z-b.x*a.z;},0));
  const edgeDistance = (p: {x:number;z:number}, a: RoomVertex, b: RoomVertex) => {
    const dx=b.x-a.x,dz=b.z-a.z,length2=dx*dx+dz*dz;
    const t=length2 ? Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/length2)) : 0;
    return Math.hypot(p.x-a.x-dx*t,p.z-a.z-dz*t);
  };
  const result: RoomVertex[]=[];
  for(let i=0;i<outline.length;i++) {
    const a=outline[i]!,b=outline[(i+1)%outline.length]!;
    result.push(a);
    if(!a.anchors?.length || !b.anchors?.length) continue;
    const length=Math.hypot(b.x-a.x,b.z-a.z);
    if(length<1e-6) continue;
    const ux=(b.x-a.x)/length, uz=(b.z-a.z)/length;
    const samples=corners.map(p=>({p,t:(p.x-a.x)*ux+(p.z-a.z)*uz,d:sign*(ux*(p.z-a.z)-uz*(p.x-a.x))}))
      .filter(v=>v.t>1e-6 && v.t<length-1e-6 && v.d>1e-7 && v.d<=maxDeviation && pointInOutline(v.p,outline)
        && !outline.some((other,j)=>j!==i && edgeDistance(v.p,other,outline[(j+1)%outline.length]!) < edgeDistance(v.p,a,b)-1e-8))
      .sort((a,b)=>a.t-b.t || b.d-a.d)
      .filter((v,i,list)=>i===0 || v.t-list[i-1]!.t>1e-7);
    const chain=[{p:a,t:0,d:0}];
    for(const v of [...samples,{p:b,t:length,d:0}]) {
      while(chain.length>=2) {
        const p=chain[chain.length-2]!,q=chain[chain.length-1]!;
        if((q.t-p.t)*(v.d-q.d)-(q.d-p.d)*(v.t-q.t)<-1e-10) break;
        chain.pop();
      }
      chain.push(v);
    }
    result.push(...chain.slice(1,-1).map(v=>snapRoomVertex(core,v.p,1e-6)));
  }
  return result;
}
