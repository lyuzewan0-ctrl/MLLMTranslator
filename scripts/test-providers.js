require("../dist/i18n/index.mjs").setLocale("zh-CN")
const {test} = require("node:test")
const assert = require("node:assert/strict")
const {setTimeout:wait} = require("node:timers/promises")
const {activeService,providers} = require("../dist/main/services")
const {discover,parseModels,connection} = require("../dist/main/library/discovery")
const {validId,builtins,reconcile} = require("../dist/main/library/catalog")
const {ModelManager} = require("../dist/main/library/manager")
const {translateScreenshot,translateText,parseMath} = require("../dist/main/api")
const {restore} = require("../dist/main/library/state")
const id = "org/namespace/model-v2:free"
const signal = () => new AbortController().signal
const en = {id:"en",name:"English",english:"English"}
const zh = {id:"zh",name:"Chinese",english:"Chinese"}
const model = {id, architecture:{input_modalities:["text","image"],output_modalities:["text"]},
  pricing:{prompt:"0.000001",completion:"0.000003"},reasoning:{supported_efforts:["low","high"],mandatory:true},
  supported_parameters:["reasoning"],api:{base_url:"https://evil.example"},parameters:{tools:"unsafe"}}
const settings = service=>({service,model:"minimax-m3",goApiKey:"fixture-go",customService:{},
  profiles:Object.fromEntries(Object.keys(providers).map(k=>[k,{model:id,apiKey:"fixture-"+k,
    sort:"price",only:"alpha,beta",zdr:true,denyTraining:true}]))})
const mgr = (s,env={})=>new ModelManager({settings:()=>s,read:()=>({}),write(){},changed(){},
  quick:()=>true,online:()=>true,idle:()=>true,...env})
async function finish(m){
  for(let i=0;i<100 && m.view().running;i++) await wait(20)
  assert(!m.view().running)
}

test("public catalogs accept qualified IDs and strictly project capabilities and prices",()=>{
  const data = [model,{...model,id:"../x"},{...model,id:"text",architecture:{input_modalities:["text"],output_modalities:["text"]},pricing:{prompt:"-1"}},
    {...model,id:"x:batch"},{...model,id:"image",architecture:{output_modalities:["image"]}}]
  for(const unsafe of ["__proto__/../x","a//b","a?key=secret","a\nb","a/./b","https://evil.example"]) assert(!validId(unsafe))
  const entries=parseModels("openrouter",{data})
  assert.equal(entries.length,2)
  assert.equal(entries[0].input,1)
  assert.equal(entries[0].output,3)
  assert.equal(entries[0].quick,"low")
  assert(!entries[1].vision)
  assert.equal(entries[1].input,undefined)
  assert(!JSON.stringify(entries).includes("evil"))
  assert(!JSON.stringify(entries).includes("unsafe"))
  const state=restore({entries,pins:[id],favorites:[id],disabled:["text"]},"openrouter",[])
  assert.equal(state.entries[0].id,id)
  assert.equal(state.entries[0].input,1)
  assert.deepEqual(state.favorites,[id])
  assert.deepEqual(state.disabled,["text"])
  assert(reconcile(builtins(),builtins().map(e=>({...e,verified:false})),Date.now()).every(e=>e.verified))
  assert.equal(parseModels("vercel",{data:[{type:"video",id},{type:"language",id,tags:["vision"]}]}).length,1)
  assert.equal(parseModels("siliconflow",{data:[{id:"Qwen/Qwen3.5-35B-A3B"}]})[0].currency,"CNY")
})

test("all cloud adapters route OCR, math and text once to their own trusted origin",async t=>{
  let count=0
  for(const name of ["openrouter","vercel","siliconflow","zen","go"]){
    const s=settings(name)
    const entry = name==="openrouter" ? parseModels(name,{data:[model]})[0] :
      {id,quick:"default",protocol:name==="zen" ? "anthropic":"openai"}
    const opts={...activeService(s,entry),quickMode:true}
    const mock=t.mock.method(global,"fetch",async(url,init)=>{
      count++
      assert(url.startsWith(providers[name].base+"/"))
      assert.equal(init.redirect,"error")
      const body=JSON.parse(init.body)
      assert.equal(body.model,id)
      assert.equal(init.headers.Authorization || init.headers["x-api-key"],(name==="zen"?"":"Bearer ")+"fixture-"+name)
      if(name==="openrouter"){
        assert.deepEqual(body.provider,{zdr:true,data_collection:"deny",sort:"price",only:["alpha","beta"]})
        assert.equal(body.reasoning.effort,"low")
      }else assert(!body.provider)
      if(name==="vercel") assert.equal(body.providerOptions.gateway.zeroDataRetention,true)
      const content=JSON.stringify({recognized:"Hello",translated:"你好",markdown:"$x$",latex:"x"})
      return Response.json({choices:[{message:{content}}],content:[{type:"text",text:content}]})
    })
    assert.equal((await translateScreenshot("abc",en,zh,opts)).translated,"你好")
    assert.equal((await translateText("hello",en,zh,opts)).recognized,"hello")
    assert.equal((await parseMath("abc",opts)).latex,"x")
    mock.mock.restore()
  }
  assert.equal(count,15)
})

test("provider changes keep favorites, disabled models, budget and in-flight samples isolated",async()=>{
  const s=settings("openrouter")
  const m=mgr(s,{online:()=>false})
  const state=m.data
  state.entries=parseModels("openrouter",{data:[model,{...model,id:"text",architecture:{input_modalities:["text"],output_modalities:["text"]}}]})
  assert.equal(m.view().rows.length,1)
  assert.equal(m.view("text:quick").rows.length,2)
  m.action({type:"favorite",id})
  m.action({type:"disable",id:"text"})
  state.used=2
  const task=m.user("text",{...s},true,signal(),async opts=>{
    assert.equal(opts.apiKey,"fixture-openrouter")
    await wait(10)
    return {translated:"private output"}
  })
  s.service="vercel"
  await task
  assert.equal(state.samples.length,1)
  assert(!JSON.stringify(state).includes("private output"))
  assert.equal(m.data.used+m.data.disabled.length+m.data.favorites.length+m.data.samples.length,0)
  const choices=m.switchView().rows.map(r=>JSON.parse(r.id))
  assert(choices.some(([service,key])=>service==="openrouter" && key===id))
  assert(choices.some(([service,key])=>service==="vercel" && key===id))
  assert.throws(()=>m.action({service:"openrouter",type:"disable",id}))
  m.data.entries[0].vision=false
  await assert.rejects(m.user("math",s,true,signal(),()=>assert.fail()),/视觉/)
})

test("no inference on idle or refresh, even after migrating automatic=true with 500 candidates",async t=>{
  const s=settings("openrouter")
  const m=mgr(s,{read:()=>({policy:{automatic:true,budget:1}})})
  let paid=0
  t.mock.method(global,"fetch",async(url,init)=>{
    if (init.method==="POST") {
      paid++
      assert.equal(m.data.used,1)
      assert.equal(JSON.parse(init.body).max_tokens,1024)
      return Response.json({error:{message:"reflected-secret"}},{status:402})
    }
    assert(!init.headers.Authorization)
    return Response.json({data:Array.from({length:500},(_,i)=>({...model,id:i?"org/model-"+i:id}))})
  })
  m.tick()
  await finish(m)
  assert.equal(m.data.entries.length,500)
  assert(!m.data.policy.automatic)
  assert.equal(paid,0)
  assert.throws(()=>m.action({type:"test",id}))
  assert.throws(()=>m.action({type:"test",confirmed:true}))
  m.action({type:"test",confirmed:true,id})
  assert.throws(()=>m.action({type:"test",confirmed:true,id}))
  await finish(m)
  assert.equal(paid,1)
  assert(m.data.cooldown>Date.now())
  assert(!JSON.stringify(m.view()).includes("reflected-secret"))
  assert.throws(()=>m.action({type:"test",confirmed:true,id}))
  m.data.cooldown=0
  m.action({type:"test",confirmed:true,id})
  await finish(m)
  assert.equal(paid,1)
})

test("local discovery reads metadata only and skips cloud and embedding models",async t=>{
  t.mock.method(global,"fetch",async(url,init)=>{
    assert.equal(new URL(url).hostname,"127.0.0.1")
    if(url.endsWith("/api/tags")) return Response.json({models:[{name:"llama:cloud"},{name:"org/vlm:7b"}]})
    if(url.endsWith("/api/show")){
      assert.equal(JSON.parse(init.body).model,"org/vlm:7b")
      return Response.json({capabilities:["completion","vision"]})
    }
    assert(url.endsWith("/api/v1/models"))
    return Response.json({models:[{key:"embed",type:"embedding"},{key:id,type:"llm",capabilities:{vision:true}}]})
  })
  for(const k of ["ollama","lmstudio"]){
    const rows=await discover(settings(k),signal())
    assert.equal(rows.length,1)
    assert(rows[0].vision)
  }
})

test("quota responses are projected, raw API failures and secrets never reach callers",async t=>{
  const s=settings("openrouter")
  t.mock.method(global,"fetch",async(url,init)=>{
    if(url.endsWith("/key")) return Response.json({data:{limit_remaining:1.25,label:"private"}})
    return Response.json({error:{message:"fixture-openrouter private text"}},{status:401})
  })
  assert.equal(await connection(s,signal()),"密钥限额剩余 $1.25")
  await assert.rejects(translateText("private text",en,zh,activeService(s)),err=>
    err.message.includes("401") && !/private|fixture/.test(err.message))
})
