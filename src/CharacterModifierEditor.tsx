import React,{useState} from "react";
import {characterKey,FLAG_MODIFIERS,NUMBER_MODIFIERS,resolveCharacterModifiers,replaceCharacterModifiers,type CharacterModifierEntry,type CharacterModifiers} from "./characterModifiers";
import type {MovementSettings} from "./gameRules";

export function CharacterModifierEditor({catalogue,entries,rules,baseActions,onChange}:{
  catalogue:string[];entries:CharacterModifierEntry[];rules:MovementSettings;baseActions:number;
  onChange:(entries:CharacterModifierEntry[])=>void;
}){
  const [selected,setSelected]=useState("");
  const names=[...new Map([...catalogue,...entries.map(e=>e.character)].map(n=>[characterKey(n),n])).values()];
  const character=names.find(n=>n===selected)??names[0];
  if(!character)return null;
  const explicit=entries.some(e=>characterKey(e.character)===characterKey(character));
  const modifiers=resolveCharacterModifiers({characterModifiers:entries,movementSettings:rules},character);
  const edit=(change:CharacterModifiers)=>onChange(replaceCharacterModifiers(entries,character,{...modifiers,...change}));
  return <section className="panel character-modifier-editor">
    <h2>Character abilities</h2>
    <p className="muted">Configure supported abilities for each character. These settings apply to future games using this profile.</p>
    <div className="event-options selectable" role="group" aria-label="Character to configure">
      {names.map(name=><button key={name} type="button" aria-pressed={name===character} onClick={()=>setSelected(name)}>{name}</button>)}
    </div>
    <div className="character-modifier-heading"><h3>{character}</h3><button type="button" className="secondary" disabled={!explicit} onClick={()=>onChange(replaceCharacterModifiers(entries,character))}>Reset to inherited abilities</button></div>
    <div className="character-modifier-grid">
      {Object.entries(FLAG_MODIFIERS).map(([key,label])=><label className="check" key={key}><input type="checkbox" checked={!!modifiers[key as keyof typeof FLAG_MODIFIERS]} onChange={e=>edit({[key]:e.target.checked})}/>{label}</label>)}
    </div>
    <div className="configuration-rule-numbers">
      {Object.entries(NUMBER_MODIFIERS).map(([key,label])=><label key={key}>{label}<input type="number" min={0} max={key==="extraActions"?Math.max(0,999-baseActions):99} value={modifiers[key as keyof typeof NUMBER_MODIFIERS]??0} onChange={e=>edit({[key]:Number(e.target.value)})}/></label>)}
    </div>
    <small className="muted">Abilities not represented here still need manual handling. Existing character defaults are inherited until edited.</small>
  </section>;
}
