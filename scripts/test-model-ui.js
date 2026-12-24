// Real, sandboxed renderers. Use a disposable profile, synthetic timings and no network.
const { app, BrowserWindow, ipcMain, nativeTheme } = require("electron")
const { ModelManager } = require("../dist/main/library/manager")
const { Switcher } = require("../dist/main/switcher")
const { record } = require("../dist/main/library/state")
const path = require("node:path")
const fs = require("node:fs")
const assert = require("node:assert/strict")
const { setTimeout: wait } = require("node:timers/promises")
const root = path.resolve(__dirname,"../dist")
app.setPath("userData",path.join(root,"test-model-profile"))
const settings = { service:"go",model:"minimax-m3",shortcuts:{},customService:{},goApiKey:"test",
  sourceLanguages:[],targetLanguages:[],availableModels:[] }
const manager = new ModelManager({ read:()=>({}),write(){}, settings:()=>settings,quick:()=>true, changed(){},online:()=>false })
const data = manager.data
for (const [i,e] of data.entries.slice(0,8).entries()) {
  for (const fixture of ["short","long"]) record(data, {
    fixture,group:"screen:quick",at:Date.now(),result:"ok",ms:1750+i*240,id:e.id,
  },fixture==="long")
}
ipcMain.handle("settings:get",()=>settings)
ipcMain.handle("library:action",(_,a)=>manager.action(a))
async function capture(win,name) {
  await wait(180)
  const image = await win.webContents.capturePage()
  assert(!image.isEmpty())
  fs.writeFileSync(path.join(root,name+".png"),image.toPNG())
}
app.whenReady().then(async()=>{
  nativeTheme.themeSource = "light"
  const win = new BrowserWindow({show:false,width:946,height:740,webPreferences:{
    preload:path.join(root,"preload/preload.js"),sandbox:true,backgroundThrottling:false,
  }})
  win.removeMenu()
  const run = code=>win.webContents.executeJavaScript(code)
  await win.loadFile(path.join(root,"renderer/settings/index.html"))
  await wait(250)
  await run('document.querySelector("[aria-controls=services]").click()')
  await capture(win,"services")
  assert.equal(await run("model.value"),settings.model)
  await run("manage.click()")
  await wait(180)
  assert.equal(await run("models.rows.length"),19)
  await run("models.rows[0].cells[4].children[0].click()")
  await capture(win,"management")
  assert.equal(data.pins.length,1)
  await run("models.rows[0].cells[0].children[0].click()")
  await wait(100)
  assert(await run("historyDialog.open && samples.children.length===2"))
  await run("closeHistory.click(); advanced.open=true")
  nativeTheme.themeSource="dark"
  await capture(win,"advanced")
  await run("models.rows[1].cells[4].children[1].click()")
  await wait(100)
  assert.deepEqual(data.disabled,[settings.model])
  await run("resetPolicy.click()")
  await wait(100)
  assert.equal(data.disabled.length+data.pins.length,0)
  manager.action({type:"pin",id:data.entries[0].id})
  const commits=[]
  const sw = new Switcher(id=>commits.push(id))
  const popup = BrowserWindow.getAllWindows().find(w=>w!==win)
  await wait(250)
  // Inject key states, retaining the real IPC, renderer and window geometry.
  let held=true
  sw.keys = { down:code=>held && code===18, foreground:()=>1 }
  sw.trigger(manager.view(),"Alt+K")
  await capture(popup,"switch-dark")
  assert(!popup.isFocused())
  assert.equal(await popup.webContents.executeJavaScript("list.children.length"),5)
  sw.trigger(manager.view(),"Alt+K")
  sw.cancel()
  assert(!popup.isVisible())
  assert.equal(commits.length,0)
  held=false
  await wait(80)
  held=true
  nativeTheme.themeSource="light"
  sw.trigger(manager.view(),"Alt+K")
  await capture(popup,"switch-light")
  await popup.webContents.executeJavaScript("more.click()")
  await wait(140)
  assert.equal(await popup.webContents.executeJavaScript("list.children.length"),19)
  await popup.webContents.executeJavaScript("list.children[6].click()")
  await wait(80)
  assert.deepEqual(commits,[data.entries[6].id])
  held=false
  await wait(80)
  sw.trigger(manager.view(),"Alt+K")
  assert.equal(commits[1],data.entries[2].id)
  console.log("Model management, history, themes, popup, mouse, quick tap and cancel passed")
  app.quit()
}).catch(err=>{console.error(err);app.exit(1)})
