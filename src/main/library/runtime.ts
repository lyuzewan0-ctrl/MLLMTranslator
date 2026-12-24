import Store from "electron-store"
import { net, powerMonitor } from "electron"
import { ModelManager } from "./manager"
import type { State } from "./state"
import { getSettings } from "../store"
import { Switcher } from "../switcher"
import { selectionActive } from "../screenshot"

export function createLibrary(quick: () => boolean, changed: () => void) {
  const storage = new Store<State>({ name:"model-library", clearInvalidConfig:true })
  const manager = new ModelManager({
    read: () => storage.store,
    write: state => { storage.store = state },
    settings: getSettings,
    changed,
    online: () => net.isOnline(),
    idle: () => !selectionActive() && powerMonitor.getSystemIdleTime() >= 60 &&
      powerMonitor.getSystemIdleState(60) === "idle",
    quick,
  })
  powerMonitor.on("suspend", () => manager.interrupt())
  powerMonitor.on("lock-screen", () => manager.interrupt())
  return manager
}

export function createSwitcher(select: (id:string) => void) {
  return new Switcher(select)
}
