import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
const root=fileURLToPath(new URL('../',import.meta.url))
if(!process.argv[2])throw Error('Missing UnrealEditor path')
const {SUPABASE_DB_URL,ADMIN_USERNAME,ADMIN_PASSWORD,...env}=process.env
const server=spawn(process.execPath,[join(root,'../aetherfall/server.mjs')],{
 env:{...env,PORT:'3000',AF_LOCAL_ONLY:'1',AF_LAUNCHER:'1',SAVE_DIR:join(root,'Saved/LocalWorld')},stdio:['pipe','pipe','inherit']})
let listening=false
server.stdout.on('data',chunk=>{
 process.stdout.write(chunk)
 if(chunk.toString().includes('Aetherfall listening on 3000'))listening=true
})
try{
 for(let n=0;n<120&&!listening&&server.exitCode===null;n++)await sleep(100)
 if(!listening)throw Error('Local server failed to start. Check port 3000.')
 const game=spawn(process.argv[2],[join(root,'Aetherfall.uproject'),'-game','-windowed','-ResX=1440','-ResY=900','-log'],{cwd:root,stdio:'inherit'})
 const [status]=await once(game,'exit')
 process.exitCode=status??1
}finally{
 if(server.exitCode===null)server.stdin.end('shutdown\n')
}
