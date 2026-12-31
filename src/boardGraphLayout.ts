// Original schematic coordinates for the companion's existing city catalogue.
// These are not coordinates from the third-party diagram or commercial board.
// Connection topology always comes from the current game's recorded graph.
import type {City} from "./engine";
import {cityNameKey,type CityConnection} from "./connections";

export type Point={x:number;y:number};
export const NODE_WIDTH=142;
export const NODE_HEIGHT=78;
const WIDTH=1880,HEIGHT=960;
const positions:Record<string,Point>=Object.fromEntries([
  ["San Francisco",110,185],["Chicago",275,140],["Montreal",440,100],["New York",590,190],
  ["Washington",440,245],["Atlanta",275,280],["Miami",440,375],["Los Angeles",110,320],
  ["Mexico City",110,455],["Bogota",280,510],["Lima",110,635],["Santiago",110,800],
  ["Buenos Aires",300,850],["São Paulo",460,700],
  ["London",740,100],["Madrid",615,315],["Paris",775,240],["Essen",900,100],
  ["Milan",935,255],["St Petersburg",1060,100],["Moscow",1210,100],["Istanbul",1090,245],
  ["Algiers",760,395],["Cairo",1000,385],["Lagos",650,555],["Khartoum",1000,545],
  ["Kinshasa",815,665],["Johannesburg",815,850],
  ["Baghdad",1170,390],["Tehran",1330,230],["Riyadh",1160,545],["Karachi",1320,410],
  ["Mumbai",1320,565],["Delhi",1480,320],["Kolkata",1480,455],["Chennai",1320,715],
  ["Beijing",1480,125],["Seoul",1640,105],["Shanghai",1640,260],["Tokyo",1800,100],
  ["Osaka",1800,250],["Taipei",1800,400],["Hong Kong",1640,410],["Bangkok",1480,570],
  ["Ho Chi Minh City",1640,570],["Manila",1800,560],["Jakarta",1530,785],["Sydney",1790,860],
].map(([name,x,y])=>[cityNameKey(String(name)),{x:Number(x),y:Number(y)}]));

export type GraphLayout={width:number;height:number;points:Map<string,Point>};
export function boardGraphLayout(cities:readonly City[]):GraphLayout{
  const points=new Map<string,Point>(),occupied=new Set<string>();
  // Unknown cities get their own grid rather than being assigned another
  // city's coordinates. A fully custom catalogue uses a compact grid.
  const custom:City[]=[];
  for(const city of cities){
    const key=cityNameKey(city.name),point=Object.hasOwn(positions,key)?positions[key]:undefined;
    if(point&&!occupied.has(key)){points.set(city.id,point);occupied.add(key);}
    else custom.push(city);
  }
  const anchored=points.size>0;
  const columns=anchored?11:Math.max(1,Math.min(8,Math.ceil(Math.sqrt(custom.length))));
  const width=anchored?WIDTH:Math.max(320,columns*166+40);
  const startY=anchored?HEIGHT+70:65;
  custom.forEach((city,i)=>points.set(city.id,{x:90+(i%columns)*166,y:startY+Math.floor(i/columns)*105}));
  const height=custom.length?startY+Math.floor((custom.length-1)/columns)*105+65:anchored?HEIGHT:150;
  return {width,height,points};
}

export type GraphEdge={id:string;from:string;to:string;path:string;long:boolean};
export function graphEdges(layout:GraphLayout,connections:readonly CityConnection[]|undefined):GraphEdge[]{
  let topLane=0,bottomLane=0;
  return (connections??[]).flatMap(([from,to])=>{
    const a=layout.points.get(from),b=layout.points.get(to);
    if(!a||!b)return [];
    const left=a.x<b.x?a:b,right=a.x<b.x?b:a;
    const long=Math.abs(a.x-b.x)>layout.width*.7;
    let path=`M ${a.x} ${a.y} L ${b.x} ${b.y}`;
    if(long){
      // Route the longest cross-map connections around the drawing, not
      // through continental clusters. They remain the same recorded edges.
      const upper=(a.y+b.y)/2<layout.height/2;
      const lane=upper?22+topLane++*17:layout.height-22-bottomLane++*17;
      const out=left.x-48,inset=right.x+48;
      path=`M ${left.x} ${left.y} Q ${out} ${left.y} ${out} ${lane} L ${inset} ${lane} Q ${inset} ${right.y} ${right.x} ${right.y}`;
    }
    return [{id:JSON.stringify([from,to]),from,to,path,long}];
  });
}
