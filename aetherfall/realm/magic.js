import * as T from 'three'
import {vec,group,part,PI,sin,cos,release} from './models.js'

const colors=[0xffab40,0x46fcb7,0x9fc3ff]
export function castColor(d,e){
 if(e.type==='hit')return e.value<0?0x67ff9f:e.crit?0xff6433:0xffce77
 if(e.type==='level'||e.type==='stars')return 0xffda65
 if(d?.kind!=null)return 0xff5438
 if(d?.cls===2)return [0xc697ff,0xff6324,0x64dcff,0x6fffb0,0xff914b][e.slot]||0xc688ff
 return colors[d?.cls]||0xff8343
}
function radiance(color){
 const m=new T.MeshBasicMaterial({color,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending})
 m.color.multiplyScalar(2.7)
 m.userData.local=true
 return m
}
function streak(parent,color,pts,r){
 const geo=new T.TubeGeometry(new T.CatmullRomCurve3(pts),Math.max(16,pts.length*2),r,5,false)
 geo.userData.local=true
 const o=part(parent,geo,radiance(color),0,0,0)
 o.castShadow=o.receiveShadow=false
 return o
}
function embers(parent,color,count){
 const geom=new T.BufferGeometry(),v=[],rate=[]
 for(let i=0;i<count;i++){
   const a=i*2.4,r=.16+Math.random()*.84
   v.push(cos(a)*r,Math.random(),sin(a)*r);rate.push(.5+Math.random())
 }
 geom.setAttribute('position',new T.Float32BufferAttribute(v,3))
 geom.setAttribute('rate',new T.Float32BufferAttribute(rate,1))
 const m=new T.ShaderMaterial({
   uniforms:{age:{value:0},tint:{value:new T.Color(color)},radius:{value:1}},
   transparent:true,blending:T.AdditiveBlending,depthWrite:false,
   vertexShader:`
    attribute float rate;
    uniform float age,radius;
    varying float alpha;
    void main(){
      float t=age*rate;
      vec3 p=position;
      p.xz*=radius*(.12+t*1.45);
      p.y=.42+(.68+2.4*p.y)*t-2.03*t*t;
      vec4 q=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*q;
      alpha=max(0.,1.-t);
      gl_PointSize=clamp(69.*alpha*rate/max(-q.z,.1),1.,29.);
    }`,
   fragmentShader:`
    uniform vec3 tint;
    varying float alpha;
    void main(){
      vec2 d=gl_PointCoord*2.-1.;
      float r=dot(d,d);
      gl_FragColor=vec4(tint*(.36+4.6*exp(-r*21.)),max(0.,1.-r)*alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
 })
 m.userData.local=geom.userData.local=true
 const points=new T.Points(geom,m)
 points.frustumCulled=false;parent.add(points)
 return m.uniforms
}
// All spell visuals follow the server's cast point and hit events.
export function spell(scene,from,to,d,e,profile){
 const root=group(scene),color=castColor(d,e),cast=e.type==='cast',ice=d?.cls===2&&e.slot===2
 const attack=cast&&d?.cls===0,jolt=cast&&d?.cls===2&&e.slot===0
 const range=from.distanceTo(to),ranged=cast&&range>3
 const centre=ranged?to:from
 const intensity=e.slot||e.crit||e.type==='level'?1:.57
 const bursts=group(root),spark=embers(bursts,color,Math.ceil(profile.sparks*intensity))
 spark.radius.value=e.type==='hit'?.69:1.6*intensity
 bursts.position.copy(centre)
 const arcs=[]
 if(attack||e.type==='level'||e.type==='stars'){
   for(let j=0;j<(e.slot===4?3:1);j++){
     const pts=[]
     for(let i=0;i<31;i++){
       const k=i/30,a=PI*(k*1.49-.73),r=(1.22+k*.74)*(.7+intensity*.45)
       pts.push(vec(r*sin(a),.44+1.09*k,r*-cos(a)))
     }
     const slash=streak(bursts,color,pts,.028)
     slash.rotation.y=Math.atan2(from.x-to.x,from.z-to.z)+j*2.09
     slash.userData.yaw=slash.rotation.y;arcs.push(slash)
   }
 }
 if(ice)for(let i=0;i<9;i++){
   const a=i*2.4,r=.47+(i%4)*.29
   const g=new T.OctahedronGeometry()
   g.userData.local=true
   const shard=part(bursts,g,radiance(color),cos(a)*r,.28,sin(a)*r,.14,.78,.14)
   shard.rotation.z=cos(a)*.57;shard.castShadow=false;arcs.push(shard)
 }
 if(jolt){
   const points=[]
   for(let i=0;i<=14;i++){
     const k=i/14,v=from.clone().lerp(to,k)
     v.y+=1.26-.52*k
     if(i&&i<14){v.x+=.39*sin(i*17);v.y+=.27*cos(i*15)}
     points.push(v)
   }
   arcs.push(streak(root,color,points,.03))
 }
 if(cast&&e.slot===4&&d?.cls!==0)for(let i=0;i<7;i++){
   const x=1.37*sin(i*2.41),z=1.37*cos(i*2.41)
   arcs.push(streak(bursts,color,[vec(x+1,5,z),vec(x+.4,2,z),vec(x,.16,z)],.02))
 }
 const trail=ranged&&!jolt?streak(root,color,[vec(0,0,0),vec(0,0,.62),vec(0,0,1.28)],.038):null
 return {root,dispose:()=>release(root),step(k){
   spark.age.value=k
   if(trail){
     trail.position.lerpVectors(from,to,Math.min(1,k*3.2));trail.position.y+=1+.41*sin(k*PI*3)
     trail.lookAt(to.x,to.y+.9,to.z);trail.visible=k<.31
   }
   for(const arc of arcs){
     arc.material.opacity=Math.max(0,1-k*(jolt?3:1.38))*intensity
     if(attack)arc.rotation.y=arc.userData.yaw-3.8*Math.min(k,.58)
     if(ice)arc.scale.y=.02+1.12*sin(PI*k)
   }
 }}
}
