import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {FrameBudget,selectQuality,presets} from '../realm/quality.js'
import {spell,castColor} from '../realm/magic.js'
import {height,landscape} from '../realm/landscape.js'
import {humanoid,release,beast} from '../realm/models.js'
import {channel} from '../realm/valley.js'

test('quality selection honors overrides and scales resolution in bounded windows',()=>{
 for(const key of Object.keys(presets))assert.equal(selectQuality(key,true,1,1),key)
 assert.equal(selectQuality('auto',false,8,8),'high')
 assert.equal(selectQuality('auto',false,6,4),'medium')
 assert.equal(selectQuality('auto',true,8,8),'low')
 const budget=new FrameBudget()
 for(let i=0;i<200;i++)budget.sample(10000)
 assert.equal(budget.scale,1)
 for(let i=0;i<720;i++)budget.sample(41)
 assert.equal(budget.scale,.65)
 for(let i=0;i<960;i++)budget.sample(16)
 assert.equal(budget.scale,1)
})
test('crossing stays dry and the riverbed is shallow',()=>{
 for(let x=-30;x<30;x+=.1){
   const y=height(x,channel(x),true)
   if(Math.abs(x+1.08)<1.5)assert.ok(y>0)
   if(Math.abs(x+1.08)>2.4)assert.ok(y<-.082&&y>-.34)
 }
})
test('forest cells stream and character rigs deform without changing animation state',t=>{
 globalThis.window={}
 t.after(()=>delete globalThis.window)
 t.mock.method(T.TextureLoader.prototype,'load',()=>new T.Texture())
 const scene=new T.Scene(),land=landscape(scene,0,true,18)
 const cells=()=>land.root.children.filter(o=>o.isInstancedMesh)
 const first=cells()
 land.stream(29,18)
 assert.ok(first.some(m=>!m.parent))
 land.stream(0,0)
 // A retention margin avoids oscillation on a cell boundary.
 const steady=cells().length
 for(let i=0;i<3;i++){land.stream(29,18);land.stream(0,0)}
 assert.equal(cells().length,steady)
 release(land.root)
 for(let cls=0;cls<3;cls++){
   const model=new T.Group()
   const step=humanoid(model,{cls,look:{sex:cls%2,hair:1}})
   const skin=model.children.find(o=>o.isSkinnedMesh)
   assert.equal(skin.skeleton.bones[1].name,'spine')
   const elbow=model.getObjectByName('elbow1')
   step(.016,1,0,0,.2)
   const start=elbow.rotation.x
   step(.016,1.016,1,.84,.3)
   assert.notEqual(elbow.rotation.x,start)
   const bounds=new T.Box3().setFromObject(model)
   assert.ok(Number.isFinite(bounds.max.z))
   release(model)
 }
 const model=new T.Group(),animate=beast(model,{kind:5,boss:true})
 animate(.02,1,0,.4)
 assert.ok(model.getObjectByName('pinion1').rotation.z)
 assert.ok(model.getObjectByName('tail6').rotation.y)
})
test('all skill bursts, melee trails, critical hits and healing clean up',()=>{
 const scene=new T.Scene()
 for(const cls of [0,1,2])for(const slot of [0,1,2,3,4,5]){
   const d={cls}
   for(const e of [{type:'cast',slot},{type:'hit',value:-53},{type:'hit',value:85,crit:true},{type:'level'}]){
     assert.ok(Number.isFinite(castColor(d,e)))
     const effect=spell(scene,new T.Vector3(),new T.Vector3(4,0,-7),d,e,presets.high)
     for(const k of [0,.35,.97])effect.step(k)
     assert.ok(Number.isFinite(new T.Box3().setFromObject(effect.root).max.x))
     effect.dispose()
     assert.equal(scene.children.length,0)
   }
 }
})
