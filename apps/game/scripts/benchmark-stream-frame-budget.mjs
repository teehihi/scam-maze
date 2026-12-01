/**
 * Isolated scheduling stress test; no assets or WebGL timings. Reproduce with an
 * installed Playwright package:
 * PLAYWRIGHT_MODULE=/path/to/playwright CHROMIUM_PATH=/path/to/chromium node scripts/benchmark-stream-frame-budget.mjs
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??"playwright");
const transformed=ts.transpileModule(readFileSync(new URL("../src/game/world/streaming/frameWorkQueue.ts",import.meta.url),"utf8"),{
  compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022},
}).outputText.replace("export const browserFrameWork =", "globalThis.browserFrameWork =");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
  args:["--disable-dev-shm-usage","--no-sandbox","--disable-background-timer-throttling"]});
const page=await browser.newPage({viewport:{width:1280,height:720}});
await page.addScriptTag({content:transformed});
try {
  const run=mode=>page.evaluate(async mode=>{
    // Report baseline schedulers as independent lanes, not the actual game FPS.
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    let completed=0, frame=0, latest=0, running=true, start=0;
    const gaps=[],counts=[];
    const work=ms=>{const until=performance.now()+ms;while(performance.now()<until){/* controlled work */}};
    const stats=()=>{const sorted=gaps.slice().sort((a,b)=>a-b);
      const at=p=>+sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))].toFixed(1);
      return {rafMedianMs:at(.5),rafP95Ms:at(.95),rafMaxMs:at(1),framesOver25:gaps.filter(ms=>ms>25).length,
        maxBlockingTurnsInOneFrame:Math.max(...counts.filter(x=>x!==undefined)),completed};
    };
    const done=new Promise(resolve=>{
      const update=stamp=>{
        const gap=latest?stamp-latest:0;
        if(latest)gaps.push(gap);
        latest=stamp;
        frame++;
        work(4); // simulate the game retaining CPU time for interaction and rendering.
        if(running)requestAnimationFrame(update);
      };
      requestAnimationFrame(update);
      const lanes=["ambient","hydrate","upload"];
      const tasksPerLane=18;
      const finish=()=>{
        counts[frame]=(counts[frame]??0)+1;work(6);
        completed++;
        if(completed===lanes.length*tasksPerLane){running=false;resolve();}
      };
      start=performance.now();
      if(mode==="separate"){
        for(const _ of lanes){
          let queued=tasksPerLane;
          const next=()=>requestAnimationFrame(()=>setTimeout(()=>{
            finish(); if(--queued>0)next();
          },0));
          next();
        }
      } else {
        for(const [i,lane] of lanes.entries())for(let j=0;j<tasksPerLane;j++){
          browserFrameWork.enqueue(lane,finish,i>0);
        }
      }
    });
    await done;
    const drainMs=Math.round(performance.now()-start);
    await wait(65);
    return {...stats(),drainMs};
  },mode);
  const separate=await run("separate"),shared=await run("shared");
  console.log(JSON.stringify({method:"Synthetic browser load; 54 operations × 6 ms, persistent 4 ms RAF work",browser:browser.version(),separate,shared},null,2));
} finally {await browser.close();}
