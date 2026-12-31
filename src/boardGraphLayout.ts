// Geographic location and label placement are deliberately independent.
// Cities anchor at approximate real coordinates on a consistent projection;
// only their label positions move to provide room for names and live state.
import type {City} from "./engine";
import {cityNameKey,type CityConnection} from "./connections";
import {MAP_WIDTH,MAP_HEIGHT,MAP_SCALE,MAP_LEFT,MAP_TOP,MAP_NORTH} from "./worldOutline";
export {MAP_WIDTH,MAP_HEIGHT} from "./worldOutline";

export type Point={x:number;y:number};
export const NODE_WIDTH=122;
export const NODE_HEIGHT=82;
// Approximate longitude, latitude, and separate label center.
const locations:readonly [string,number,number,number,number][]=[
  ["San Francisco",-122.4,37.8,400,272],
  ["Chicago",-87.6,41.9,610,240],
  ["Montreal",-73.6,45.5,780,134],
  ["New York",-74,40.7,790,306],
  ["Washington",-77,38.9,740,220],
  ["Atlanta",-84.4,33.7,610,392],
  ["Miami",-80.2,25.8,750,398],
  ["Los Angeles",-118.2,34.1,430,392],
  ["Mexico City",-99.1,19.4,560,488],
  ["Bogota",-74.1,4.7,720,484],
  ["Lima",-77,-12,700,600],
  ["Santiago",-70.7,-33.5,740,736],
  ["Buenos Aires",-58.4,-34.6,820,838],
  ["São Paulo",-46.6,-23.6,900,670],
  ["London",-0.1,51.5,1130,154],
  ["Madrid",-3.7,40.4,1150,352],
  ["Paris",2.35,48.9,1120,250],
  ["Essen",7,51.5,1260,184],
  ["Milan",9.19,45.5,1290,322],
  ["St Petersburg",30.3,59.9,1390,128],
  ["Moscow",37.6,55.8,1520,164],
  ["Istanbul",29,41,1420,250],
  ["Algiers",3.1,36.8,1220,438],
  ["Cairo",31.2,30,1390,418],
  ["Lagos",3.4,6.5,1150,524],
  ["Khartoum",32.5,15.6,1390,514],
  ["Kinshasa",15.3,-4.3,1300,640],
  ["Johannesburg",28,-26.2,1380,782],
  ["Baghdad",44.4,33.3,1570,398],
  ["Tehran",51.4,35.7,1650,190],
  ["Riyadh",46.7,24.7,1520,494],
  ["Karachi",67,24.9,1650,306],
  ["Mumbai",72.9,19.1,1650,494],
  ["Delhi",77.2,28.6,1780,230],
  ["Kolkata",88.4,22.6,1790,366],
  ["Chennai",80.3,13.1,1690,630],
  ["Beijing",116.4,39.9,1910,260],
  ["Seoul",127,37.6,2060,164],
  ["Shanghai",121.5,31.2,2040,250],
  ["Tokyo",139.7,35.7,2180,300],
  ["Osaka",135.5,34.7,2090,392],
  ["Taipei",121.6,25,2090,478],
  ["Hong Kong",114.2,22.3,1950,544],
  ["Bangkok",100.5,13.8,1800,524],
  ["Ho Chi Minh City",106.7,10.8,1820,650],
  ["Manila",121,14.6,2090,590],
  ["Jakarta",106.8,-6.2,1960,636],
  ["Sydney",151.2,-33.9,2180,736],
];
export function projectCity(longitude:number,latitude:number):Point{
  return {x:MAP_LEFT+(longitude+180)*MAP_SCALE,y:MAP_TOP+(MAP_NORTH-latitude)*MAP_SCALE};
}
const positions=new Map(locations.map(([name,longitude,latitude,x,y])=>
  [cityNameKey(name),{anchor:projectCity(longitude,latitude),label:{x,y}}]));

export type GraphLayout={width:number;height:number;points:Map<string,Point>;anchors:Map<string,Point>;hasGeography:boolean};
export function boardGraphLayout(cities:readonly City[]):GraphLayout{
  const points=new Map<string,Point>(),anchors=new Map<string,Point>(),occupied=new Set<string>();
  // Unknown cities stay in a separate grid rather than acquiring invented coordinates.
  const custom:City[]=[];
  for(const city of cities){
    const key=cityNameKey(city.name),position=positions.get(key);
    if(position&&!occupied.has(key)){
      points.set(city.id,position.label);
      anchors.set(city.id,position.anchor);
      occupied.add(key);
    }else custom.push(city);
  }
  const anchored=anchors.size>0;
  const columns=anchored?14:Math.max(1,Math.min(8,Math.ceil(Math.sqrt(custom.length))));
  const width=anchored?MAP_WIDTH:Math.max(320,columns*166+40);
  const startY=anchored?MAP_HEIGHT+70:65;
  custom.forEach((city,i)=>points.set(city.id,{x:90+(i%columns)*166,y:startY+Math.floor(i/columns)*120}));
  const height=custom.length?startY+Math.floor((custom.length-1)/columns)*120+65:anchored?MAP_HEIGHT:150;
  return {width,height,points,anchors,hasGeography:anchored};
}

export type GraphEdge={id:string;from:string;to:string;path:string;long:boolean;wrap?:{label:string;ends:[Point,Point]}};
export function graphEdges(layout:GraphLayout,connections:readonly CityConnection[]|undefined):GraphEdge[]{
  let wrapIndex=0;
  const period=360*MAP_SCALE;
  // Only geographic links can cross the antimeridian. Custom grid links
  // are always ordinary diagram edges, regardless of their pixel length.
  return (connections??[]).flatMap(([from,to])=>{
    const a=layout.anchors.get(from)??layout.points.get(from),b=layout.anchors.get(to)??layout.points.get(to);
    if(!a||!b)return [];
    const left=a.x<b.x?a:b,right=a.x<b.x?b:a;
    const long=layout.anchors.has(from)&&layout.anchors.has(to)&&right.x-left.x>period/2;
    let path=`M ${a.x} ${a.y} L ${b.x} ${b.y}`;
    let wrap:GraphEdge["wrap"];
    if(long){
      // Interpolate the same crossing latitude on both sides of the map.
      const span=period-(right.x-left.x);
      const y=left.y+(right.y-left.y)*(left.x-MAP_LEFT)/span;
      const l={x:19,y},r={x:layout.width-19,y};
      path=`M ${left.x} ${left.y} L ${l.x} ${l.y} M ${right.x} ${right.y} L ${r.x} ${r.y}`;
      const i=wrapIndex++;
      wrap={label:i<26?String.fromCharCode(65+i):String(i+1),ends:[l,r]};
    }
    return [{id:JSON.stringify([from,to]),from,to,path,long,wrap}];
  });
}
