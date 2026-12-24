const { test } = require("node:test")
const assert = require("node:assert/strict")
const { setTimeout: wait } = require("node:timers/promises")
const { parseCatalog, reconcile, builtins, downloadCatalog, LIST_URL } = require("../dist/main/library/catalog")
const { ModelManager } = require("../dist/main/library/manager")
const { metrics, rank, median } = require("../dist/main/library/ranking")
const { restore, prune, pick, HOUR, record } = require("../dist/main/library/state")
const { plan } = require("../dist/main/library/schedule")
const { benchmark, accurate, fixtures, mathAccurate } = require("../dist/main/library/benchmark")
const { advance, popupBounds, choices } = require("../dist/main/switcher")
const { findModel } = require("../dist/main/models")
const group = "screen:quick"
const [a,b,c] = builtins().map(e=>e.id)
const sample = (id,ms,fixture="short",result="ok")=>({id,ms,fixture,group,result,at:Date.now()})
const descriptor = {id:"new-vision",owned_by:"opencode",type:"chat",
  modalities:{input:["image/png"],output:["text"]},capabilities:{reasoning:{effort:["low","max"]}},
  api:{"chat-completions":{base_url:"https://opencode.ai/inference/go/openai/v1"}}}
function library(options={}) {
  const settings={service:"go",goApiKey:"PRIVATE",model:b}
  return new ModelManager({
    read:()=>({}),write(){},settings:()=>settings,changed(){},quick:()=>true,online:()=>true,idle:()=>true,...options,
  })
}
async function finish(manager) {
  for(let n=0;n<100 && manager.view().running;n++) await wait(30)
  assert(!manager.view().running)
}
test("pinned official origin, no redirects or credentials, supported modalities and protocols only",async t=>{
  t.mock.method(global,"fetch",async(url,opts)=>{
    assert.equal(url,LIST_URL)
    assert.equal(opts.redirect,"error")
    assert.equal(opts.headers,undefined)
    return Response.json({data:[descriptor,{...descriptor,id:"bad",api:{messages:{base_url:"https://attacker.example/"}}},
      {...descriptor,id:"text",modalities:{input:["text"]}}, {...descriptor,id:"../unsafe"},
      {...descriptor,id:"fake",owned_by:"someone"}, {...descriptor,id:"embed",type:"embedding"}]})
  })
  assert.deepEqual(await downloadCatalog(new AbortController().signal),[
    {id:"new-vision",name:"new-vision",protocol:"openai",quick:"low"}])
  assert.throws(()=>parseCatalog({data:[descriptor,descriptor]}))
  assert.throws(()=>reconcile(builtins(),[],1))
  assert.throws(()=>reconcile(builtins(),builtins().slice(0,2),1))
  assert.equal(restore({entries:[{id:"../bad"}]}).entries.length,19)
})

test("discovery quarantines new models, double checks removals and revalidates returning models",()=>{
  const incoming = [...builtins().slice(1),...parseCatalog({data:[descriptor]})]
  const first = reconcile(builtins(),incoming,100)
  assert(!first[0].offline)
  assert.equal(first.at(-1).verified,false)
  const second = reconcile(first,incoming,100+6*HOUR)
  assert(second[0].offline)
  assert.equal(reconcile(second,builtins(),200+6*HOUR)[0].verified,false)
  assert.equal(pick(restore({entries:second}),a,group),b)
})

test("end-to-end reference translation rejects wrong OCR, missing facts and incorrect math",async t=>{
  assert(!accurate("short","wrong","世界测试图"))
  assert(!accurate("long",fixtures.long.source,"周五维护"))
  const eq = "x^{2}+y^2=25, 2x-3y=7"
  const tex = "\\begin{document}"+eq+"\\end{document}"
  assert(mathAccurate("$"+eq+"$",tex))
  assert(!mathAccurate("$"+eq+"$",tex.replace("25","26")))
  t.mock.method(global,"fetch",async(url,init)=>{
    assert.equal(init.redirect,"error")
    const prompt = JSON.parse(init.body)
    assert(prompt.messages[0].content[1].source.data.length>1000)
    return Response.json({content:[{type:"text",text:JSON.stringify({recognized:"bad",translated:"你好世界测试图片"})}]})
  })
  const reply=await benchmark(builtins()[0],group,"short","key",new AbortController().signal)
  assert.equal(reply.sample.result,"invalid")
})

test("median, evidence threshold, two separate challenge rounds and a strict 15% margin",()=>{
  assert.equal(median([10,1000,11,9]),11)
  const d=restore({policy:{count:1}})
  const run=(id,ms)=>{
    record(d,sample(id,ms),false)
    record(d,sample(id,ms,"long"),true)
  }
  run(a,1000)
  record(d,sample(c,1),false)
  assert.equal(rank(d,group).recommended,a)
  run(b,850)
  run(b,850)
  assert.deepEqual(rank(d,group).ranking.ids,[a])
  d.samples=d.samples.filter(s=>s.id!==b)
  run(b,700)
  for(let i=0;i<5;i++) assert.deepEqual(rank(d,group).ranking.ids,[a])
  run(b,700)
  assert.deepEqual(rank(d,group).ranking.ids,[b])
  assert.equal(pick(d,a,group),a)
  d.policy.fastest=true
  assert.equal(pick(d,a,group),b)
  assert.equal(rank(d,"screen:thinking").recommended,undefined)
  assert.equal(rank(d,"math:quick").recommended,undefined)
})

test("pins survive ranking changes, broken models lose priority, no total lockout",()=>{
  const m=library()
  m.action({type:"pin",id:c})
  assert.equal(m.view().rows.find(r=>r.priority===1).id,c)
  record(m.data,sample(c,10,"short","invalid"),false)
  assert.equal(m.view().rows.find(r=>r.id===c).priority,0)
  assert(metrics([sample(a,1),sample(a,2,"long","timeout"),sample(a,3,"live","error")]).unstable)
  for(const e of m.data.entries.slice(1))m.action({type:"disable",id:e.id})
  assert.throws(()=>m.action({type:"disable",id:a}))
  record(m.data,sample(a,0,"short","invalid"),false)
  assert.equal(m.view().current,a)
  m.action({type:"defaults"})
  assert.equal(m.data.pins.length+m.data.disabled.length,0)
})

test("schedule runs six-hour priorities and daily remainder independently, expires history and rolls over budget",()=>{
  const d=restore()
  const now=Date.now()
  for(const id of [a,d.entries.at(-1).id])d.samples.push({...sample(id,100),at:now-7*HOUR})
  const jobs=plan(d,"quick",undefined,now)
  assert(jobs.some(j=>j.id===a && j.fixture==="short"))
  assert(!jobs.some(j=>j.id===d.entries.at(-1).id && j.fixture==="short"))
  assert(jobs.some(j=>j.id===a && j.fixture==="text"))
  d.used=30
  prune(d,now+8*24*HOUR)
  assert.equal(d.used+d.samples.length,0)
  assert.equal(restore({policy:{budget:-1,days:0}}).policy.days,7)
})

test("user traffic interrupts tests, records timing without content, skips cancellations and custom profiles",async t=>{
  const m=library()
  t.mock.method(global,"fetch",(_,init)=>new Promise((_,reject)=>{
    init.signal.addEventListener("abort",()=>reject(new DOMException("aborted","AbortError")))
  }))
  m.action({type:"test",confirmed:true,id:a})
  const s={service:"go",model:a,goApiKey:"PRIVATE"}
  const cb=async()=>({translated:"PRIVATE",raw:"PRIVATE"})
  const control=new AbortController()
  await m.user("text",s,false,control.signal,cb)
  await finish(m)
  assert.equal(m.data.used,1)
  assert.equal(m.data.samples[0].group,"text:thinking")
  assert(!JSON.stringify(m.data).includes("PRIVATE"))
  await m.user("text",{...s,service:"custom",customService:{model:"custom",endpoint:"http://localhost/v1"}},true,control.signal,cb)
  control.abort()
  await m.user("text",s,true,control.signal,cb)
  assert.equal(m.data.samples.length,1)
})

test("idle, offline and custom-service gates, rate limits and persisted daily budget",async t=>{
  let count=0
  t.mock.method(global,"fetch",async()=>{count++;return Response.json({}, {status:429})})
  for(const env of [{idle:()=>false},{online:()=>false},{settings:()=>({service:"custom",goApiKey:"x"})}])library(env).tick()
  assert.equal(count,0)
  const m=library()
  m.action({type:"test",confirmed:true,id:a})
  await finish(m)
  assert(m.data.cooldown>Date.now())
  assert.equal(m.data.samples.length,0)
  m.data.cooldown=0
  m.data.policy.budget=1
  m.action({type:"test",confirmed:true,id:a})
  await finish(m)
  assert.equal(count,1)
  assert.equal(restore(m.data).used,1)
})

test("new model falls back once on rejected quick parameters before admission",async t=>{
  const m=library()
  const entry={...parseCatalog({data:[descriptor]})[0],verified:false}
  m.data.entries.push(entry)
  m.data.policy.budget=2
  let count=0
  t.mock.method(global,"fetch",async(url,init)=>{
    const body=JSON.parse(init.body)
    if (++count===1) {
      assert.equal(body.reasoning_effort,"low")
      return Response.json({}, {status:400})
    }
    assert(!("reasoning_effort" in body))
    return Response.json({choices:[{message:{content:JSON.stringify({recognized:fixtures.short.source,translated:"你好世界，这是一张测试图片"})}}]})
  })
  assert(!findModel(entry.id))
  m.action({type:"test",confirmed:true,id:entry.id})
  for(let i=0;i<80 && !entry.verified;i++) await wait(40)
  m.interrupt()
  await finish(m)
  assert.equal(findModel(entry.id).quick,"default")
  assert.equal(m.data.used,2)
  assert.equal(count,2)
})

test("nonpriority current remains visible, reverse wraps, negative and scaled work areas stay in DIP",()=>{
  const m=library({settings:()=>({service:"go",model:builtins()[8].id})})
  const {first,current,all}=choices(m.view())
  assert.equal(first,5)
  assert.equal(all.indexOf(current),8)
  assert.equal(advance(-1,-1,5),4)
  assert.equal(advance(4,1,5),0)
  for(const area of [{x:-1536,y:-300,width:1536,height:820},{x:1440,y:200,width:350,height:425}]){
    const rect=popupBounds(area,19)
    assert(rect.x>=area.x && rect.y>=area.y)
    assert.equal(rect.x+rect.width,area.x+area.width-6)
    assert.equal(rect.y+rect.height,area.y+area.height-6)
  }
})
