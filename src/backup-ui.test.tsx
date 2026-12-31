// @vitest-environment jsdom
import React from "react";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor,within} from "@testing-library/react";
import {App} from "./main";
import * as BK from "./backup";
import * as E from "./engine";
import * as A from "./alerts";
import * as C from "./campaign";
import * as P from "./profiles";
import {configurationFromGame,newGameConfig} from "./configuration";

const click=(name:string)=>fireEvent.click(screen.getByRole("button",{name}));
const chooseFile=(raw:string)=>fireEvent.change(screen.getByLabelText("Backup JSON file"),{target:{files:[new File([raw],"backup.json",{type:"application/json"})]}});
function fixture(): BK.BackupState {
  const config=configurationFromGame();
  const save=E.fresh(newGameConfig(config,["Jordan","Pam"]));
  return {save,profiles:P.restoreProfiles(null,config),campaigns:C.freshCampaigns(),alerts:A.freshAlerts(),automaticSetupPaused:true};
}
beforeEach(()=>{localStorage.clear();vi.spyOn(window,"confirm").mockReturnValue(true);});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
describe("game state backup UI",()=>{
  it("exports the live game and all available stores without altering the game",()=>{
    const download=vi.spyOn(BK,"downloadBackup").mockImplementation(()=>{});
    render(<App/>);
    click("Begin setup");
    const saved=localStorage.getItem(E.STORAGE_KEY)!;
    click("Game state backup");
    click("Download backup JSON");
    expect(download).toHaveBeenCalledTimes(1);
    const snapshot=BK.parseBackup(download.mock.calls[0][0]);
    expect(snapshot.save).toEqual(E.restore(saved));
    expect(snapshot.profiles).toEqual(JSON.parse(localStorage.getItem(P.PROFILES_KEY)!));
    expect(localStorage.getItem(E.STORAGE_KEY)).toBe(saved);
    click("Close");
    expect(screen.queryByRole("dialog",{name:"Game state backup"})).toBeNull();
  });
  it("validates a file, requires confirmation and restores the saved workspace into the running app",async()=>{
    render(<App/>);
    click("Begin setup");
    const original=localStorage.getItem(E.STORAGE_KEY);
    click("Game state backup");
    chooseFile("invalid JSON");
    expect((await screen.findByRole("alert")).textContent).toMatch(/Backup JSON/);
    expect(screen.queryByRole("button",{name:"Restore backup"})).toBeNull();
    expect(localStorage.getItem(E.STORAGE_KEY)).toBe(original);
    const state=fixture();
    chooseFile(BK.exportBackup(state));
    await screen.findByText("Backup validated");
    expect(screen.getByText("Jordan, Pam")).toBeTruthy();
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    click("Restore backup");
    expect(localStorage.getItem(E.STORAGE_KEY)).toBe(original);
    click("Restore backup");
    expect(screen.queryByRole("dialog",{name:"Game state backup"})).toBeNull();
    expect(E.restore(localStorage.getItem(E.STORAGE_KEY)!)).toEqual(E.restore(E.serializeSave(state.save!)));
  });
  it("exports a diagnostic file from a blocked alert popup without acknowledging it",()=>{
    const download=vi.spyOn(BK,"downloadBackup").mockImplementation(()=>{});
    const state=fixture();
    const alert:A.CustomAlert={id:"manual",title:"Blocking note",message:"Check board",trigger:{kind:"manual"},lifetime:"game"};
    state.alerts=A.triggerAlert(A.saveCustomAlert(state.alerts,alert),{source:"custom",definition:alert});
    BK.restoreBackup(localStorage,BK.exportBackup(state));
    render(<App/>);
    const popup=screen.getByRole("alertdialog",{name:"Blocking note"});
    fireEvent.click(within(popup).getByRole("button",{name:"Export game state"}));
    expect(BK.parseBackup(download.mock.calls[0][0]).alerts.personal.acknowledged).toEqual([]);
    expect(screen.getByRole("alertdialog",{name:"Blocking note"})).toBeTruthy();
    expect(screen.queryByRole("button",{name:"Game state backup"})).toBeNull();
  });
  it("keeps unreadable storage in a diagnostic export and can recover using a valid backup",async()=>{
    const download=vi.spyOn(BK,"downloadBackup").mockImplementation(()=>{});
    localStorage.setItem(A.ALERT_STORAGE_KEY,"corrupt alert content");
    render(<App/>);
    expect(screen.getByRole("heading",{name:"Alert data could not be loaded"})).toBeTruthy();
    click("Game state backup");click("Download backup JSON");
    const payload=JSON.parse(download.mock.calls[0][0]);
    expect(payload.diagnostics).toContainEqual(expect.objectContaining({section:"Alerts",raw:"corrupt alert content"}));
    expect(()=>BK.parseBackup(download.mock.calls[0][0])).toThrow(/cannot safely replace/);
    chooseFile(BK.exportBackup(fixture()));
    await screen.findByText("Backup validated");click("Restore backup");
    await waitFor(()=>expect(screen.queryByRole("heading",{name:"Alert data could not be loaded"})).toBeNull());
    expect(A.restoreAlerts(localStorage.getItem(A.ALERT_STORAGE_KEY)!)).toEqual(A.freshAlerts());
  });
});

it("downloads the exported JSON as a locally generated file",async()=>{
  const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;
  const create=vi.fn(()=> "blob:backup-test"),revoke=vi.fn();
  URL.createObjectURL=create;
  URL.revokeObjectURL=revoke;
  let filename="";
  vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(function(this:HTMLAnchorElement){
    filename=this.download;expect(this.href).toBe("blob:backup-test");
  });
  try {
    const raw=BK.exportBackup(fixture());
    BK.downloadBackup(raw);
    const blob=(create.mock.calls as unknown as [Blob][])[0][0];
    expect(blob.type).toBe("application/json");
    expect(filename).toMatch(/^pamdemic-backup-.*\.json$/);
    const contents=await new Promise<string>((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;
      reader.readAsText(blob);
    });
    expect(contents).toBe(raw);
    await waitFor(()=>expect(revoke).toHaveBeenCalledWith("blob:backup-test"),{timeout:2000});
    expect(document.querySelector('a[download]')).toBeNull();
  } finally {
    URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;
  }
});
