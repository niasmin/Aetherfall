import {readFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {inflateSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
const root=process.argv[2]||fileURLToPath(new URL('../',import.meta.url))
const json=path=>JSON.parse(readFileSync(join(root,'SourceArt',path)))
const materials=json('materials.json'),{hashes,images}=json('manifest.json')
for(const [file,hash] of Object.entries(images)){
 assert.equal(createHash('sha256').update(readFileSync(join(root,'SourceArt',file))).digest('hex'),hash,file)
}
for(const [i,m] of materials.entries()){
 assert.equal(m.id,i)
 for(const field of ['base','normal'])if(m[field])assert.ok(existsSync(join(root,'SourceArt',m[field])),m[field])
}
for(const [group,count] of [['hero',3],['enemy',30],['zone',12]])for(let id=0;id<count;id++){
 const name=group+id
 const buf=readFileSync(join(root,'Content/Realm',name+'.afm'))
 assert.equal(createHash('sha256').update(buf).digest('hex'),hashes[name],name)
 assert.equal(buf.toString('ascii',0,4),'AFM1')
 const data=inflateSync(buf.subarray(8),{maxOutputLength:67108864})
 assert.equal(data.length,buf.readUInt32LE(4))
 let p=4
 for(let i=0;i<data.readUInt32LE(0);i++){
   assert.ok(data.readUInt32LE(p)<materials.length)
   const v=data.readUInt32LE(p+4),f=data.readUInt32LE(p+8),a=data.readUInt32LE(p+12)
   assert.equal(a,group==='zone'?0:48)
   p+=40+v*32+f*4+a*28
 }
 assert.equal(p,data.length,name)
}
console.log('Verified 45 geometry files and',materials.length,'material definitions')
