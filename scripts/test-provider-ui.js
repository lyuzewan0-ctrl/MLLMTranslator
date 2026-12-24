// Uses a disposable profile. Only synthetic model records and credentials.
const {app,BrowserWindow,ipcMain,nativeTheme,safeStorage}=require("electron")
const {setTimeout:pause}=require("node:timers/promises")
const path=require("node:path")
const fs=require("node:fs")
const assert=require("node:assert/strict")
const root=path.resolve(__dirname,"../dist")
const dir=fs.mkdtempSync(path.join(root,"providers-"))
app.setPath("userData",dir)
app.whenReady().then(async()=>{
  const {providers,profile,services}=require("../dist/main/services")
  const {getSettings,setSettings}=require("../dist/main/store")
  const {ModelManager}=require("../dist/main/library/manager")
  assert.equal(getSettings().service,"openrouter")
  if(safeStorage.isEncryptionAvailable() && (process.platform!=="linux" || safeStorage.getSelectedStorageBackend()!=="basic_text")){
    setSettings({profiles:{openrouter:{apiKey:"test-openrouter-secret"},vercel:{apiKey:"test-vercel-secret"}}})
    const disk=fs.readFileSync(path.join(dir,"settings.json"),"utf8")
    assert(!disk.includes("-secret"))
    assert.equal(safeStorage.decryptString(Buffer.from(JSON.parse(disk).sealed.vercel,"base64")),"test-vercel-secret")
  }
  let s=structuredClone(getSettings())
  const manager=new ModelManager({read:()=>({}),write(){},settings:()=>s,changed(){},quick:()=>true,online:()=>false})
  const entry=manager.data.entries[0]
  const long="org/a-model-with-"+("long-name-".repeat(16))+"999"
  for(let i=0;i<500;i++) manager.data.entries.push({...entry,id:"vendor/model-"+i,name:i===0?long:"Model "+i,
    vision:i!==4,input:i/100,output:i/50})
  function settings(){
    const profiles=Object.fromEntries(services.map(id=>{
      const {apiKey,...p}=profile(s,id)
      return [id,{...p,hasKey:!!apiKey}]
    }))
    return {...s,profiles,providers,failedShortcuts:[],version:require("../package.json").version}
  }
  ipcMain.handle("settings:get",settings)
  ipcMain.handle("settings:set",(_,patch)=>{
    const previous=s
    s={...s,service:patch.service}
    manager.settingsChanged(previous,s)
    return settings()
  })
  ipcMain.handle("library:action",(_,a)=>manager.action(a))
  ipcMain.handle("settings:connect",()=>"模拟额度 $3.25")
  const win=new BrowserWindow({width:946,height:740,show:false,webPreferences:{
    preload:path.join(root,"preload/preload.js"),sandbox:true,backgroundThrottling:false}})
  win.removeMenu()
  const run=code=>win.webContents.executeJavaScript(code)
  const capture=async name=>{
    await pause(200)
    fs.writeFileSync(path.join(root,name+".png"),(await win.webContents.capturePage()).toPNG())
    assert(await run("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1"))
  }
  nativeTheme.themeSource="light"
  await win.loadFile(path.join(root,"renderer/settings/index.html"))
  await pause(200)
  await run('document.querySelector("[aria-controls=services]").click()')
  await capture("router")
  assert(await run('service.options.length===8 && service.value==="openrouter" && !apiKey.value && !privacy.open'))
  await run('apiKey.value="draft"; service.value="siliconflow";service.dispatchEvent(new Event("change"))')
  assert(await run('!apiKey.value && model.value.startsWith("Qwen/") && routing.hidden && manage.disabled'))
  await run("probe.click()")
  await pause(100)
  assert(await run('progress.textContent.includes("3.25")'))
  await run("save.click()")
  await pause(150)
  assert.equal(s.service,"siliconflow")
  await run('service.value="openrouter";service.dispatchEvent(new Event("change"));save.click()')
  await pause(150)
  assert.equal(s.service,"openrouter")
  await run("manage.click()")
  await pause(150)
  assert.equal(await run("models.rows.length"),30)
  await run('search.value="model-0";search.dispatchEvent(new Event("input"))')
  assert.equal(await run("models.rows.length"),1)
  win.setContentSize(495,550)
  nativeTheme.themeSource="dark"
  await capture("router-compact")
  assert(await run('document.querySelector(".grid-wrap").scrollWidth<=document.querySelector(".grid-wrap").clientWidth+1'))
  await run('search.value="";price.value="free";price.dispatchEvent(new Event("change"))')
  assert.equal(await run("models.rows.length"),1)
  await run('search.value="model-4";price.value="all";price.dispatchEvent(new Event("change"))')
  assert(!await run("models.rows.length===1 && models.textContent.includes('Model 4视觉')"))
  await run('scene.value="text";scene.dispatchEvent(new Event("change"))')
  await pause(150)
  assert(await run("models.rows[0].innerText.includes('Model 4')"))
  win.setContentSize(812,650)
  win.webContents.setZoomFactor(1.25)
  await run('document.querySelector("[aria-controls=services]").click();privacy.open=true')
  await capture("router-zoom")
  console.log("Provider drafts, switching, native vault, catalog paging, filters and scaled layouts passed")
  app.quit()
}).catch(e=>{console.error(e);app.exit(1)})
