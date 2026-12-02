// Run in a headed, foreground browser. These are fixture frame intervals, not game FPS.
import {mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {platform,release} from "node:os";
const repo=process.env.PILOT_ORIGIN??"http://127.0.0.1:5174";
const out=resolve(process.env.PILOT_OUT??"artifacts/song-xanh-renderer-pilot");
const repeats=Number(process.env.PILOT_REPEATS??3),seconds=Number(process.env.PILOT_SECONDS??12);
if(!Number.isInteger(repeats)||repeats<1||repeats>6||!Number.isFinite(seconds)||seconds<2||seconds>20)
 throw Error("Use 1–6 repetitions and a sweep lasting 2–20 seconds.");
const size={width:1280,height:720};
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??"playwright");
const browser=await chromium.launch({channel:process.env.PILOT_CHANNEL??"chrome",headless:false});
const result={platform:platform(),os:release(),browser:browser.version(),viewport:size,seconds,runs:[],error:null};
await mkdir(out,{recursive:true});
try{
 for(let i=0;i<repeats;i++){
   for(const mode of i%2===0?["webgl","webgpu"]:["webgpu","webgl"]){
    const context=await browser.newContext({viewport:size,deviceScaleFactor:1});
    try {
     const page=await context.newPage(),errors=[];
     page.on("pageerror",e=>errors.push(e.message));
     const url=new URL("/dev/song-xanh-pilot/index.html",repo);
     url.searchParams.set("renderer",mode);url.searchParams.set("capture","1");
     await page.goto(url.href);
     await page.waitForFunction(()=>window.songXanhPilot,null,{timeout:90000});
     await page.bringToFront();
     const renderer=await page.evaluate(()=>{const {measure,...rest}=window.songXanhPilot;return rest;});
     if(renderer.error||renderer.active!==mode||!renderer.verifiedHardware||renderer.width!==size.width||renderer.height!==size.height)
      throw Error("Renderer cannot be verified on hardware at the expected size: "+JSON.stringify(renderer));
     await page.screenshot({path:resolve(out,`${i+1}-${mode}.png`)});
     const row=await page.evaluate(n=>window.songXanhPilot.measure(n),seconds);
     if(errors.length||!row.frameIntervalsMs||row.frameIntervalsMs.samples<5)
      throw Error("Not enough valid frames or page errors: "+errors.join("; "));
     result.runs.push({...row,repeat:i+1});
     console.log(mode,JSON.stringify(row.frameIntervalsMs));
    }finally{await context.close();}
   }
 }
}catch(e){result.error=String(e);process.exitCode=1;console.error(result.error);}
finally{
 await browser.close();
 await writeFile(resolve(out,"report.json"),JSON.stringify(result,null,2)+"\n");
}
