import {describe,it,expect} from "vitest";
import {configurationFromGame} from "./configuration";
import {boardGraphLayout,graphEdges,NODE_WIDTH,NODE_HEIGHT,ROUTE_CLEARANCE} from "./boardGraphLayout";
import {labelBox,boxesOverlap,segmentHitsBox} from "./graphLabelGeometry";
import type {City} from "./engine";
describe("schematic board graph",()=>{
  it("uses one readable stop per known city, with stable positions and all recorded links",()=>{
    const config=configurationFromGame(),layout=boardGraphLayout(config.cities);
    expect(layout.points.size).toBe(48);
    expect(layout.longitudeById.size).toBe(48);
    expect(layout.hasGeography).toBe(true);
    const points=[...layout.points.values()];
    for(const [i,p] of points.entries()){
      const box=labelBox(p,NODE_WIDTH,NODE_HEIGHT,ROUTE_CLEARANCE);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(layout.width);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(layout.height);
      for(const q of points.slice(i+1))expect(boxesOverlap(box,labelBox(q,NODE_WIDTH,NODE_HEIGHT,ROUTE_CLEARANCE)),`Overlapping stops ${JSON.stringify([p,q])}`).toBe(false);
    }
    const edges=graphEdges(layout,config.connections);
    expect(edges.map(e=>[e.from,e.to])).toEqual(config.connections);
    expect(edges).toHaveLength(93);
    const wrapping=edges.filter(e=>e.long);
    expect(wrapping).toHaveLength(3);
    expect(new Set(wrapping.map(e=>e.wrap?.label)).size).toBe(wrapping.length);
    for(const e of wrapping){
      expect(e.wrap?.ends.map(p=>p.x)).toEqual([20,layout.width-20]);
      expect(e.path.match(/M /g)).toHaveLength(2);
      expect(e.wrap?.ends[0].y).toBe(e.wrap?.ends[1].y);
    }
    expect(edges.filter(e=>!e.long).every(e=>!e.wrap)).toBe(true);
  });
  it("routes every standard connection around unrelated stops and ends at the named stop",()=>{
    const config=configurationFromGame(),layout=boardGraphLayout(config.cities);
    const edges=graphEdges(layout,config.connections);
    for(const e of edges){
      for(const [id,p] of layout.points){
        if(id===e.from||id===e.to)continue;
        for(const segment of e.segments)expect(segmentHitsBox(segment,labelBox(p,NODE_WIDTH,NODE_HEIGHT,ROUTE_CLEARANCE)),`Route ${e.id} through ${id}`).toBe(false);
      }
      for(const id of [e.from,e.to]){
        const p=layout.points.get(id)!;
        // One end of the route must meet the exterior border, not the center.
        expect(e.segments.flat().some(q=>Math.abs(Math.max(Math.abs(q.x-p.x)/(NODE_WIDTH/2-3),Math.abs(q.y-p.y)/(NODE_HEIGHT/2-3))-1)<1e-6)).toBe(true);
      }
    }
  });
  it("uses stable names with new ids and lays out custom cities without inventing links",()=>{
    const cities:City[]=[{id:"a",name:"Atlanta",color:"Blue"},{id:"b",name:"Custom location",color:"Red"},{id:"c",name:"Second place",color:"Yellow"}];
    const layout=boardGraphLayout(cities),reordered=boardGraphLayout([...cities].reverse());
    expect(layout.points.get("a")).toEqual(reordered.points.get("a"));
    expect(layout.points.get("b")!.y).toBeGreaterThan(layout.points.get("a")!.y);
    expect(graphEdges(layout,[])).toEqual([]);
    expect(graphEdges(layout,[["b","c"]]).map(e=>[e.from,e.to])).toEqual([["b","c"]]);
    const custom=boardGraphLayout(cities.slice(1));
    expect(custom.width).toBeLessThan(layout.width);
    expect(custom.hasGeography).toBe(false);
    expect(custom.longitudeById.size).toBe(0);
  });
});
