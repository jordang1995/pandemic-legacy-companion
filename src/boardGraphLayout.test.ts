import {describe,it,expect} from "vitest";
import {configurationFromGame} from "./configuration";
import {boardGraphLayout,graphEdges,projectCity,NODE_WIDTH,NODE_HEIGHT} from "./boardGraphLayout";
import type {City} from "./engine";
describe("geographic board graph",()=>{
  it("lays out the entire existing catalogue without overlapping city nodes and draws each recorded link",()=>{
    const config=configurationFromGame(),layout=boardGraphLayout(config.cities);
    expect(layout.points.size).toBe(config.cities.length);
    expect(layout.hasGeography).toBe(true);
    expect(layout.anchors.size).toBe(config.cities.length);
    const id=(name:string)=>config.cities.find(c=>c.name===name)!.id;
    // Coastline and city coordinates share the same degree-to-pixel scale.
    expect(projectCity(10,0).x-projectCity(0,0).x).toBe(65);
    expect(projectCity(0,0).y-projectCity(0,10).y).toBe(65);
    expect(layout.anchors.get(id("Montreal"))).toEqual(projectCity(-73.6,45.5));
    expect(layout.anchors.get(id("New York"))).toEqual(projectCity(-74,40.7));
    expect(layout.anchors.get(id("Sydney"))).toEqual(projectCity(151.2,-33.9));
    for(const [id,point] of layout.points){
      for(const anchor of layout.anchors.values()){
        expect(Math.abs(point.x-anchor.x)>NODE_WIDTH/2||Math.abs(point.y-anchor.y)>NODE_HEIGHT/2,`Label covers real marker: ${id}`).toBe(true);
      }
    }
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
    const wrapping=edges.filter(e=>e.long);
    expect(wrapping.length).toBeGreaterThan(0);
    expect(new Set(wrapping.map(e=>e.wrap?.label)).size).toBe(wrapping.length);
    for(const e of wrapping){
      expect(e.wrap?.ends.map(p=>p.x)).toEqual([19,layout.width-19]);
      expect(e.path.match(/M /g)).toHaveLength(2);
      expect(e.wrap?.ends[0].y).toBe(e.wrap?.ends[1].y);
      for(const p of e.wrap!.ends)expect(p.y>=13&&p.y<=layout.height-13).toBe(true);
    }
    expect(edges.filter(e=>!e.long).every(e=>!e.wrap)).toBe(true);
    for(const edge of edges.filter(e=>!e.long)){
      const a=layout.anchors.get(edge.from)!,b=layout.anchors.get(edge.to)!;
      expect(edge.path).toBe(`M ${a.x} ${a.y} L ${b.x} ${b.y}`);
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
    expect(custom.anchors.size).toBe(0);
  });
});
