import * as T from 'three'
// One HDR scene pass. Read back linear radiance, the depth buffer and its
// projection, keeping all grading and glare behind the native-resolution HUD.
export class Lens{
 constructor(renderer,detail){
   this.target=new T.WebGLRenderTarget(1,1,{
     type:T.HalfFloatType,depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),
     generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter
   })
   const scene=this.scene=new T.Scene()
   this.eye=new T.OrthographicCamera(-1,1,1,-1,0,1)
   this.u={source:{value:this.target.texture},depthMap:{value:this.target.depthTexture},
     proj:{value:null},inv:{value:null},cam:{value:null},sun:{value:new T.Vector3()},
     screen:{value:new T.Vector2()},stage:{value:0},haze:{value:0},day:{value:1},water:{value:0}}
   const mat=new T.ShaderMaterial({defines:{STEPS:detail===3?16:9,AO:detail===3?10:6},
     uniforms:this.u,depthWrite:false,depthTest:false,
     vertexShader:'varying vec2 st; void main(){st=uv; gl_Position=vec4(position.xy,0.,1.);}',
     fragmentShader:`
       uniform sampler2D source,depthMap;
       uniform mat4 proj,inv,cam;
       uniform vec3 sun;
       uniform vec2 screen;
       uniform float stage,haze,day,water;
       varying vec2 st;
       vec3 eyePoint(vec2 uv){
         float d=texture2D(depthMap,uv).x;
         vec4 p=inv*vec4(uv*2.-1.,d*2.-1.,1.);
         return p.xyz/p.w;
       }
       vec3 radiance(vec2 uv,float lod){return textureLod(source,uv,lod).rgb;}
       float occlusion(vec3 p,vec3 N){
         float sum=0.;
         vec2 delta=vec2(.94,.342);
         for(int i=0;i<AO;i++){
           float r=(float(i)+1.)/float(AO);
           vec3 v=eyePoint(st+delta*r*vec2(screen.y/screen.x,1.)*min(.072,.65/max(1.,-p.z)))-p;
           float len=length(v);
           sum+=max(0.,dot(v,N)/max(.001,len)-.14)*(1.-smoothstep(.05,.91,len));
           delta=mat2(-.737,.676,-.676,-.737)*delta;
         }
         return 1.-min(.56,1.48*sum/float(AO));
       }
       vec3 reflected(vec3 p,vec3 world,vec3 base){
         vec3 normal=normalize(vec3(.035*sin(world.z*37.+stage*2.),1.,.026*cos(world.x*19.-stage)));
         vec3 ray=reflect(normalize(p),normal*mat3(cam));
         if(ray.z>=0.)return base;
         for(int i=1;i<=STEPS;i++){
           float d=float(i)/float(STEPS);
           vec3 q=p+ray*(d*d*22.+.17);
           vec4 clip=proj*vec4(q,1.);
           vec2 uv=.5+.5*clip.xy/clip.w;
           if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))break;
           float gap=eyePoint(uv).z-q.z;
           if(gap>0.&&gap<.25+3.*d){
             float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
             return mix(base,radiance(uv,1.),.62*smoothstep(0.,.09,edge));
           }
         }
         return base;
       }
       void main(){
         vec3 p=eyePoint(st),world=(cam*vec4(p,1.)).xyz;
         vec3 N=normalize(cross(dFdx(p),dFdy(p))+vec3(0.,0.,.00000001));
         vec3 rgb=radiance(st,0.);
         if(p.z> -36.)rgb*=occlusion(p,N);
         if(water>.5&&abs(world.y+.082)<.002&&abs(world.z+6.6)<3.5)
           rgb=reflected(p,world,rgb);
         vec3 bloom=vec3(0.);
         for(int i=1;i<=5;i++){
           vec3 light=radiance(st,float(i));
           bloom+=max(light-.84,0.)*.087+light*.012;
         }
         // Integrate the unoccluded part of the solar beam through the mist.
         vec2 toSun=sun.xy-st;
         float dist=length(toSun*vec2(screen.x/screen.y,1.));
         float scatter=0.;
         if(sun.z>0.&&dist<1.16){
           for(int i=0;i<STEPS;i++){
             float u=(float(i)+.5)/float(STEPS);
             vec2 uv=st+toSun*u*.82;
             float depth=-eyePoint(clamp(uv,.001,.999)).z;
             scatter+=(1.-u*.73)*smoothstep(14.,55.,depth);
           }
           scatter*=sun.z/float(STEPS);
         }
         float fog=1.-exp(-min(65.,length(p))*(.0015+haze*.004)*exp(-.36*max(world.y,-1.)));
         rgb=mix(rgb,vec3(.55,.69,.83)*(.33+.52*day),fog);
         rgb+=vec3(1.,.735,.39)*day*(scatter*.34*exp(-dist*2.9)+sun.z*exp(-dist*7.)*.44);
         rgb+=bloom;
         float lum=dot(rgb,vec3(.244,.671,.085));
         rgb=max(vec3(0.),mix(vec3(lum),rgb,1.15)*1.055-.009);
         rgb*=mix(vec3(.91,.995,1.065),vec3(1.058,1.013,.944),smoothstep(.04,.85,dot(rgb,vec3(.3,.6,.1))));
         gl_FragColor=vec4(rgb,1.);
         #include <tonemapping_fragment>
         #include <colorspace_fragment>
       }`
   })
   this.quad=new T.Mesh(new T.PlaneGeometry(2,2),mat)
   scene.add(this.quad)
 }
 render(r,s,camera,sun,time,night,haze,river){
   const u=this.u,target=this.target,size=r.getDrawingBufferSize(u.screen.value)
   target.setSize(size.x,size.y)
   u.proj.value=camera.projectionMatrix;u.inv.value=camera.projectionMatrixInverse;u.cam.value=camera.matrixWorld
   const a=u.sun.value.copy(sun.position).sub(sun.target.position).transformDirection(camera.matrixWorldInverse)
   const strength=T.MathUtils.smoothstep(-a.z,.25,.86)
   if(strength>0)a.applyMatrix4(camera.projectionMatrix).multiplyScalar(.5).addScalar(.5)
   a.z=strength
   u.day.value=1-night;u.haze.value=+haze;u.water.value=+river;u.stage.value=time
   r.setRenderTarget(target)
   r.render(s,camera)
   r.setRenderTarget(null)
   r.render(this.scene,this.eye)
 }
 dispose(){
   this.target.dispose();this.quad.geometry.dispose();this.quad.material.dispose()
 }
}
