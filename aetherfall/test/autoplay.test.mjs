import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createSimulation} from '../public/simulation.js'

function session(cls=0){
  let state, saved, time=1800000000000
  const socket={}
  const world=createSimulation({
    randomUUID,now:()=>time,saveFile:()=>cls,readSave:()=>saved,writeSave:(_,data)=>{saved=data},
    send:(_,msg)=>{if(msg.type==='state')state=msg}
  })
  const join=()=>world.join(socket,{token:randomUUID(),name:'Auto',cls})
  join()
  return {
    p:socket.player, send:(type,data)=>world.order(socket.player,{type,...data}),
    tick(){time+=50;world.update();return state},
    reconnect(){world.disconnect(socket.player);join()}
  }
}

for(let cls=0;cls<3;cls++)test('Auto Play fights, retargets and earns XP for class '+cls,()=>{
  const {tick,send,p}=session(cls)
  assert.equal(tick().me.autoPlay,'')
  send('autoPlay')
  const victims=new Set(),slots=new Set()
  for(let i=0;i<140;i++){
    if(i%20===0)send('autoPing')
    const {me,events}=tick()
    assert.ok(me.autoPlay)
    if(me.autoTarget){
      assert.match(me.autoTarget,/^e[01]-/)
      victims.add(me.autoTarget)
    }
    for(const event of events)if(event.type==='cast'&&event.id===p.id)slots.add(event.slot)
  }
  assert.ok(victims.size>=2)
  assert.ok(slots.has(0)&&slots.has(1)&&slots.has(2))
  assert.ok(p.xp>0||p.lv>1)
  assert.equal(p.potions,5)
  send('autoPlay')
  assert.equal(tick().me.autoPlay,'')
})

test('Approach uses normal movement, manual orders cancel with no queued attacks',()=>{
  const {tick,send,p}=session()
  p.mp=0
  send('autoPlay')
  assert.equal(tick().me.autoPlay,'chase')
  assert.ok(Math.abs(Math.hypot(p.x-1050,p.y-700)-225/20)<.001)
  send('move',{dx:0,dy:0})
  const start=p.x
  for(let i=0;i<25;i++){
    const {me,events}=tick()
    assert.equal(me.autoPlay,'')
    assert.equal(p.x,start)
    assert.ok(!events.some(e=>e.type==='cast'&&e.id===p.id))
  }
  send('autoPlay')
  send('cast',{slot:0})
  assert.equal(tick().me.autoPlay,'')
  send('autoPlay')
  send('autoPlay',{stop:true})
  send('autoPing')
  assert.equal(tick().me.autoPlay,'')
})

test('A missing heartbeat, new session, death and non-field zones cannot keep hunting',()=>{
  const {tick,send,p,reconnect}=session()
  send('autoPlay')
  for(let i=0;i<81;i++)tick()
  send('autoPing')
  assert.equal(tick().me.autoPlay,'')
  p.dead=1
  send('autoPlay')
  assert.equal(tick().me.autoPlay,'')
  send('revive')
  for(const zone of [9,10,11]){
    p.zone=zone
    send('autoPlay')
    assert.equal(p.hunt,null)
  }
  p.zone=0
  send('autoPlay')
  assert.ok(tick().me.autoPlay)
  reconnect()
  assert.equal(tick().me.autoPlay,'')
  send('autoPlay')
  send('travel',{zone:9})
  const {me}=tick()
  assert.equal(me.zone,9)
  assert.equal(me.autoPlay,'')
})

test('Mage uses healing only when unlocked and injured',()=>{
  const {tick,send,p}=session(2)
  p.lv=2
  p.hp=60
  send('autoPlay')
  assert.ok(tick().events.some(e=>e.type==='cast'&&e.id===p.id&&e.slot===3))
  assert.ok(p.hp>100)
})

test('A long rendering stall consumes only one simulation tick and does not drop Auto Play',()=>{
  let now=1800000000000
  const socket={}
  const world=createSimulation({
    randomUUID,now:()=>now,saveFile:()=>0,readSave:()=>null,writeSave:()=>{},send:()=>{}
  })
  world.join(socket,{token:randomUUID(),name:'Slow',cls:0})
  world.order(socket.player,{type:'autoPlay'})
  now+=10000
  world.update()
  assert.ok(socket.player.hunt)
  world.order(socket.player,{type:'autoPing'})
  for(let i=0;i<79;i++)world.update()
  assert.ok(socket.player.hunt)
  world.update()
  assert.equal(socket.player.hunt,null)
})

test('Hunting beside the zone boss skips it and keeps the original search radius',()=>{
  const {tick,send,p}=session()
  p.x=1550
  p.y=330
  send('autoPlay')
  const {me}=tick()
  assert.match(me.autoTarget,/^e[01]-/)
  assert.equal(p.hunt.x,1550)
  assert.equal(p.hunt.y,330)
  p.hunt.target.x=300
  p.hunt.target.y=800
  assert.notEqual(tick().me.autoTarget,me.autoTarget)
})
