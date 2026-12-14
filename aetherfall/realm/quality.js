export const presets={
 low:   {width:800, ratio:.92, shadow:640,  range:18, sparks:14, detail:0},
 medium:{width:1160,ratio:1.1, shadow:1024, range:23, sparks:26, detail:1},
 high:  {width:1600,ratio:1.4, shadow:2048, range:31, sparks:44, detail:2},
 ultra: {width:2304,ratio:1.8, shadow:3072, range:42, sparks:72, detail:3}
}
export function selectQuality(value,software,cores,ram){
 if(Object.hasOwn(presets,value))return value
 return software||cores<=4||ram<=3?'low':cores<8||ram<=4?'medium':'high'
}
// Ignore loading, background tabs and one-off stalls. Recovery is slower than reduction.
export class FrameBudget{
 scale=1
 frames=0
 elapsed=0
 fast=0
 sample(ms){
   if(!Number.isFinite(ms)||ms<=0||ms>250)return false
   this.elapsed+=ms
   if(++this.frames<48)return false
   const avg=this.elapsed/this.frames,previous=this.scale
   this.elapsed=this.frames=0
   this.fast=avg<20?this.fast+1:0
   if(avg>32)this.scale=Math.max(.65,this.scale-.1)
   else if(this.fast>=2){this.scale=Math.min(1,this.scale+.05);this.fast=0}
   return previous!==this.scale
 }
}
