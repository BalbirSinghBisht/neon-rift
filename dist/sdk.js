// Set true only when the game is accepted for CrazyGames Full Launch.
const ENABLE_CRAZYGAMES=false;

let ready=false;
export async function initSDK(){
  if(!ENABLE_CRAZYGAMES)return false;
  await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://sdk.crazygames.com/crazygames-sdk-v3.js';s.onload=resolve;s.onerror=reject;document.head.append(s)});
  await window.CrazyGames.SDK.init();
  ready=window.CrazyGames.SDK.environment!=='disabled';
  return ready;
}
export const gameplayStart=()=>ready&&window.CrazyGames.SDK.game.gameplayStart();
export const gameplayStop=()=>ready&&window.CrazyGames.SDK.game.gameplayStop();
export async function midgameAd(onMute=()=>{}){
  if(!ready)return window.betweenRounds?.(onMute);
  gameplayStop();
  await new Promise(resolve=>{
    let finished=false;
    const done=()=>{if(finished)return;finished=true;onMute(false);resolve()};
    try{window.CrazyGames.SDK.ad.requestAd('midgame',{adStarted:()=>onMute(true),adFinished:done,adError:done})}
    catch{done()}
  });
}
