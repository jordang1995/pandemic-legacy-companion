// Geometry shared by the diagram and the layout regression tests.
export type Point={x:number;y:number};
export type Segment=readonly [Point,Point];
export type Box={left:number;right:number;top:number;bottom:number};

export function labelBox(p:Point,width:number,height:number,padding=0):Box{
  return {left:p.x-width/2-padding,right:p.x+width/2+padding,top:p.y-height/2-padding,bottom:p.y+height/2+padding};
}
export function boxesOverlap(a:Box,b:Box):boolean{
  return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
}
export function segmentHitsBox([a,b]:Segment,box:Box):boolean{
  let lo=0,hi=1;
  for(const [start,delta,min,max] of [[a.x,b.x-a.x,box.left,box.right],[a.y,b.y-a.y,box.top,box.bottom]]){
    if(Math.abs(delta)<1e-9){if(start<min||start>max)return false;continue;}
    const t1=(min-start)/delta,t2=(max-start)/delta;
    lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2));
    if(lo>hi)return false;
  }
  return true;
}
export function polylinePath(points:readonly Point[]):string{
  return points.map((p,i)=>`${i?"L":"M"} ${p.x} ${p.y}`).join(" ");
}
function clear(a:Point,b:Point,obstacles:readonly Box[]):boolean{
  return !obstacles.some(box=>segmentHitsBox([a,b],box));
}

// Callout leaders take the shortest visible path around other labels.
// Direct leaders are used whenever possible; bends are only introduced
// when a straight leader would run beneath another city's callout.
export function routeLeader(start:Point,end:Point,obstacles:readonly Box[]):Point[]{
  if(clear(start,end,obstacles))return [start,end];
  const points=[start,end,...obstacles.flatMap(b=>[
    {x:b.left-1,y:b.top-1},{x:b.right+1,y:b.top-1},
    {x:b.left-1,y:b.bottom+1},{x:b.right+1,y:b.bottom+1},
  ])];
  const distance=points.map(()=>Infinity),previous=points.map(()=>-1),visited=points.map(()=>false);
  distance[0]=0;
  for(let i=0;i<points.length;i++){
    let u=-1;
    for(let j=0;j<points.length;j++)if(!visited[j]&&(u<0||distance[j]<distance[u]))u=j;
    if(u<0||!Number.isFinite(distance[u]))break;
    if(u===1){
      const route:Point[]=[];
      for(let j=1;j>=0;j=previous[j])route.push(points[j]);
      return route.reverse();
    }
    visited[u]=true;
    for(let v=0;v<points.length;v++){
      if(visited[v])continue;
      const d=distance[u]+Math.hypot(points[u].x-points[v].x,points[u].y-points[v].y);
      if(d<distance[v]&&clear(points[u],points[v],obstacles)){distance[v]=d;previous[v]=u;}
    }
  }
  // An arbitrary custom layout may enclose an endpoint. Keep its
  // annotation usable rather than silently omitting the leader.
  return [start,end];
}
