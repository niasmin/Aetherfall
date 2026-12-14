// Exercise the same guest and combat protocol against an isolated local world.
import {spawn} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'
const save=mkdtempSync(join(tmpdir(),'aether-ue-'))
const server=spawn(process.execPath,[fileURLToPath(new URL('../../aetherfall/server.mjs',import.meta.url))],{
 env:{...process.env,AF_LOCAL_ONLY:'1',AF_LAUNCHER:'1',PORT:'0',SAVE_DIR:save,SUPABASE_DB_URL:'',ADMIN_USERNAME:'',ADMIN_PASSWORD:''},stdio:['pipe','pipe','inherit']})
const stopped=once(server,'exit')
try{
 const [line]=await once(server.stdout,'data')
 const port=String(line).match(/listening on (\d+)/)[1]
 const post=async(path,body)=>{
   const response=await fetch('http://127.0.0.1:'+port+'/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(5000)})
   assert.equal(response.status,200)
   return response.json()
 }
 const token=randomUUID().replaceAll('-','')
 let joined
 for(let cls=0;cls<3;cls++){
   const {key}=await post('connect',{})
   const poll=(...messages)=>post('poll',{key,messages})
   assert.equal((await poll())[0].type,'hello')
   const welcome=await poll({type:'join',cls,token,name:'Test'+cls})
   const id=welcome.find(x=>x.type==='welcome')?.id
   assert.ok(id)
   const state=async(...actions)=>{
     let messages=await poll(...actions)
     for(let n=0;n<24&&!messages.some(x=>x.type==='state');n++){
       await sleep(55);messages=await poll()
     }
     const result=messages.filter(x=>x.type==='state').at(-1)
     assert.ok(result);assert.equal(result.me.cls,cls)
     return result
   }
   const first=await state()
   assert.ok(first.enemies.length>0&&first.players.some(x=>x.id===id))
   if(joined)assert.ok(first.players.some(x=>x.id===joined.id))
   await state({type:'move',dx:1,dy:0})
   await sleep(240)
   const after=await state({type:'move',dx:0,dy:0})
   assert.ok(after.me.x>first.me.x)
   const target=after.enemies.sort((a,b)=>Math.hypot(a.x-after.me.x,a.y-after.me.y)-Math.hypot(b.x-after.me.x,b.y-after.me.y))[0]
   let snapshot=await state({type:'cast',target:target.id,slot:1})
   for(let i=0;i<70&&!snapshot.events.some(e=>e.id===id&&e.type==='cast');i++)snapshot=await state()
   assert.ok(snapshot.events.some(e=>e.id===id&&e.type==='cast'&&e.slot===1))
   snapshot=await state({type:'autoPlay'})
   for(let i=0;i<12&&!snapshot.me.autoPlay;i++)snapshot=await state()
   assert.ok(snapshot.me.autoPlay)
   assert.match(snapshot.me.autoTarget,/^e[01]-/)
   snapshot=await state({type:'autoPing'},{type:'move',dx:0,dy:0})
   for(let i=0;i<12&&snapshot.me.autoPlay;i++)snapshot=await state()
   assert.equal(snapshot.me.autoPlay,'')
   console.log('class',cls,'joined, shared state, moved, cast skill 1, enabled and interrupted Auto Play')
   if(!joined)joined={id,key}
   else await post('poll',{key,messages:[],close:true})
 }
 await post('poll',{key:joined.key,messages:[],close:true})
}finally{
 server.stdin.end()
 const [status]=await stopped
 assert.equal(status,0)
 rmSync(save,{recursive:true})
}
