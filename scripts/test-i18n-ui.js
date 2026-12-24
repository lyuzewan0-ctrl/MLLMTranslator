// Offline renderer regression. Only synthetic data, in a disposable profile.
const { app, BrowserWindow, ipcMain, nativeTheme } = require("electron")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { setTimeout: wait } = require("node:timers/promises")
const root = path.resolve(__dirname, "../dist")
app.setPath("userData", fs.mkdtempSync(path.join(root, "locale-test-")))
const { setLocale, locale, resolveLocale, t } = require("../dist/i18n/index.mjs")
const { ModelManager } = require("../dist/main/library/manager")
const { providers } = require("../dist/main/services")

app.whenReady().then(async () => {
  const { getSettings, setLanguage, initializeLanguage } = require("../dist/main/store")
  initializeLanguage("fr-CA")
  setLocale("en")
  const manager = new ModelManager({settings:getSettings, read:()=>({}), write(){},
    changed(){}, quick:()=>true, online:()=>false })
  const settings = () => ({ ...getSettings(), providers, launchAtLoginSupported:true,
    version:require("../package.json").version, failedShortcuts:[] })
  ipcMain.handle("settings:get", settings)
  ipcMain.handle("settings:check-shortcuts", (_, draft) => Object.fromEntries(
    Object.keys(draft).map(key=>[key,{status:"unavailable",suggestion:"Ctrl+Alt+S"}])))
  ipcMain.handle("library:action", (_, action) => manager.action(action))
  ipcMain.handle("language:set", (_, uiLanguage) => {
    setLanguage(uiLanguage)
    setLocale(resolveLocale(uiLanguage,"fr-CA"))
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send("language:changed",locale())
    return settings()
  })
  const open = async (page,width,height) => {
    const win = new BrowserWindow({width,height,show:false,useContentSize:true,webPreferences:{
      preload:path.join(root,"preload/preload.js"),sandbox:true,backgroundThrottling:false,
      additionalArguments:["--ui-locale="+locale()],
    }})
    win.removeMenu()
    await win.loadFile(path.join(root,"renderer",page,"index.html"))
    return win.webContents
  }
  const capture = async (web,name) => {
    await web.capturePage(undefined,{stayHidden:true,stayAwake:true})
    web.invalidate()
    await wait(180)
    const img = await web.capturePage()
    assert(!img.isEmpty())
    fs.writeFileSync(path.join(root,"locale-"+locale()+"-"+name+".png"),img.toPNG())
    if (name === "services-small") {
      assert(await web.executeJavaScript('document.querySelector("label[for=service]").offsetHeight < 30'))
    }
    const bad = await web.executeJavaScript(`[...document.querySelectorAll("body,main,nav,footer,.group,.row,.toolbar,#content,#hint,td button:not([title])")]
      .filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+2).map(el=>el.id||el.className||el.tagName)`)
    assert.deepEqual(bad,[],name+" overflow: "+bad)
    assert.equal(await web.executeJavaScript("document.documentElement.lang"),locale())
    if (locale()==="en") assert(!/[一-龥]/.test((await web.executeJavaScript("document.body.innerText")).replaceAll("简体中文","")),name)
  }
  nativeTheme.themeSource="light"
  const prefs = await open("settings",946,700)
  const run = code=>prefs.executeJavaScript(code)
  const show = page=>run('document.querySelector("[aria-controls='+page+']").click()')
  const set = async tag=>{
    await run('uiLanguage.value="'+tag+'"; uiLanguage.dispatchEvent(new Event("change"))')
    for (let i=0;i<50 && await run("uiLanguage.disabled");i++) await wait(30)
    assert.equal(getSettings().uiLanguage,tag)
    assert.equal(getSettings().currentTargetId,"fr")
    assert.equal(await run("curSource.value"),"auto")
    assert.equal(await run("curTarget.value"),"ja")
    assert.equal(await run("apiKey.value"),"unsaved")
  }
  const overlay = await open("overlay",380,440)
  const math = await open("math",530,465)
  const selector = await open("selector",535,160)
  const picker = await open("switcher",372,230)
  const {sourceLanguages,targetLanguages} = getSettings()
  overlay.send("overlay:result",{sessionId:1,sourceLanguages,targetLanguages,sourceId:"auto",targetId:"fr",
    recognized:"Hello",translated:"Bonjour",detected:"English",provider:"OpenRouter"})
  await overlay.executeJavaScript('src.value="Changed";src.dispatchEvent(new Event("input"))')
  math.send("math:result",{markdown:"$x^2=4$",latex:"x^2=4",provider:"OpenRouter"})
  selector.send("screenshot:reset","Vercel AI Gateway")
  await show("general")
  assert.equal(await run("curTarget.value"),"fr")
  await run('curTarget.value="ja"; apiKey.value="unsaved"')
  for (const choice of ["zh-CN","en"]) {
    await show("general")
    await set(choice)
    assert.equal(await overlay.executeJavaScript("src.value"),"Changed")
    assert.equal(await overlay.executeJavaScript("tgt.innerText"),"Bonjour")
    assert.equal(await math.executeJavaScript("code.textContent"),"$x^2=4$")
    assert.equal(await overlay.executeJavaScript("src.placeholder"),t("result.hint"))
    assert.equal(await overlay.executeJavaScript("sourceLanguage.getAttribute('aria-label')"),t("prefs.source"))
    await run("reset.click()")
    assert.equal(await run("question.textContent"), t("prefs.confirm"))
    assert.equal(await run("confirmation.querySelector('.primary').textContent"), t("common.continue"))
    await run("confirmation.querySelector('button').click()")
    const current={id:"a",name:"Very long model name ".repeat(5),pinned:true,ms:2000}
    picker.send("switch:view",{group:"screen:thinking",session:1,current,index:0,
      rows:[current,{id:"b",name:"Other",ms:null}],more:true,hint:t("picker.release",{key:"Alt"})})
    for (const [name,win] of Object.entries({overlay,math,selector,picker})) await capture(win,name)
    for (const page of ["general","services","management","shortcuts"]) {
      await show(page)
      await capture(prefs,page)
    }
    const win = BrowserWindow.fromWebContents(prefs)
    nativeTheme.themeSource="dark"
    win.setContentSize(600,540)
    prefs.setZoomFactor(1.25)
    for (const page of ["general","services","management","shortcuts"]) {
      await show(page)
      await capture(prefs,page+"-small")
    }
    win.setContentSize(946,700)
    prefs.setZoomFactor(1)
    nativeTheme.themeSource="light"
  }
  await set("system")
  assert.equal(locale(),"en")
  console.log("Both languages, five windows, draft preservation, compact and scaled layouts passed")
  app.quit()
}).catch(error=>{ console.error(error); app.exit(1) })
