// Geographic location and label placement are deliberately independent.
// Cities anchor at approximate real coordinates on a consistent projection;
// only their label positions move to provide room for names and live state.
import type {City} from "./engine";
import {cityNameKey,type CityConnection} from "./connections";
import {MAP_WIDTH,MAP_HEIGHT,MAP_SCALE,MAP_LEFT,MAP_TOP,MAP_NORTH} from "./worldOutline";
export {MAP_WIDTH,MAP_HEIGHT} from "./worldOutline";

import {boxesOverlap,labelBox,segmentHitsBox,routeLeader,polylinePath,type Point,type Segment} from "./graphLabelGeometry";
export type {Point} from "./graphLabelGeometry";
export const NODE_WIDTH=122;
export const NODE_HEIGHT=82;
export const ROUTE_CLEARANCE=8;
// Approximate longitude, latitude, and separate label center.
const locations:readonly [string,number,number,number,number][]=[
  ["San Francisco",-122.4,37.8,265,270],
  ["Chicago",-87.6,41.9,585,240],
  ["Montreal",-73.6,45.5,725,210],
  ["New York",-74,40.7,855,220],
  ["Washington",-77,38.9,895,350],
  ["Atlanta",-84.4,33.7,655,120],
  ["Miami",-80.2,25.8,765,390],
  ["Los Angeles",-118.2,34.1,435,260],
  ["Mexico City",-99.1,19.4,505,510],
  ["Bogota",-74.1,4.7,785,480],
  ["Lima",-77,-12,635,700],
  ["Santiago",-70.7,-33.5,705,840],
  ["Buenos Aires",-58.4,-34.6,835,850],
  ["São Paulo",-46.6,-23.6,975,760],
  ["London",-0.1,51.5,1115,100],
  ["Madrid",-3.7,40.4,1035,360],
  ["Paris",2.35,48.9,1075,190],
  ["Essen",7,51.5,1245,60],
  ["Milan",9.19,45.5,1265,150],
  ["St Petersburg",30.3,59.9,1395,120],
  ["Moscow",37.6,55.8,1525,90],
  ["Istanbul",29,41,1325,420],
  ["Algiers",3.1,36.8,1195,430],
  ["Cairo",31.2,30,1485,460],
  ["Lagos",3.4,6.5,1105,690],
  ["Khartoum",32.5,15.6,1475,550],
  ["Kinshasa",15.3,-4.3,1235,650],
  ["Johannesburg",28,-26.2,1385,790],
  ["Baghdad",44.4,33.3,1535,180],
  ["Tehran",51.4,35.7,1665,140],
  ["Riyadh",46.7,24.7,1615,290],
  ["Karachi",67,24.9,1615,500],
  ["Mumbai",72.9,19.1,1545,640],
  ["Delhi",77.2,28.6,1745,230],
  ["Kolkata",88.4,22.6,1755,320],
  ["Chennai",80.3,13.1,1675,710],
  ["Beijing",116.4,39.9,1885,270],
  ["Seoul",127,37.6,2165,170],
  ["Shanghai",121.5,31.2,1945,80],
  ["Tokyo",139.7,35.7,2175,280],
  ["Osaka",135.5,34.7,2245,490],
  ["Taipei",121.6,25,2035,170],
  ["Hong Kong",114.2,22.3,1885,360],
  ["Bangkok",100.5,13.8,1695,620],
  ["Ho Chi Minh City",106.7,10.8,1825,660],
  ["Manila",121,14.6,2115,510],
  ["Jakarta",106.8,-6.2,1955,740],
  ["Sydney",151.2,-33.9,2185,840],
];
export function projectCity(longitude:number,latitude:number):Point{
  return {x:MAP_LEFT+(longitude+180)*MAP_SCALE,y:MAP_TOP+(MAP_NORTH-latitude)*MAP_SCALE};
}
const positions=new Map(locations.map(([name,longitude,latitude,x,y])=>
  [cityNameKey(name),{anchor:projectCity(longitude,latitude),label:{x,y}}]));

export type GraphLayout={width:number;height:number;points:Map<string,Point>;anchors:Map<string,Point>;hasGeography:boolean};
export function boardGraphLayout(cities:readonly City[],connections?:readonly CityConnection[]):GraphLayout{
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
  const layout={width,height,points,anchors,hasGeography:anchored};
  // Standard positions are prearranged for the default graph. If an edited
  // connection passes through one, find a clear nearby alternative.
  const edges=graphEdges(layout,connections);
  const segments=edges.flatMap(edge=>edge.segments);
  const terminals=edges.flatMap(edge=>edge.wrap?.ends??[]);
  const blocked=(point:Point,id:string)=>{
    const box=labelBox(point,NODE_WIDTH,NODE_HEIGHT,ROUTE_CLEARANCE);
    if(box.left<0||box.right>width||box.top<0||box.bottom>height)return true;
    if(segments.some(segment=>segmentHitsBox(segment,box)))return true;
    if([...anchors.values(),...terminals].some(p=>segmentHitsBox([p,p],labelBox(point,NODE_WIDTH,NODE_HEIGHT,ROUTE_CLEARANCE+10))))return true;
    return [...points].some(([other,p])=>other!==id&&boxesOverlap(labelBox(point,NODE_WIDTH,NODE_HEIGHT,3),labelBox(p,NODE_WIDTH,NODE_HEIGHT,3)));
  };
  for(const id of anchors.keys()){
    const preferred=points.get(id)!;
    if(!blocked(preferred,id))continue;
    // Prefer a nearby position, but allow the wider map if the usual
    // neighborhood is congested. Custom grid rows remain separate.
    const candidates:Point[]=[];
    for(let y=NODE_HEIGHT/2+10;y<MAP_HEIGHT-NODE_HEIGHT/2-8;y+=12){
      for(let x=NODE_WIDTH/2+10;x<MAP_WIDTH-NODE_WIDTH/2-8;x+=12)candidates.push({x,y});
    }
    candidates.sort((a,b)=>Math.hypot(a.x-preferred.x,a.y-preferred.y)-Math.hypot(b.x-preferred.x,b.y-preferred.y));
    const clear=candidates.find(p=>!blocked(p,id));
    if(clear)points.set(id,clear);
  }
  return layout;
}

export type GraphEdge={id:string;from:string;to:string;path:string;segments:Segment[];long:boolean;wrap?:{label:string;ends:[Point,Point]}};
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
    let segments:Segment[]=[[a,b]];
    let path=polylinePath([a,b]);
    let wrap:GraphEdge["wrap"];
    if(long){
      // Interpolate the same crossing latitude on both sides of the map.
      const span=period-(right.x-left.x);
      const y=left.y+(right.y-left.y)*(left.x-MAP_LEFT)/span;
      const l={x:19,y},r={x:layout.width-19,y};
      segments=[[left,l],[right,r]];
      path=segments.map(polylinePath).join(" ");
      const i=wrapIndex++;
      wrap={label:i<26?String.fromCharCode(65+i):String(i+1),ends:[l,r]};
    }
    return [{id:JSON.stringify([from,to]),from,to,path,segments,long,wrap}];
  });
}

export function graphLeaders(layout:GraphLayout):Map<string,Point[]>{
  const leaders=new Map<string,Point[]>();
  for(const [id,anchor] of layout.anchors){
    const label=layout.points.get(id);
    if(!label)continue;
    const obstacles=[...layout.points].filter(([other])=>other!==id)
      .map(([,p])=>labelBox(p,NODE_WIDTH,NODE_HEIGHT,5));
    leaders.set(id,routeLeader(anchor,label,obstacles));
  }
  return leaders;
}
