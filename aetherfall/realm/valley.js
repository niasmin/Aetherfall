import * as T from 'three'
import {group,part,mat,fuse,PI,sin,cos} from './models.js'
import {texture} from './texture.js'

export const hasRiver=zone=>[0,1,5,6,9].includes(zone)
export const channel=x=>-6.6+.56*sin(x*.42)
export const riverWidth=x=>1.94+.42*sin(x*.68)
export function ford(x,z,y){
 const k=T.MathUtils.smoothstep(Math.abs(z-channel(x))-riverWidth(x),-.28,.67)
 // Stone causeway with sloping banks. Pedestrians can wade through the shallows.
 const path=T.MathUtils.smoothstep(Math.abs(x+1.08),1.52,2.3)
 return T.MathUtils.lerp(.118-.42*path,y,k)
}
function flow(clock,vertical){
 const m=new T.ShaderMaterial({
   side:T.DoubleSide,uniforms:{phase:clock,sky:{value:texture('alps_fieldtonemapped')}},
   defines:{FALL:vertical?1:0},
   vertexShader:`
     varying vec3 world;
     varying vec2 coords;
     void main(){
       coords=uv;
       vec4 p=modelMatrix*vec4(position,1.);
       world=p.xyz;
       gl_Position=projectionMatrix*viewMatrix*p;
     }`,
   fragmentShader:`
     varying vec3 world;
     varying vec2 coords;
     uniform float phase;
     uniform sampler2D sky;
     float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711,.005837))));}
     float noise(vec2 p){
       vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
       return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
     }
     void main(){
       vec3 c;
       #if FALL == 1
         vec2 q=vec2(coords.x*43.,coords.y*6.+phase*6.);
         float n=noise(q)*.46+noise(q*2.4)*.25+noise(q*.29)*.29;
         n+=.14*sin(16.*coords.y+4.*noise(q*.2)+phase*11.);
         if(n<.11+pow(abs(coords.x-.5)*2.,4.)*.62)discard;
         c=mix(vec3(.035,.112,.138),vec3(.88,1.1,1.17),n*n+pow(1.-coords.y,6.)*.64);
       #else
         vec2 q=world.xz;
         vec2 uv=q*vec2(2.,7.)+vec2(.97,.24)*phase;
         float ripple=noise(uv)+.53*noise(uv*2.12-phase*.66);
         vec3 N=normalize(vec3(.23*(ripple-.75),1.,.17*(noise(uv+7.)-.5)));
         vec3 V=normalize(cameraPosition-world),R=reflect(-V,N);
         vec2 sphere=vec2(atan(R.z,R.x)*.159155+.5,asin(clamp(R.y,-1.,1.))*.31831+.5);
         float fresnel=pow(1.-max(0.,dot(V,N)),3.);
         c=mix(vec3(.014,.133,.137)*(.62+ripple*.64),texture2D(sky,sphere).rgb,.25+.6*fresnel);
         float froth=1.-smoothstep(.012,.13,min(coords.y,1.-coords.y));
         froth+=1.-smoothstep(.4,1.7,length((q-vec2(7.1,-6.92))*vec2(.75,1.)));
         c+=vec3(.51,.68,.71)*smoothstep(.18,.87,froth*ripple);
         c+=vec3(5.,3.7,2.1)*pow(max(dot(R,normalize(vec3(-.36,.36,-1.))),0.),168.);
       #endif
       gl_FragColor=vec4(c,1.);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }`
 })
 m.userData.local=true;return m
}
export function valley(root,clock,river,lite,rand,stone,trim,gilt,lit,roof){
 const terrain=group(root)
 const crag=new T.MeshStandardMaterial({map:texture('rock_face_03Diffuse'),normalMap:texture('rock_face_03nor_gl',true),roughness:.89,color:0x96968b})
 crag.userData.local=true
 function cliff(x,y,z,w,h,d){
   const g=new T.IcosahedronGeometry(1,lite?1:3),v=g.attributes.position
   for(let i=0;i<v.count;i++){
     const a=v.getX(i),b=v.getY(i),c=v.getZ(i)
     const f=1+.12*cos(6*a+3*b)*sin(c*8+b*4)+.048*sin(19*c+11*a)
     v.setXYZ(i,a*f+.16*b,Math.min(.83+.11*a,b*f),c*f)
   }
   g.computeVertexNormals()
   part(terrain,g,crag,x,y,z,w,h,d).rotation.y=rand()*PI
 }
 for(let i=0;i<26;i++){
   const a=i*2*PI/26,x=55*sin(a),z=48*cos(a)
   if(z<0&&Math.abs(x)<15)continue
   cliff(x,-3,z,7+rand()*9,9+rand()*18,10)
 }
 // Distant keep and flanking turrets mark the route through the arch.
 for(const [x,z,h,r] of [[-2,-46,11,2.68],[1.64,-44,7.8,1.31],[-5.86,-45,9.5,1.52],[4.1,-47,5.77,1.04]]){
   const turret=new T.CylinderGeometry(.94,1,1,18)
   part(terrain,turret,stone,x,h/2,z,r,h,r)
   part(terrain,turret,trim,x,h,z,r*1.17,.43,r*1.17)
   part(terrain,'s',roof,x,h+r*1.34,z,r*1.21,r*2.84,r*1.21)
   part(terrain,'p',gilt,x,h+r*2.78,z,.044,1.51,.044)
   for(let k=-1;k<=1;k++)part(terrain,'b',lit,x+k*r*.44,h-1.03,z+r*(.955-.1*k*k),.16,.89,.13)
 }
 if(river){
   for(const s of [-1,1]){
     for(let i=0;i<11;i++){
       const x=s*(5+rand()*6),r=rand()*.92+.41
       cliff(x,-.4,channel(x)+(i%2?1:-1)*riverWidth(x),r,r*(1+rand()),r)
     }
     for(let i=0;i<4;i++){
       const x=-1.08+s*1.62,z=-8.48+1.18*i
       part(terrain,'b',trim,x,-.093,z,.34,.69,1.17)
       if(i===0||i===3){
         part(terrain,'b',stone,x,.25,z,.4,.84,.41)
         part(terrain,'b',trim,x,.68,z,.47,.104,.47)
         part(terrain,'p',gilt,x,.81,z,.14,.21,.14)
         part(terrain,'o',lit,x,.967,z,.095,.126,.095)
       }
     }
   }
   spray(root,clock,rand,lite)
   cliff(7.6,1.01,-9.06,2.58,3.5,1.68)
   cliff(8.87,.87,-7.84,1.27,4.4,1.23)
   cliff(5.71,.88,-8.41,1.03,3.25,1.01)
   const plane=new T.PlaneGeometry(1,1,128,1),p=plane.attributes.position,uv=plane.attributes.uv
   for(let i=0;i<p.count;i++){
     const x=(uv.getX(i)-.5)*74
     p.setXYZ(i,x,-.082,channel(x)+(uv.getY(i)*2-1)*riverWidth(x))
   }
   const falls=new T.PlaneGeometry(1,1,14,18),pos=falls.attributes.position
   for(let i=0;i<pos.count;i++){
     const u=pos.getX(i),v=.5+pos.getY(i)
     pos.setXYZ(i,7.08+u*(2.36-v)+.09*sin(9*v),-.24+4.32*v+.19*v*sin(14*u),-6.71-1.14*(1.-Math.sqrt(1.-v))-.26*u+.082*sin(32*u))
   }
   for(const g of [plane,falls]){
     g.userData.local=true
     const mesh=part(root,g,flow(clock,g===falls),0,0,0)
     mesh.castShadow=mesh.receiveShadow=false
   }
 }
 fuse(terrain)
}
// Short-lived ballistic mist where the cascade strikes the pool.
function spray(parent,clock,rand,lite){
 const g=new T.BufferGeometry(),points=[]
 for(let i=0;i<(lite?58:205);i++)points.push(rand(),rand(),rand())
 g.setAttribute('position',new T.Float32BufferAttribute(points,3))
 const m=new T.ShaderMaterial({
   transparent:true,depthWrite:false,uniforms:{phase:clock},
   vertexShader:`
     uniform float phase;
     varying float fade;
     void main(){
       float t=fract(position.y+phase*(.68+position.z*.75));
       vec3 p=vec3(7.1+(position.x-.5)*(2.1+t),-.09+t*(1.-t)*(1.19+1.95*position.z),-6.78+position.z*t*1.4);
       fade=sin(t*3.14159);
       vec4 v=modelViewMatrix*vec4(p,1.);
       gl_Position=projectionMatrix*v;
       gl_PointSize=clamp((108.+position.x*286.)/max(1.,-v.z),2.,72.);
     }
   `,
   fragmentShader:`
     varying float fade;
     void main(){
       float halo=1.-smoothstep(.0,.5,length(gl_PointCoord-.5));
       gl_FragColor=vec4(.7,.86,.93,fade*halo*.31);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }
   `
 })
 m.userData.local=g.userData.local=true
 const foam=new T.Points(g,m)
 foam.frustumCulled=false;parent.add(foam)
}
