// Convert V15 directly into UE centimetres, with transform clips per rigid part.
// Run from the repo root. No browser, GPU, or remote asset service required.
import {createRequire} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {deflateSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {landscape} from '../../aetherfall/realm/landscape.js'
import {humanoid,beast} from '../../aetherfall/realm/models.js'
import {classes,zones,enemies} from '../../aetherfall/public/data.js'
const req=createRequire(new URL('../../aetherfall/package.json',import.meta.url))
const T=await import(pathToFileURL(req.resolve('three').replace(/three\.cjs$/, 'three.module.js')).href)
const dest=process.argv[2]||fileURLToPath(new URL('../',import.meta.url))
const assets=fileURLToPath(new URL('../../aetherfall/public/art/',import.meta.url))
const output=join(dest,'Content/Realm'),art=join(dest,'SourceArt')
mkdirSync(output,{recursive:true});mkdirSync(art,{recursive:true})
globalThis.window={}
T.TextureLoader.prototype.load=function(path){
 const t=new T.Texture();t.name=path.replace(/^art\//,'').replace(/\.webp$/,'');return t
}
const catalog=[],hashes={},materialKeys=new Map(),images=new Map()
const image=(id,normal=false,mask=false)=>{
 if(!id)return ''
 if(!images.has(id)){
   const file=id+(mask?'.png':'.jpg')
   const args=[join(assets,id+'.webp'),'-resize',mask?'512x512>':'1024x1024>']
   if(mask)args.push('-strip','-define','png:exclude-chunks=date,time')
   if(!mask)args.push('-quality',normal?'92':'89')
   execFileSync(process.env.MAGICK||(process.platform==='win32'?'magick':'convert'),[...args,join(art,file)])
   images.set(id,file)
 }
 return images.get(id)
}
function material(m,road){
 const map=road?'grassy_cobblestoneDiffuse':m.map?.name
 const normal=road?'grassy_cobblestonenor_gl':m.normalMap?.name
 const key=JSON.stringify([map,normal,!!m.alphaTest])
 if(!materialKeys.has(key)){
   const id=catalog.length
   catalog.push({id,base:image(map,false,!!m.alphaTest),normal:image(normal,true),masked:!!m.alphaTest})
   materialKeys.set(key,id)
 }
 return materialKeys.get(key)
}
const u32=v=>{const b=Buffer.alloc(4);b.writeUInt32LE(v);return b}
const floats=a=>{
 if(!a.every(Number.isFinite))throw Error('Invalid float')
 return Buffer.from(new Float32Array(a).buffer)
}
const p=new T.Vector3(),n=new T.Vector3(),normal=new T.Matrix3()
const q=new T.Quaternion(),scale=new T.Vector3()
function pose(matrix){
 matrix.decompose(p,q,scale)
 // X forward, Y right, Z up. The axis conversion has negative determinant.
 return [-100*p.z,100*p.x,100*p.y,q.z,-q.x,-q.y,q.w]
}
function exportMesh(name,root,animate=null,floor=null){
 const parts=[],blocks=[]
 if(animate)for(let i=0;i<12;i++)animate(.016,i*.016,0,0,.5)
 root.updateMatrixWorld(true)
 root.traverse(o=>{
   if(!o.isMesh)return
   const g=o.geometry,idx=g.index?.array
   const count=idx?.length??g.attributes.position.count
   const mat=o.material,atlas=mat.map
   const color=mat.color?.clone()||new T.Color(mat.defines?.FALL?0x88bdda:0x2a7989)
   if(atlas?.name==='brocade'&&name==='hero1')color.set(0x7de5ad)
   if(atlas?.name==='brocade'&&name==='hero2')color.set(0xaba2ff)
   const section=road=>({
     id:material(mat,road),color,rough:mat.isShaderMaterial ? .13 : mat.roughness??.78,
     metal:mat.metalness??0,light:mat.emissiveIntensity&&mat.emissive?.getHex()?mat.emissiveIntensity:0,
     verts:[],indices:[],o,delta:[],rest:o.matrixWorld.clone().invert()
   })
   const basic=section(false),paved=o===floor?section(true):null
   const matrix=new T.Matrix4()
   for(let k=0;k<(o.isInstancedMesh?o.count:1);k++){
     if(o.isInstancedMesh){o.getMatrixAt(k,matrix);matrix.premultiply(o.matrixWorld)}
     else matrix.copy(o.matrixWorld)
     normal.getNormalMatrix(matrix)
     const seen=new Map()
     for(let i=0;i<count;i+=3){
       let s=basic
       if(paved){
         const a=g.attributes.position,j=idx[i],x=a.getX(j),z=a.getZ(j)
         if(Math.min(Math.abs(x-1.75*Math.sin(z*.36)),Math.abs(z-1.3*Math.sin(x*.29)))<1.53)s=paved
       }
       for(let l=i;l<i+3;l++){
         const j=idx?idx[l]:l,key=s===basic?j:-1-j
         if(!seen.has(key)){
           p.fromBufferAttribute(g.attributes.position,j).applyMatrix4(matrix)
           if(mat.isShaderMaterial){
             if(mat.defines?.FALL)n.set(-.16,.24,1).normalize()
             else{
               // Carry the surface under the bank instead of leaving open seams.
               p.z+=g.attributes.uv.getY(j)>.5 ? .82 : -.82
               n.set(0,1,0)
             }
           }
           else n.fromBufferAttribute(g.attributes.normal,j).applyMatrix3(normal).normalize()
           const uv=g.attributes.uv,repeat=s===paved?49.32:atlas?.repeat.x||1
           seen.set(key,s.verts.length/8)
           s.verts.push(-p.z*100,p.x*100,p.y*100,-n.z,n.x,n.y,uv.getX(j)*repeat,(1-uv.getY(j))*repeat)
         }
         s.indices.push(seen.get(key))
       }
     }
   }
   for(const s of [basic,paved])if(s?.indices.length)parts.push(s)
 })
 if(animate){
   for(let clip=0;clip<3;clip++)for(let i=0;i<16;i++){
     const t=i/16,speed=clip===1?1:0
     animate(clip===1?Math.PI*2/(16*11.6):.032,t,speed,clip===2?Math.sin(Math.PI*t):0,.54)
     root.updateMatrixWorld(true)
     for(const part of parts)part.delta.push(...pose(new T.Matrix4().multiplyMatrices(part.o.matrixWorld,part.rest)))
   }
 }
 blocks.push(u32(parts.length))
 for(const s of parts){
   blocks.push(u32(s.id),u32(s.verts.length/8),u32(s.indices.length),u32(s.delta.length/7),
     floats([...s.color.toArray(),s.rough,s.metal,s.light]),floats(s.verts),Buffer.from(new Uint32Array(s.indices).buffer),floats(s.delta))
 }
 const raw=Buffer.concat(blocks)
 const file=Buffer.concat([Buffer.from('AFM1'),u32(raw.length),deflateSync(raw,{level:5})])
 writeFileSync(join(output,name+'.afm'),file)
 hashes[name]=createHash('sha256').update(file).digest('hex')
 console.log(name,parts.length,raw.length,file.length)
}
for(let i=0;i<zones.length;i++){
 const g=new T.Scene(),world=landscape(g,i,true,65)
 exportMesh('zone'+i,g,null,world.floor)
}
for(let cls=0;cls<classes.length;cls++){
 const g=new T.Group()
 exportMesh('hero'+cls,g,humanoid(g,{cls,look:{sex:cls===0?0:1}}))
}
for(let kind=0;kind<enemies.length;kind++){
 const g=new T.Group()
 exportMesh('enemy'+kind,g,beast(g,{kind,boss:kind%3===2||kind===27}))
}
writeFileSync(join(art,'materials.json'),JSON.stringify(catalog,null,2))
writeFileSync(join(art,'manifest.json'),JSON.stringify({version:1,hashes,images:Object.fromEntries([...images.values()].map(file=>[file,createHash('sha256').update(readFileSync(join(art,file))).digest('hex')]))},null,2))
