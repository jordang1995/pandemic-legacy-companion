import {describe,it,expect} from "vitest";
import {configurationFromGame} from "./configuration";
import {boardGraphLayout,graphEdges,NODE_WIDTH,NODE_HEIGHT} from "./boardGraphLayout";
import type {City} from "./engine";
describe("live board graph schematic",()=>{
  it("lays out the entire existing catalogue without overlapping city cards and draws each recorded link",()=>{
    const config=configurationFromGame(),layout=boardGraphLayout(config.cities);
    expect(layout.points.size).toBe(config.cities.length);
    const points=[...layout.points.values()];
    for(const [i,a] of points.entries()){
      expect(a.x-NODE_WIDTH/2).toBeGreaterThanOrEqual(0);
      expect(a.x+NODE_WIDTH/2).toBeLessThanOrEqual(layout.width);
      expect(a.y-NODE_HEIGHT/2).toBeGreaterThanOrEqual(0);
      expect(a.y+NODE_HEIGHT/2).toBeLessThanOrEqual(layout.height);
      for(const b of points.slice(i+1))expect(Math.abs(a.x-b.x)>=NODE_WIDTH||Math.abs(a.y-b.y)>=NODE_HEIGHT,`Overlapping points ${JSON.stringify([a,b])}`).toBe(true);
    }
    const edges=graphEdges(layout,config.connections);
    expect(edges.map(e=>[e.from,e.to])).toEqual(config.connections);
    expect(edges.some(e=>e.long)).toBe(true);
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
  });
});
