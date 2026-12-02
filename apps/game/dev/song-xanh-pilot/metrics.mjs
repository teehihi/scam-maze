/** Summarize presentation intervals, not GPU execution time. */
export function frameStats(intervals) {
  const values = intervals.filter(n=>Number.isFinite(n)&&n>0).sort((a,b)=>a-b);
  if(!values.length)return null;
  const p=(n)=>values[Math.ceil(values.length*n)-1];
  const ms=(n)=>Math.round(n*100)/100;
  return {samples:values.length,p50:ms(p(.5)),p95:ms(p(.95)),p99:ms(p(.99)),
    max:ms(values.at(-1)),over33:values.filter(n=>n>33.33).length,
    over50:values.filter(n=>n>50).length};
}
