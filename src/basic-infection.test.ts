import {describe,it,expect} from "vitest";
import * as E from "./engine";
import * as I from "./basicInfection";
const [a,b,c,d]=I.basicCities().map(x=>x.id);
describe("independent infection observations",()=>{
  it("tracks initial draws without setup or players and uses exact layer probabilities after an epidemic",()=>{
    let save=I.fresh();
    expect(E.infectionProbability(save.state,a,2)).toBe(2/48);
    for(const id of [a,b])save=I.commit(save,"draw",s=>I.record(s,id));
    expect(E.infectionProbability(save.state,a,2)).toBe(0);
    save=I.commit(save,"epidemic",I.epidemic);
    save=I.commit(save,"bottom",s=>I.record(s,c));
    expect(save.state.step).toBe("intensify");
    save=I.commit(save,"intensify",I.intensify);
    expect(save.state.layers[0]).toEqual({cards:[a,b,c],known:false});
    expect(E.infectionProbability(save.state,a,2)).toBe(2/3);
    expect(E.infectionProbability(save.state,d,4)).toBe(1/45);
    expect(()=>I.commit(save,"impossible",s=>I.record(s,d))).toThrow(/impossible/);
    expect(I.restore(JSON.stringify(save))).toEqual(save);
    expect(I.undo(save).state.step).toBe("intensify");
  });
  it("removes card before intensify and preserves known top order including across layers",()=>{
    const s=I.fresh().state;
    I.record(s,a);I.epidemic(s);I.record(s,b);I.remove(s,b);I.intensify(s);
    expect(s.layers[0].cards).toEqual([a]);
    expect(()=>I.reveal(s,[c,a],[a,c])).toThrow();
    I.reveal(s,[a,c],[c,a]);
    expect(E.edgeCards(s,"top")).toEqual([c]);
    expect(E.infectionProbability(s,a,1)).toBe(0);
    expect(E.infectionProbability(s,a,2)).toBe(1);
    expect(s.removed).toEqual([b]);
  });
  it("rejects corrupt saves and saturates the infection rate",()=>{
    const save=I.fresh();
    save.state.epidemics=8;
    expect(I.infectionRate(save.state)).toBe(4);
    save.state.layers[0].cards.pop();
    expect(()=>I.restore(JSON.stringify(save))).toThrow(/Missing/);
  });
});
