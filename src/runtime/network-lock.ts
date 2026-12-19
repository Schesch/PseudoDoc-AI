/** Zusätzliche Sperre für den Hauptkontext. Browser-E2E überwacht auch Worker. */
export function lockNetwork() {
 const oldFetch=window.fetch, oldOpen=XMLHttpRequest.prototype.open;
 window.fetch=()=>Promise.reject(new Error('network-disabled-during-session'));
 XMLHttpRequest.prototype.open=function(){throw new Error('network-disabled-during-session');};
 return ()=>{window.fetch=oldFetch;XMLHttpRequest.prototype.open=oldOpen;};
}
