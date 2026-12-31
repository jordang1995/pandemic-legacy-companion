// A schematic geographical network: each city is one named stop.
// Positions are independently arranged for legibility, not exact locations
// or coordinates copied from a commercial board.
import type {City} from "./engine";
import {cityNameKey,type CityConnection} from "./connections";
import {MAP_WIDTH,MAP_HEIGHT} from "./worldOutline";
import {labelBox,routeAroundBoxes,polylinePath,type Point,type Segment} from "./graphLabelGeometry";
export {MAP_WIDTH,MAP_HEIGHT} from "./worldOutline";
export type {Point} from "./graphLabelGeometry";

export const NODE_WIDTH=144;
export const NODE_HEIGHT=62;
export const ROUTE_CLEARANCE=7;
const locations:readonly [string,number,number,number][]=[
  ["San Francisco",-122.4,345,315],["Chicago",-87.6,570,265],["Montreal",-73.6,740,205],
  ["New York",-74,860,290],["Washington",-77,770,375],["Atlanta",-84.4,565,375],
  ["Miami",-80.2,690,460],["Los Angeles",-118.2,355,400],["Mexico City",-99.1,480,490],
  ["Bogota",-74.1,680,565],["Lima",-77,645,680],["Santiago",-70.7,695,805],
  ["Buenos Aires",-58.4,865,870],["São Paulo",-46.6,915,735],
  ["London",-0.1,1095,190],["Madrid",-3.7,1080,355],["Paris",2.35,1240,280],
  ["Essen",7,1290,170],["Milan",9.19,1340,365],["St Petersburg",30.3,1450,85],
  ["Moscow",37.6,1545,175],["Istanbul",29,1510,315],["Algiers",3.1,1175,440],
  ["Cairo",31.2,1420,455],["Lagos",3.4,1185,565],["Khartoum",32.5,1405,565],
  ["Kinshasa",15.3,1275,670],["Johannesburg",28,1380,810],
  ["Baghdad",44.4,1610,415],["Tehran",51.4,1680,300],["Riyadh",46.7,1565,545],
  ["Karachi",67,1780,450],["Mumbai",72.9,1740,575],["Delhi",77.2,1840,345],
  ["Kolkata",88.4,1940,430],["Chennai",80.3,1850,675],
  ["Beijing",116.4,1940,225],["Seoul",127,2130,150],["Shanghai",121.5,2110,300],
  ["Tokyo",139.7,2280,245],["Osaka",135.5,2290,345],["Taipei",121.6,2275,450],
  ["Hong Kong",114.2,2110,415],["Bangkok",100.5,1965,540],["Ho Chi Minh City",106.7,2130,560],
  ["Manila",121,2290,570],["Jakarta",106.8,2035,735],["Sydney",151.2,2210,850],
];
const positions=new Map(locations.map(([name,longitude,x,y])=>[cityNameKey(name),{longitude,point:{x,y}}]));

export type GraphLayout={width:number;height:number;points:Map<string,Point>;longitudeById:Map<string,number>;hasGeography:boolean};
export function boardGraphLayout(cities:readonly City[]):GraphLayout{
  const points=new Map<string,Point>(),longitudeById=new Map<string,number>(),occupied=new Set<string>();
  const custom:City[]=[];
  for(const city of cities){
    const key=cityNameKey(city.name),position=positions.get(key);
    if(position&&!occupied.has(key)){
      points.set(city.id,position.point);longitudeById.set(city.id,position.longitude);occupied.add(key);
    }else custom.push(city);
  }
  const hasGeography=longitudeById.size>0;
  const columns=hasGeography?13:Math.max(1,Math.min(8,Math.ceil(Math.sqrt(custom.length))));
  const width=hasGeography?MAP_WIDTH:Math.max(320,columns*180+40);
  const startY=hasGeography?MAP_HEIGHT+70:65;
  custom.forEach((city,i)=>points.set(city.id,{x:100+(i%columns)*180,y:startY+Math.floor(i/columns)*110}));
  const height=custom.length?startY+Math.floor((custom.length-1)/columns)*110+65:hasGeography?MAP_HEIGHT:150;
  return {width,height,points,longitudeById,hasGeography};
}

export type GraphEdge={id:string;from:string;to:string;path:string;segments:Segment[];long:boolean;wrap?:{label:string;ends:[Point,Point]}};

// End routes at a city's boundary, not at its name or a detached dot.
// Slightly inset the endpoint into the opaque border to avoid gaps at
// rounded corners; no part of the text or status area is crossed.
function port(center:Point,toward:Point):Point{
  const dx=toward.x-center.x,dy=toward.y-center.y;
  const t=Math.min((NODE_WIDTH/2-3)/Math.abs(dx),(NODE_HEIGHT/2-3)/Math.abs(dy));
  return {x:center.x+dx*t,y:center.y+dy*t};
}
export function graphEdges(layout:GraphLayout,connections:readonly CityConnection[]|undefined):GraphEdge[]{
  const links=(connections??[]).flatMap(([from,to])=>{
    const a=layout.points.get(from),b=layout.points.get(to);
    if(!a||!b)return [];
    const left=a.x<b.x?a:b,right=a.x<b.x?b:a;
    const lonA=layout.longitudeById.get(from),lonB=layout.longitudeById.get(to);
    const long=lonA!==undefined&&lonB!==undefined&&Math.abs(lonA-lonB)>180;
    return [{from,to,a,b,left,right,long}];
  });
  // Space matched terminals along the map edges. The wrap relation is
  // independent of city displacement and shared by both sides.
  const terminals=new Map<number,{label:string;ends:[Point,Point]}>();
  const usedY:number[]=[];
  links.forEach((link,i)=>{
    if(!link.long)return;
    const desired=(link.left.y+link.right.y)/2;
    const ys=Array.from({length:Math.floor((MAP_HEIGHT-60)/44)+1},(_,j)=>30+j*44);
    ys.sort((a,b)=>Math.abs(a-desired)-Math.abs(b-desired)||a-b);
    const y=ys.find(y=>usedY.every(other=>Math.abs(other-y)>=44))??desired;
    const n=usedY.length;usedY.push(y);
    terminals.set(i,{label:n<26?String.fromCharCode(65+n):String(n+1),ends:[{x:20,y},{x:layout.width-20,y}]});
  });
  return links.map(({from,to,a,b,left,right,long},i)=>{
    const obstacles=[...layout.points].filter(([id])=>id!==from&&id!==to)
      .map(([,p])=>labelBox(p,NODE_WIDTH,NODE_HEIGHT,ROUTE_CLEARANCE));
    for(const [j,wrap] of terminals)if(j!==i)for(const p of wrap.ends)obstacles.push(labelBox(p,34,34,ROUTE_CLEARANCE));
    const route=(start:Point,end:Point,cityEnd:boolean)=>{
      const points=routeAroundBoxes(start,end,obstacles);
      points[0]=port(start,points[1]);
      if(cityEnd)points[points.length-1]=port(end,points[points.length-2]);
      return points;
    };
    const wrap=terminals.get(i);
    const paths=wrap?[route(left,wrap.ends[0],false),route(right,wrap.ends[1],false)]:[route(a,b,true)];
    const segments:Segment[]=paths.flatMap(path=>path.slice(1).map((p,j)=>[path[j],p] as Segment));
    return {id:JSON.stringify([from,to]),from,to,path:paths.map(polylinePath).join(" "),segments,long,wrap};
  });
}
