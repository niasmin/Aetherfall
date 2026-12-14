import {texture} from './texture.js'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
export const {sin,cos,PI}=Math
export const vec=(...a)=>new T.Vector3(...a)
export function group(parent,x=0,y=0,z=0){
 const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g
}
const mats=new Map()
export function mat(color,metalness=.06,roughness=.78,glow=0){
 const key=[color,metalness,roughness,glow].join()
 if(!mats.has(key))mats.set(key,new T.MeshStandardMaterial({color,metalness,roughness,emissive:glow?color:0,emissiveIntensity:glow,side:T.DoubleSide}))
 return mats.get(key)
}
const sphere=new T.SphereGeometry(1,16,12),cube=new T.BoxGeometry(),gem=new T.OctahedronGeometry(),pole=new T.CylinderGeometry(.65,1,1,12),spike=new T.ConeGeometry(1,1,10)
export function part(g,shape,m,x,y,z,a=1,b=1,c=1){
 const mesh=new T.Mesh(({o:sphere,b:cube,g:gem,p:pole,s:spike})[shape]||shape,m)
 mesh.position.set(x,y,z);mesh.scale.set(a,b,c);mesh.castShadow=true;mesh.receiveShadow=true;g.add(mesh);return mesh
}
// Collapse fixed components within each joint. Movable bones stay independent.
export function fuse(root){
 const byMaterial=new Map()
 for(const o of [...root.children])if(o.isMesh){
   o.updateMatrix()
   if(!byMaterial.has(o.material))byMaterial.set(o.material,[])
   const geom=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
   byMaterial.get(o.material).push(geom.applyMatrix4(o.matrix))
   root.remove(o)
 }
 for(const [m,geos] of byMaterial){
   const g=mergeGeometries(geos);g.userData.local=true
   part(root,g,m,0,0,0)
 }
}
export function release(root){
 root.removeFromParent()
 root.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.dispose();if(o.isInstancedMesh)o.dispose();if(o.geometry?.userData.local)o.geometry.dispose();if(o.material?.userData.local)o.material.dispose()})
}
const steel=mat(0x687789,.72,.31),gold=mat(0xecad51,.74,.28),boot=mat(0x261917),leather=mat(0x57321e),dark=mat(0x131926,.52,.46)
const accent=[0xa7161d,0x0b5443,0x473681]
const textiles=new Map()
function brocade(m){
 if(textiles.has(m))return textiles.get(m)
 const normalMap=texture('quatrefoil_jacquard_fabricnor_gl',true)
 normalMap.repeat.set(3,5)
 const fabric=new T.MeshStandardMaterial({map:texture('brocade'),normalMap,normalScale:new T.Vector2(.38,.38),roughness:.81,side:T.DoubleSide})
 fabric.onBeforeCompile=shader=>{
   shader.uniforms.dye={value:m.color}
   shader.fragmentShader='uniform vec3 dye;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
     #include <map_fragment>
     vec3 thread=diffuseColor.rgb;
     // Preserve the metallic stitching when the player changes the cloth dye.
     float embroidery=smoothstep(.035,.16,thread.g);
     diffuseColor.rgb=mix(dye*(thread.r*3.35)+thread.b*.44,thread*1.34,embroidery);
   `)
 }
 textiles.set(m,fabric)
 return fabric
}
function curve(g,m,r,...path){
 const line=new T.CatmullRomCurve3(path.map(p=>vec(...p)))
 return part(g,new T.TubeGeometry(line,14,r,6,false),m,0,0,0)
}
function trimRing(g,m,x,y,z,w,h,thickness){
 return part(g,new T.TorusGeometry(1,thickness,6,32),m,x,y,z,w,h,h).rotateX(PI/2)
}

// Loft anatomical sections or hard-surface profiles. Each ring is
// [height, half width, half depth, front/back offset, lateral offset].
function loft(rows,segments=24,sculpt){
 const mesh=new T.PlaneGeometry(1,1,segments,rows.length-1)
 const p=mesh.attributes.position
 for(let i=0;i<rows.length;i++){
   const [y,w,d,z=0,x=0]=rows[i]
   for(let j=0;j<=segments;j++){
     const a=2*PI*j/segments
     const pt=vec(x+sin(a)*w,y,z+cos(a)*d)
     if(sculpt)sculpt(pt,a,i)
     p.setXYZ(i*(segments+1)+j,pt.x,pt.y,pt.z)
   }
 }
 // The plane's first row is the profile's top.
 mesh.computeVertexNormals()
 return mesh
}
function bone(parent,name,x=0,y=0,z=0){
 const node=new T.Bone()
 node.name=name;node.position.set(x,y,z);parent.add(node)
 return node
}
function tunic(root,hips,spine,m){
 const g=loft([[1.59,.131,.117],[1.515,.304,.159],[1.38,.26,.162],[1.27,.224,.142],[1.14,.185,.131],[1.055,.192,.141],[.99,.219,.156],[.84,.246,.171]])
 const indices=[],weights=[]
 for(let i=0;i<g.attributes.position.count;i++){
   const w=T.MathUtils.smoothstep(g.attributes.position.getY(i),.97,1.34)
   indices.push(0,1,0,0);weights.push(1-w,w,0,0)
 }
 g.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4))
 g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
 g.userData.local=true
 const coat=new T.SkinnedMesh(g,m)
 root.add(coat);root.updateMatrixWorld(true)
 coat.bind(new T.Skeleton([hips,spine]))
 coat.castShadow=coat.receiveShadow=true
 coat.frustumCulled=false
}
// Build crown-to-temple locks with narrow, swept tips and varying strand width.
function headModel(head,cls,look){
 const skin=mat([0xd89f7d,0xb67a55,0xe6b497,0x925a41][(look.face||0)%4],.02,.67)
 const face=loft([[.183,.006,.006],[.175,.066,.07],[.142,.103,.111],[.106,.12,.132],[.062,.123,.137],[.033,.12,.14],[.017,.116,.133],[-.005,.117,.132],[-.026,.117,.132],[-.048,.108,.126,-.008],[-.064,.097,.118,-.013],[-.081,.09,.108,-.021],[-.096,.084,.101,-.032],[-.113,.074,.09,-.04],[-.134,.053,.069,-.063],[-.146,.032,.042,-.089],[-.151,.001,.001,-.104]],48,(p,a)=>{
   if(cos(a)>0)return
   const x=Math.abs(p.x),y=p.y
   p.z-=.022*Math.exp(-((x-.064)**2/.0014+(y+.032)**2/.0017))
   p.z+=.009*Math.exp(-((x-.05)**2/.0007+(y-.008)**2/.00024))
   p.z-=.035*Math.exp(-(x*x/.0003+(y+.036)**2/.0013))
   if(look.sex&&y<-.058)p.x*=.94
 })
 // Register the wider cheek in our portrait atlas to each half of the
 // sculpt. Landmarks are the pupil line, nose bridge, lips and chin.
 const portrait=look.sex?(cls===2?2:1):0
 const [cx,eyeY,span,mouthY,chinY,sign]=[[135,133,26,193,223,1],[171,145,24,203,228,-1],[138,146,25,203,227,1]][portrait]
 const uv=face.attributes.uv,v=face.attributes.position
 for(let i=0;i<v.count;i++){
   const y=v.getY(i),x=Math.abs(v.getX(i)),dx=x*span/.048
   const cy=y>-.081?eyeY+(.004-y)*(mouthY-eyeY)/.085:mouthY+(-.081-y)*(chinY-mouthY)/.07
   const shift=(cy-eyeY)*(portrait===1?.024:.107)
   uv.setXY(i,(cx+sign*dx+shift)/290,1-(cy-dx*.116)/290)
 }
 const makeUp=new T.MeshStandardMaterial({map:texture('face'+portrait),roughness:.84,color:[0xffffff,0xd7b4a3,0xffddbe,0xb07d67][(look.face||0)%4]})
 makeUp.userData.local=true
 part(head,face,makeUp,0,0,0)
 for(const s of [-1,1]){
   part(head,'o',skin,.116*s,-.013,.008,.018,.044,.026)
   part(head,'o',gold,.123*s,-.052,.011,.008,.014,.009)
 }
 const colors=[[0x807b76,0x958e84,0xaca59b,0xc9c5ba],[0x211412,0x3d241b,0x714225,0xa57043],[0x6b6379,0x9183a0,0xaea4c7,0xc0b9db]][cls].map(c=>mat(c,.09,.54))
 part(head,'o',colors[0],0,.082,.033,.131,.128,.137)
 for(const s of [-1,1])for(let j=0;j<13;j++){
   const f=j/12,q=.021*cos(j*3.4)
   const rows=[[.208-.038*f,.006,.012,-.024,f*s*.037],
     [.191-.044*f,.026,.032,-.098,(.052-.023*f)*s],
     [.143-.057*f,.031,.032,-.135+f*.005,(.083-.048*f)*s],
     [.097-.052*f,.025,.027,-.123,(.117-.055*f)*s],
     [.028+q,.016,.02,-.11,(.132-.036*f)*s],
     [-.068+q*.8-.057*f,.001,.002,-.06-.064*f,s*(.141-.034*f)]]
   part(head,loft(rows,7),colors[(j+2)%4],0,0,0)
 }
 const tails=[]
 for(let h=0;h<3;h++){
   const tail=bone(head,'locks'+h,0,.048,.075)
   tails.push(tail)
   for(let j=0;j<17;j++){
     const a=(j-8)*.184+.049*h,q=sin(a),c=cos(a)
     const l=.277+.081*c+.064*sin(j*13+h*2)+.053*(look.hair||0)+.036*cls
     const rows=[]
     for(let k=0;k<=13;k++){
       const t=k/13,x=q*(.116+.041*t)+.016*sin(t*8+a*1.7+h)+.04*t*t
       const z=c*(.126+t*.112)+.052*t-.061+.012*sin(t*11+j)+h*.016
       const w=.019*(1-t**2)+.001
       rows.push([.076-l*t,w,w*.62,z,x])
     }
     part(tail,loft(rows,6),colors[(j+2*h)%3],0,0,0)
   }
 }
 for(let i=0;i<36;i++){
   const a=(i-17.5)*.092,q=sin(a)
   const rows=[]
   for(let k=0;k<=13;k++){
     const t=k/13,r=sin(t*1.97),w=.019*sin(t*2.7)+.002
     rows.push([.206-.19*(1-cos(t*1.68))+.012*sin(i*2),w,w*.74,.046+.145*r*cos(a)+.007*cos(i),.15*q*r+.022*sin(t*4+i*.13)])
   }
   part(head,loft(rows,6),colors[(i*7)%4],0,0,0)
 }
 for(const s of [-1,1])for(let j=0;j<10;j++){
   const x=s*(.117+j*.002),y=.152+.036*cos(j*.7)
   part(head,loft([[y,.002,.002,-.003,.02*s],[.17,.036,.051,-.042,.074*s],[.105,.026,.044,-.063+j*.008,x],[.041,.016,.026,-.071+j*.012,x*1.09],[-.055,.012,.019,-.067+j*.013,x*1.12],[-.113-.012*j,.001,.001,-.064+j*.022,x]] ,8),colors[(j+1)%4],0,0,0)
 }
 for(const tail of tails)fuse(tail)
 fuse(head)
 return (t,bend)=>tails.forEach((tail,i)=>{
   tail.rotation.x=-bend*.76-.051*sin(t*2.5+i)
   tail.rotation.z=.048*sin(t*2+i*.7)+bend*.07
 })
}
function garment(chest,cloth){
 const nx=34,ny=25,geo=new T.PlaneGeometry(1,1,nx,ny),pos=geo.attributes.position
 geo.userData.local=true
 const cape=part(chest,geo,brocade(cloth),0,.49,.208)
 cape.frustumCulled=false
 // A chain of damped springs down each pleat transmits motion from the clasp.
 const angle=new Float32Array(ny+1),vel=new Float32Array(ny+1)
 return (dt,t,speed,wind)=>{
   const steps=Math.ceil(dt/.014),delta=dt/steps
   for(let n=0;n<steps;n++)for(let j=0;j<=ny;j++){
     const k=j/ny,target=.135+.88*speed+wind*.105+.105*k*sin(t*3-k*6)
     const pull=j?(angle[j-1]-angle[j])*102:0
     vel[j]+=((target-angle[j])*35+pull-10*vel[j])*delta
     angle[j]=T.MathUtils.clamp(angle[j]+vel[j]*delta,-.1,1.36)
   }
   let y=0,z=0
   for(let j=0;j<=ny;j++){
     const k=j/ny
     if(j){y-=1.265/ny*cos(angle[j]);z+=1.265/ny*sin(angle[j])}
     for(let i=0;i<=nx;i++){
       const x=i/nx-.5,f=x+.03*k*sin(t*3+k*5)
       const fold=(.027+.037*k)*cos(30*f+1.5*k)+.012*sin(48*f+2*k)
       pos.setXYZ(j*(nx+1)+i,x*(.485+.396*k)+k*k*(.061*sin(t*2+2*k)+wind*.053),y+.042*k*cos(x*11)+.02*k*k*sin(t*5+17*x),z+fold+k*k*.056*sin(t*4+10*x))
     }
   }
   pos.needsUpdate=true;geo.computeVertexNormals()
 }
}
export function humanoid(root,d){
 const cls=d.cls||0,style=d.style||{},look=d.look||{}
 const color=style.robe?[0,0x8d2033,0x00795a][style.robe]:accent[cls]
 const cloth=mat(new T.Color(color).offsetHSL((look.color||0)*.1,0,0).getHex(),.02,.9)
 const hide=new T.MeshStandardMaterial({map:texture('brown_leatherDiffuse'),normalMap:texture('brown_leathernor_gl',true),roughness:.66})
 hide.userData.local=true
 const plate=new T.MeshStandardMaterial({color:[0x637485,0x495944,0x564676][cls],metalness:.65,roughness:.36,normalMap:texture('medieval_blocks_06nor_gl',true),normalScale:new T.Vector2(.115,.115)})
 plate.userData.local=true
 const jewel=mat([0xff6519,0x16efb6,0x849aff][cls],.4,.24,2)
 const hips=bone(root,'hips',0,.964,0),chest=bone(hips,'spine',0,.102,0)
 const head=bone(chest,'head',0,.709,-.016)
 const animateHair=headModel(head,cls,look),arms=[],legs=[]
 tunic(root,hips,chest,hide)
 const mass=look.sex?.91:1
 part(chest,loft([[.506,.12,.102],[.456,.264,.173],[.362,.28,.193],[.306,.254,.181],[.24,.215,.154],[.19,.202,.142]],32,(p,a)=>{p.z*=1+.054*cos(12*a)}),plate,0,0,0,mass,1,1)
 for(let j=0;j<4;j++){
   const w=.207+.008*j,y=.215-j*.062
   part(chest,loft([[.047,w-.018,.133],[.021,w,.162],[-.04,w+.003,.168]]),j===3?hide:plate,0,y,0)
   trimRing(chest,j===3?gold:dark,0,y-.037,0,w+.003,.169,.035)
 }
 part(chest,'b',gold,0,.031,-.168,.1,.069,.026)
 part(chest,'o',jewel,0,.363,-.205,.026,.048,.015)
 part(chest,'p',boot,0,.537,0,.094,.17,.091)
 for(let j=0;j<3;j++){
   const collar=trimRing(chest,cloth,0,.465+j*.034,.015,.168-j*.017,.151-j*.007,.247)
   collar.rotation.order='ZXY';collar.rotation.z=.077*cos(j*4)
   trimRing(chest,gold,0,.454+j*.034,.015,.183-j*.017,.18-j*.007,.024)
 }
 for(const s of [-1,1]){
   curve(chest,gold,.009,[s*.221,.458,-.103],[s*.144,.376,-.167],[0,.285,-.192])
   curve(chest,gold,.004,[s*.231,.457,-.105],[s*.164,.335,-.154],[0,.27,-.186])
   for(let j=0;j<5;j++){
     const k=j*.019
     curve(chest,gold,.003,[.018*s,.343-k,-.194],[(.079+k*.31)*s,.365-k,-.187],[(.192-k)*s,.432-k,-.146])
   }
   // Three faulds, each narrowing into the next, with a raised fluted ridge.
   for(let j=0;j<3;j++){
     const shoulder=loft([[.127,.008,.008],[.103,.102,.12],[.059,.156,.168],[.009,.188,.19],[-.026,.196,.197],[-.044,.203,.20]],32,(v,a)=>{
       const flare=.019*cos(8*a)
       v.x*=1+flare;v.y+=s*v.x*.22-.035*cos(2*a)
     })
     const x=s*(.264+j*.039),y=.472-.075*j,scale=1-j*.18
     part(chest,shoulder,plate,x,y,0,scale,1,scale)
     for(const [row,rad,m] of [[5,.009,gold],[4,.006,dark],[3,.004,gold]]){
       const pts=[]
       for(let i=0;i<=32;i++){
         const a=vec().fromBufferAttribute(shoulder.attributes.position,row*33+i)
         pts.push([x+a.x*scale,y+a.y,a.z*scale])
       }
       curve(chest,m,rad,...pts)
     }
   }
   for(let i=0;i<5;i++){
     const x=s*(.253+i*.038),y=.472+.008*i,z=.202-.006*i*i
     part(chest,'o',gold,x,y,z,.01,.01,.009)
     curve(chest,i===0?gold:dark,.005,[x,y+.031,z-.01],[x+.006*s,y+.092,z*.67],[x-.026*s,y+.128-i*.009,.004])
   }
   // Mantle pins, inset stones and swept, chased borders.
   part(chest,'o',gold,s*.24,.491,.222,.047,.051,.021)
   part(chest,'o',jewel,s*.24,.491,.242,.023,.029,.012)
   for(let i=0;i<3;i++)curve(chest,gold,.006,[s*.248,.486,.235],[s*(.307+i*.01),.49+i*.016,.194],[s*(.43-i*.012),.499+i*.038,.117])
   if(style.wings)for(let i=0;i<8;i++)part(chest,'g',i%3?gold:jewel,s*(.39+i*.038),.214+i*.09,.26,.09,.63,.055).rotation.z=-s*(1.36-i*.104)
   const shoulder=bone(chest,'upperArm'+s,s*.302,.412,0)
   const elbow=bone(shoulder,'elbow'+s,0,-.324,0)
   const hand=bone(elbow,'hand'+s,0,-.308,0)
   arms.push([shoulder,elbow,hand])
   part(shoulder,loft([[0,.102,.111],[-.135,.099,.104],[-.218,.092,.093],[-.324,.069,.077]]),hide,0,0,0)
   for(let j=0;j<4;j++)trimRing(shoulder,j===2?gold:dark,0,-.154-j*.034,0,.103-j*.004,.102-j*.004,.069)
   part(elbow,'o',plate,0,-.011,.013,.091,.094,.089)
   part(elbow,loft([[0,.072,.07],[-.053,.097,.1],[-.169,.075,.081],[-.26,.056,.067],[-.3,.059,.071]]),plate,0,0,0)
   for(const y of [-.053,-.079,-.232,-.267])trimRing(elbow,y===-.079?dark:gold,0,y,0,y>-.1?.097:.064,y>-.1?.101:.071,.064)
   part(hand,'o',hide,0,-.021,0,.062,.078,.075)
   for(let j=0;j<4;j++)part(hand,'o',plate,s*.037,-.029+j*.019,-.044,.027,.015,.045)
   const upper=bone(hips,'thigh'+s,s*.124,0,0),knee=bone(upper,'knee'+s,0,-.442,0),foot=bone(knee,'foot'+s,0,-.411,0)
   legs.push([upper,knee,foot])
   part(upper,loft([[.05,.114,.135],[-.101,.116,.133],[-.21,.107,.118],[-.38,.089,.093],[-.444,.087,.091]]),dark,0,0,0)
   for(let i=0;i<3;i++){
     const w=.142-i*.009
     part(upper,loft([[.03,w-.025,.137],[-.058,w,.149]]),i===2?plate:hide,0,-.104*i,0)
     trimRing(upper,gold,0,-.104*i-.058,0,w,.15,.029)
   }
   for(let k=0;k<3;k++)for(const v of [-1,1])part(upper,'o',gold,.081*v,-.104*k-.031,-.118,.009,.009,.008)
   part(knee,loft([[.116,.074,.071,-.056],[.044,.106,.086,-.057],[-.02,.108,.097,-.058],[-.093,.076,.068,-.064],[-.136,.017,.021,-.098]]),plate,0,0,0)
   curve(knee,gold,.006,[-.092,.031,-.11],[0,.012,-.154],[.092,.031,-.11])
   part(knee,loft([[0,.086,.092],[-.078,.092,.101],[-.156,.096,.11,.018],[-.32,.065,.077],[-.43,.071,.075]]),plate,0,0,0)
   for(let j=0;j<3;j++)trimRing(knee,j===0?gold:hide,0,-.112-.117*j,.009,.098-.012*j,.114-.018*j,.084)
   part(foot,loft([[.066,.068,.081],[.009,.089,.121,-.025],[-.045,.1,.171,-.064],[-.081,.1,.175,-.066],[-.106,.096,.167,-.062]]),boot,0,0,0)
   for(let j=0;j<3;j++)part(foot,'o',j===1?gold:plate,0,-.049,-.17+j*.044,.095,.052,.067)
   for(const j of [-1,1])curve(knee,gold,.005,[.069*j,-.071,-.109],[.041*j,-.14,-.089],[.008*j,-.36,-.071])
 }
 if(style.aura){
   const tone=mat(style.aura===1?0xffaa42:0xad72fc,.26,.19,1.34)
   for(let i=0;i<12;i++)part(hips,'g',tone,cos(i*PI/6)*.45,-.675+.14*(i%5),sin(i*PI/6)*.45,.018,.051,.018)
 }
 const hand=arms[1][2]
 if(cls===0){
   part(hand,'b',gold,0,0,-.127,.306,.036,.042)
   part(hand,'g',steel,0,0,-.634,.067,.026,.562)
   part(hand,'b',gold,0,0,-.519,.012,.01,.76)
 }else if(cls===1){
   curve(hand,gold,.023,[0,.543,.29],[0,.318,.011],[0,0,-.054],[0,-.318,.011],[0,-.543,.29])
   part(hand,'b',dark,0,0,.29,.005,1.086,.005)
 }else{
   part(hand,'p',gold,0,.263,0,.028,1.75,.028)
   part(hand,'g',jewel,0,1.17,0,.088,.16,.089)
 }
 for(const g of [hips,chest,...arms.flat(),...legs.flat()])fuse(g)
 const cape=garment(chest,cloth)
 let velocity=0,bend=0,phase=0
 return (dt,t,speed,atk,wind)=>{
   phase+=dt*(5.7+speed*5.9)
   const gait=sin(phase)*speed
   hips.position.y=.964+.042*Math.abs(gait)+.005*sin(t*3)-atk*.062
   hips.rotation.y=gait*.09
   chest.rotation.set(-.12*speed-atk*.15,-gait*.19-atk*(cls===1?.34:.83),gait*.047)
   head.rotation.set(.11*speed+.02*sin(t*1.8),.07*sin(t*.87)+.21*atk,-gait*.033)
   arms.forEach(([arm,elbow,palm],i)=>{
     const s=i?1:-1
     arm.rotation.set(-s*gait*.57+(i?1.55:cls===1?1.42:.47)*atk,-s*.22*atk,s*(.156+.09*speed+.18*atk))
     elbow.rotation.x=.34+speed*.49+atk*(i?.26:.64)
     palm.rotation.x=-.3-speed*.36-atk*(cls===2?1.54:.93)
   })
   legs.forEach(([leg,knee,foot],i)=>{
     const s=i?1:-1,flex=Math.max(0,s*cos(phase))*speed
     leg.rotation.x=gait*s*.59+.11+.32*flex+.24*atk
     knee.rotation.x=-.16-flex*.97-.43*atk
     foot.rotation.x=.05-.33*gait*s+.11*flex
   })
   velocity+=((speed*.69+wind*.14-bend)*53-11*velocity)*dt;bend+=velocity*dt
   animateHair(t,bend)
   cape(dt,t,speed,wind)
 }
}
function wyrm(body,hide,eye){
 const sails=[],tail=[]
 const trim=mat(0xc8965a,.54,.4),boneMat=mat(0xf1dbb3,.24,.49)
 for(const s of [-1,1]){
   const wing=bone(body,'pinion'+s,.23*s,1.03,-.18)
   const membrane=new T.PlaneGeometry(1,1,36,16),v=membrane.attributes.position
   function point(u,k){
     const reach=.32+1.75*u
     const x=s*(reach-.25-.38*k*(1-u))
     const y=.22+.8*sin(u*2.28)+.24*u-k*(.37+.23*sin(PI*u))+.091*k*sin(u*PI*8)
     const z=-.18-.16*sin(u*PI)+k*(1.56-u)+.25*u
     return vec(x,y,z)
   }
   for(let i=0;i<v.count;i++){
     const a=point(v.getX(i)+.5,.5-v.getY(i))
     v.setXYZ(i,a.x,a.y,a.z)
   }
   membrane.computeVertexNormals()
   part(wing,membrane,hide,0,0,0)
   for(let j=0;j<=4;j++){
     const pts=[]
     for(let t=0;t<=8;t++)pts.push(point(j/4,t/8).toArray())
     curve(wing,trim,.019,...pts)
   }
   curve(wing,trim,.046,[0,0,0],...Array.from({length:11},(_,i)=>point(i/10,0).toArray()))
   curve(body,boneMat,.044,[.114*s,1.26,-.772],[.244*s,1.44,-.617],[.262*s,1.539,-.3])
   for(let i=0;i<6;i++)part(body,'s',boneMat,.113*s,.994,-.916+i*.056,.017,.087,.016).rotation.z=PI
   part(body,'o',eye,.161*s,1.15,-.924,.056,.031,.046)
   fuse(wing);sails.push(wing)
 }
 for(let i=0;i<9;i++)part(body,'s',i%2?trim:eye,0,1.29-i*.027,-.62+.14*i,.068,.24-i*.011,.11).rotation.x=.59
 let link=body
 for(let i=0;i<7;i++){
   const node=bone(link,'tail'+i,0,i?0:.75,i?.204:.55)
   const w=.15-i*.019
   part(node,'o',hide,0,0,.104,w,w,.183)
   part(node,'s',trim,0,w,.115,.031,.099,.051).rotation.x=.55
   tail.push(node);link=node
 }
 return (t,a)=>{
   sails.forEach((w,i)=>w.rotation.z=(i?1:-1)*(.22*sin(t*3.4)-a*.74))
   tail.forEach((n,i)=>n.rotation.y=.15*sin(t*2-i*.66))
 }
}
export function beast(root,d){
 const k=d.kind,body=group(root),legs=[]
 const eye=mat(0xff8f34,.05,.25,2.2)
 const palette=[0x88ad39,0xb57463,0x752717,0xb59b54,0xa4c3cd,0x2d81a8,0x463e5c,0xc99744,0x53287a,0x4189cb]
 const coat=mat(palette[Math.floor(k/3)]),fur=mat(k===1?0x776961:k===25?0x251d35:coat.color.getHex())
 const slime=[0,15,24].includes(k),bird=[19,21,23].includes(k),dragon=[5,8,27,29].includes(k)
 let flight
 if(slime){
   const jelly=mat(k?coat.color.getHex():0x73993b,.16,.19)
   part(body,'o',jelly,0,.36,0,.51,.42,.46)
   for(let j=0;j<10;j++){
     const a=j*PI/5
     part(body,'o',jelly,.379*cos(a),.124,.337*sin(a),.148,.128,.153)
     part(body,'o',mat(0xc5da63,.22,.34),.389*cos(a),.611+.038*sin(j*2),.341*sin(a),.022,.019,.019)
   }
   for(const x of [-.15,.15]){
     part(body,'o',dark,x,.406,-.439,.065,.083,.034)
     part(body,'o',eye,x,.406,-.471,.023,.036,.012)
   }
   part(body,'p',mat(0x28612a),0,.84,0,.021,.19,.018)
   for(const s of [-1,1])part(body,'o',mat(0x659d36),s*.11,.95,0,.171,.046,.082).rotation.z=s*.46
 }else if(d.boss&&!dragon||[4,6,7,10,12,18,22].includes(k)){
   const stone=mat(k===2?0x636050:coat.color.getHex(),.22,.67)
   const rock=new T.DodecahedronGeometry(1)
   part(body,rock,stone,0,1.31,0,.58,.66,.4)
   part(body,rock,stone,0,1.89,-.15,.32,.365,.324)
   for(const s of [-1,1]){
     for(const h of [.42,1.5])part(body,rock,stone,s*(h>1?.624:.26),h,0,.28,.48,.298)
     part(body,rock,stone,s*.74,.97,-.14,.26,.49,.3)
     part(body,'s',gold,s*.245,2.27,0,.087,.53,.095).rotation.z=-s*.51
     part(body,'o',eye,s*.134,1.93,-.433,.068,.03,.04)
     for(let i=0;i<5;i++)part(body,rock,k===2?mat(0x566223):gold,s*(.39+i*.08),1.88-.07*i,-.02,.106,.137,.191)
   }
   body.scale.setScalar(d.boss?1.64:.81)
 }else{
   part(body,'o',fur,0,.73,0,.317,.346,.68)
   part(body,'o',fur,0,.95,-.535,.298,.387,.285).rotation.x=-.5
   part(body,'o',fur,0,1.12,-.745,.238,.244,.27)
   part(body,'o',fur,0,1.022,-.954,.147,.123,.229)
   part(body,'o',dark,0,1.062,-1.146,.088,.058,.052)
   for(const s of [-1,1]){
     part(body,'s',fur,.15*s,1.365,-.71,.114,.316,.105).rotation.z=-s*.24
     if(bird)for(let i=0;i<7;i++)part(body,'g',coat,s*(.63+i*.1),1.108+i*.079,i*.13-.36,.136,1.151,.125).rotation.z=-s*.96
     for(const z of [-.412,.4]){
       const leg=group(body,s*.176,.7,z);legs.push(leg)
       part(leg,'o',fur,0,-.103,0,.129,.27,.186)
       part(leg,'p',fur,0,-.418,0,.063,.494,.071)
       part(leg,'o',fur,0,-.63,-.04,.077,.066,.123)
       fuse(leg)
     }
   }
   if(!dragon)part(body,'o',fur,0,.777,.867,.101,.126,.49).rotation.x=.34
   if(dragon){flight=wyrm(body,fur,eye);body.scale.setScalar(2.23)}
 }
 if(legs.length)for(const s of [-1,1])part(body,'o',eye,s*.122,1.15,-.956,.036,.024,.032)
 fuse(body)
 return (dt,t,speed,atk)=>{
   body.position.y=(bird?1.21+.2*sin(t*3):.032*sin(t*3))+speed*.081*Math.abs(sin(t*11))
   flight?.(t,atk)
   body.rotation.x=atk*.31
   legs.forEach((g,i)=>g.rotation.x=sin(t*12)*speed*(i===0||i===3?.7:-.7))
 }
}
