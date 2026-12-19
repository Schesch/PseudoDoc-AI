/** Nur vollständig analysierte Einheiten (einschließlich OCR/NER) dieses Laufs zählen. */
export function secondsLeft(times:readonly number[],remaining:number):number|null{
 if(times.length<3||remaining<=0)return null;
 const recent=times.slice(-6),mean=recent.reduce((a,b)=>a+b,0)/recent.length;
 if(!Number.isFinite(mean)||mean<=0||Math.max(...recent)>Math.min(...recent)*3)return null;
 const seconds=remaining*mean/1000;
 return seconds<3?null:seconds<60?Math.max(5,Math.round(seconds/5)*5):Math.round(seconds/60)*60;
}
