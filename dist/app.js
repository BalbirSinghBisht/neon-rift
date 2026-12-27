import{clamp,canvasPoint,isNewBest,storage,circleRectHit}from'./core.js';
import{initSDK,gameplayStart,gameplayStop,midgameAd}from'./sdk.js';

const canvas=document.querySelector('#game'),ctx=canvas.getContext('2d'),stage=document.querySelector('.stage');
const scoreEl=document.querySelector('#score'),bestEl=document.querySelector('#best'),tutorial=document.querySelector('#tutorial'),message=document.querySelector('#message'),sectorCard=document.querySelector('#sector-card');
const startButton=document.querySelector('#start');
const W=960,H=540,LANES=5,TAU=Math.PI*2,dpr=Math.min(devicePixelRatio||1,2);
canvas.width=W*dpr;canvas.height=H*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);

const sectors=[
  {name:'AWAKENING',objective:'SURVIVE THE DEBRIS FIELD',duration:17,color:'#79f8ff',kind:'rocks',speed:215,interval:.8},
  {name:'FRACTURE',objective:'THREAD THE BROKEN GATES',duration:19,color:'#ff5ca8',kind:'walls',speed:240,interval:1.05},
  {name:'HUNTERS',objective:'EVADE THE RIFT DRONES',duration:20,color:'#ffd166',kind:'drones',speed:265,interval:.87},
  {name:'STORM',objective:'DODGE THE ION STRIKES',duration:21,color:'#a970ff',kind:'lasers',speed:0,interval:1.15},
  {name:'LAST LIGHT',objective:'SEAL THE HEART OF THE RIFT',duration:24,color:'#58f0ad',kind:'final',speed:271,interval:.92}
];
const stars=Array.from({length:86},(_,i)=>({x:(i*347)%W,y:(i*191)%H,z:.25+(i%7)/7,s:1+i%3}));
let ship,hazards,pickups,particles,sectorIndex,sectorTime,spawnTimer,pickupTimer,score,shards,combo,comboTimer,running,paused,transition,shake,last,dragging,muted=false,adMuted=false;
let audio,master,musicGain,fxGain,musicTimer,beat=0;
const AudioEngine=window.AudioContext||window.webkitAudioContext;

function roadBounds(y){const p=clamp(y/H,0,1),half=115+365*Math.pow(p,.65);return{left:W/2-half,width:half*2}}
function laneX(lane,y){const r=roadBounds(y);return r.left+(lane+.5)*r.width/LANES}
function objectRect(o){const p=clamp(o.y/H,0,1),scale=.35+.8*p,w=(o.type==='wall'?145:o.type==='drone'?82:74)*scale,h=(o.type==='wall'?42:o.type==='drone'?58:70)*scale;let x=laneX(o.lane,o.y)-w/2;if(o.type==='drone')x+=Math.sin(o.age*2.7+o.phase)*Math.min(38,roadBounds(o.y).width/LANES*.22);return{x,y:o.y-h/2,w,h}}
function fitCanvas(){const r=stage.getBoundingClientRect(),scale=Math.min(r.width/W,r.height/H);canvas.style.width=`${W*scale}px`;canvas.style.height=`${H*scale}px`}
function syncAudio(){if(master)master.gain.setTargetAtTime(muted||adMuted?0:.72,audio.currentTime,.04)}
function tone(freq,duration=.08,volume=.1,type='sine',delay=0,bus=fxGain){if(!audio||muted||adMuted)return;const at=audio.currentTime+delay,o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.setValueAtTime(freq,at);g.gain.setValueAtTime(volume,at);g.gain.exponentialRampToValueAtTime(.001,at+duration);o.connect(g).connect(bus);o.start(at);o.stop(at+duration)}
function noise(duration=.12,volume=.08){if(!audio||muted||adMuted)return;const length=Math.ceil(audio.sampleRate*duration),buffer=audio.createBuffer(1,length,audio.sampleRate),data=buffer.getChannelData(0);for(let i=0;i<length;i++)data[i]=(Math.random()*2-1)*(1-i/length);const source=audio.createBufferSource(),gain=audio.createGain();source.buffer=buffer;gain.gain.value=volume;source.connect(gain).connect(fxGain);source.start()}
function musicBeat(){if(!audio||muted||adMuted||paused||!running||document.hidden)return;const roots=[110,123.47,98,130.81,146.83],root=roots[sectorIndex]||110,pattern=[0,7,12,7,3,10,12,15],note=root*2**(pattern[beat%pattern.length]/12);tone(note,.19,.036,'triangle',0,musicGain);if(beat%4===0)tone(root/2,.35,.055,'sine',0,musicGain);if(sectorIndex>2&&beat%2===1)tone(root*2,.06,.018,'square',0,musicGain);beat++}
function ensureAudio(){if(muted||!AudioEngine)return;if(!audio){audio=new AudioEngine();master=audio.createGain();musicGain=audio.createGain();fxGain=audio.createGain();musicGain.gain.value=.3;fxGain.gain.value=.85;musicGain.connect(master);fxGain.connect(master);master.connect(audio.destination);musicTimer=setInterval(musicBeat,240)}if(audio.state==='suspended')audio.resume().catch(()=>{});syncAudio()}
function burst(x,y,color,count=18,speed=170){for(let i=0;i<count;i++){const a=Math.random()*TAU,v=speed*(.35+Math.random());particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:.35+Math.random()*.45,max:.8,size:2+Math.random()*5,color})}}
function hideTutorial(){tutorial.classList.add('hidden');document.querySelector('#help').setAttribute('aria-expanded','false')}
function showTutorial(){tutorial.classList.remove('hidden');document.querySelector('#help').setAttribute('aria-expanded','true')}
function updateHud(){scoreEl.textContent=Math.floor(score).toLocaleString();bestEl.textContent=Math.max(storage.get('rift-best'),Math.floor(score)).toLocaleString();document.querySelector('#shards').textContent=shards;document.querySelector('#multiplier').textContent=`×${1+Math.floor(combo/3)}`;document.querySelector('#objective').textContent=sectors[sectorIndex]?.objective||'RIFT SEALED';document.querySelector('#progress-bar').style.width=`${sectors[sectorIndex]?Math.min(100,sectorTime/sectors[sectorIndex].duration*100):100}%`;document.querySelector('#sector-name').textContent=sectors[sectorIndex]?`SECTOR ${sectorIndex+1} · ${sectors[sectorIndex].name}`:'MISSION COMPLETE';document.querySelectorAll('#sector-dots i').forEach((dot,i)=>{dot.classList.toggle('done',i<sectorIndex);dot.classList.toggle('active',i===sectorIndex)});document.querySelectorAll('#hearts i').forEach((heart,i)=>heart.classList.toggle('lost',i>=ship.hull))}
function showSector(){const s=sectors[sectorIndex];document.querySelector('#sector-kicker').textContent=`SECTOR ${sectorIndex+1}`;document.querySelector('#sector-title').textContent=s.name;document.querySelector('#sector-objective').textContent=s.objective.toLowerCase();sectorCard.style.color=s.color;sectorCard.classList.remove('show');void sectorCard.offsetWidth;sectorCard.classList.add('show');transition=1.85;spawnTimer=0;updateHud()}
function resetRun(){ship={lane:2,x:laneX(2,445),target:laneX(2,445),y:445,r:23,hull:3,shield:0,inv:0};hazards=[];pickups=[];particles=[];sectorIndex=0;sectorTime=0;pickupTimer=4;score=0;shards=0;combo=0;comboTimer=0;shake=0;running=false;paused=false;dragging=false;updateHud()}
function startRun(){
  resetRun();
  running=true;
  startButton.hidden=true;
  document.querySelector('#help').disabled=false;
  document.querySelector('#pause').disabled=false;
  hideTutorial();
  message.classList.remove('show');document.querySelector('#pause').textContent='Ⅱ';showSector();gameplayStart()}
function finish(victory=false){if(!running)return;running=false;gameplayStop();const final=Math.floor(score),previous=storage.get('rift-best');storage.set('rift-best',Math.max(previous,final));bestEl.textContent=Math.max(previous,final).toLocaleString();document.querySelector('#eyebrow').textContent=victory?'RIFT SEALED':'RUN ENDED';document.querySelector('#message-title').textContent=victory?'The Last Light burns again.':isNewBest(final,previous)?'New flight record!':'The rift won this time.';document.querySelector('#message-copy').textContent=victory?'All five sectors cleared. Your signal reached the stars.':'Collect energy, protect your hull, and reach the final gate.';document.querySelector('#final-sector').textContent=victory?'5/5':`${Math.min(5,sectorIndex+1)}/5`;document.querySelector('#final-shards').textContent=shards;document.querySelector('#replay').textContent=victory?'FLY AGAIN':'TRY AGAIN';message.classList.add('show');victory?(tone(523,.18,.14,'triangle'),tone(659,.22,.13,'triangle',.16),tone(784,.5,.12,'triangle',.34)):tone(92,.55,.16,'sawtooth');if(victory)burst(W/2,H/2,'#79f8ff',80,260)}
function moveTo(lane){if(!running||paused||adMuted)return;ensureAudio();ship.lane=clamp(lane,0,LANES-1);ship.target=laneX(ship.lane,ship.y);hideTutorial();tone(280+ship.lane*35,.045,.055,'triangle')}
function damage(){if(ship.inv>0)return;if(ship.shield){ship.shield=0;ship.inv=1;burst(ship.x,ship.y,'#58f0ad',28,230);tone(420,.18,.14,'sine');return}ship.hull--;ship.inv=1.35;combo=0;shake=14;burst(ship.x,ship.y,'#ff557d',32,260);noise(.18,.13);tone(95,.28,.15,'sawtooth');updateHud();if(ship.hull<=0)finish()}
function collect(p){p.dead=true;if(p.type==='shield'){ship.shield=1;burst(p.x,p.y,'#58f0ad',22,170);tone(520,.12,.1,'sine');tone(780,.18,.08,'triangle',.08)}else{shards++;combo=Math.min(15,combo+1);comboTimer=4.5;score+=12*(1+Math.floor(combo/3));burst(p.x,p.y,'#79f8ff',14,140);tone(620+combo*18,.09,.09,'triangle')}updateHud()}
function randomLane(except=-1){let lane=Math.floor(Math.random()*LANES);if(lane===except)lane=(lane+1+Math.floor(Math.random()*(LANES-1)))%LANES;return lane}
function spawnHazard(){
  const s=sectors[sectorIndex],speed=s.speed+sectorTime*1.9;
  const add=(type,lane,extra={})=>hazards.push({type,lane,y:sectorTime===0?70:-55,vy:speed,age:0,phase:Math.random()*TAU,...extra});
  if(s.kind==='rocks'){
    const lane=sectorTime===0?ship.lane:randomLane();
    add('rock',lane);
    add('rock',randomLane(lane));
  }else if(s.kind==='walls'){
    const gap=randomLane(ship.lane),secondGap=sectorTime<s.duration/2?randomLane(gap):gap;
    for(let lane=0;lane<LANES;lane++)if(lane!==gap&&lane!==secondGap)add('wall',lane);
  }else if(s.kind==='drones'){
    const lane=randomLane();
    add('drone',lane);
    add('rock',randomLane(lane));
  }else if(s.kind==='lasers'){
    for(const lane of [ship.lane,randomLane(ship.lane)])hazards.push({type:'laser',lane,age:0,warning:.95,active:.65});
  }else{const roll=Math.random();if(roll<.33){const gap=randomLane();for(let lane=0;lane<LANES;lane++)if(lane!==gap)add('wall',lane,{vy:speed+35})}else if(roll<.68)add('drone',randomLane(),{vy:speed+45});else hazards.push({type:'laser',lane:randomLane(),age:0,warning:.8,active:.7})}}
function spawnPickup(){const shield=ship.shield===0&&Math.random()<.17;pickups.push({type:shield?'shield':'shard',lane:randomLane(),y:-30,vy:150+sectorIndex*17,age:0,dead:false})}
function nextSector(){hazards=[];pickups=[];sectorIndex++;sectorTime=0;if(sectorIndex>=sectors.length){score+=1000+ship.hull*250+shards*20;updateHud();finish(true);return}ship.hull=Math.min(3,ship.hull+1);pickupTimer=2.8;showSector();tone(392,.14,.1,'triangle');tone(523,.25,.09,'triangle',.14)}
function update(dt){if(!running||paused||adMuted)return;ship.inv=Math.max(0,ship.inv-dt);ship.x+=(ship.target-ship.x)*Math.min(1,dt*13);shake*=Math.pow(.01,dt);if(transition>0){transition-=dt;return}
  spawnTimer-=dt;
  if(spawnTimer<=0){
    spawnHazard();
    spawnTimer=Math.max(.48,sectors[sectorIndex].interval-sectorTime*.009);
  }
  sectorTime+=dt;
  score+=dt*(8+sectorIndex*2)*(1+Math.floor(combo/3)*.25);comboTimer-=dt;if(comboTimer<=0&&combo>0){combo=Math.max(0,combo-1);comboTimer=.7}pickupTimer-=dt;if(pickupTimer<=0){spawnPickup();pickupTimer=2.4+Math.random()*1.7}
  for(const h of hazards){h.age+=dt;if(h.type!=='laser')h.y+=h.vy*dt;else if(h.age>h.warning&&h.age<h.warning+h.active&&Math.abs(ship.x-laneX(h.lane,ship.y))<roadBounds(ship.y).width/LANES*.38)damage()}
  for(const p of pickups){p.age+=dt;p.y+=p.vy*dt;p.x=laneX(p.lane,p.y);if(!p.dead&&Math.hypot(ship.x-p.x,ship.y-p.y)<ship.r+18)collect(p)}
  for(const h of hazards)if(h.type!=='laser'&&!h.hit&&circleRectHit({x:ship.x,y:ship.y,r:ship.r},objectRect(h))){h.hit=true;damage()}
  hazards=hazards.filter(h=>h.type==='laser'?h.age<h.warning+h.active+.25:h.y<H+100);pickups=pickups.filter(p=>!p.dead&&p.y<H+60);for(const p of particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=Math.pow(.08,dt);p.vy*=Math.pow(.08,dt);p.life-=dt}particles=particles.filter(p=>p.life>0);if(sectorTime>=sectors[sectorIndex].duration)nextSector();updateHud()}

function glow(color,blur=20){ctx.shadowColor=color;ctx.shadowBlur=blur}function clearGlow(){ctx.shadowBlur=0}
function drawBackground(now){const t=now/1000,s=sectors[sectorIndex]||sectors.at(-1),g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,'#0c1230');g.addColorStop(.55,'#060818');g.addColorStop(1,'#02030a');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);const neb=ctx.createRadialGradient(W*.68,H*.12,10,W*.68,H*.12,460);neb.addColorStop(0,s.color+'29');neb.addColorStop(.45,s.color+'0b');neb.addColorStop(1,'#0000');ctx.fillStyle=neb;ctx.fillRect(0,0,W,H);for(const star of stars){star.y+=.2+star.z*(.55+sectorIndex*.1);if(star.y>H){star.y=0;star.x=Math.random()*W}ctx.globalAlpha=.25+star.z*.6;ctx.fillStyle=star.z>.72?s.color:'#d8e9ff';ctx.fillRect(star.x,star.y,star.s*star.z,star.s*star.z)}ctx.globalAlpha=1;const pulse=34+Math.sin(t*2)*4,rift=ctx.createRadialGradient(W/2,66,2,W/2,66,pulse*2.8);rift.addColorStop(0,'#fff');rift.addColorStop(.13,s.color);rift.addColorStop(.35,s.color+'55');rift.addColorStop(1,'#0000');ctx.fillStyle=rift;ctx.beginPath();ctx.arc(W/2,66,pulse*2.8,0,TAU);ctx.fill()}
function drawRoad(){const top=roadBounds(0),bottom=roadBounds(H);ctx.fillStyle='#ff557d10';ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(top.left,0);ctx.lineTo(bottom.left,H);ctx.lineTo(0,H);ctx.closePath();ctx.fill();ctx.beginPath();ctx.moveTo(W,0);ctx.lineTo(top.left+top.width,0);ctx.lineTo(bottom.left+bottom.width,H);ctx.lineTo(W,H);ctx.closePath();ctx.fill();const road=ctx.createLinearGradient(0,0,0,H);road.addColorStop(0,'#10152b66');road.addColorStop(1,'#080b19dd');ctx.fillStyle=road;ctx.beginPath();ctx.moveTo(top.left,0);ctx.lineTo(top.left+top.width,0);ctx.lineTo(bottom.left+bottom.width,H);ctx.lineTo(bottom.left,H);ctx.closePath();ctx.fill();ctx.lineWidth=1.5;for(let i=0;i<=LANES;i++){const edge=i===0||i===LANES;ctx.strokeStyle=edge?'#ff557d88':'#6ef4ff22';ctx.lineWidth=edge?3:1.5;edge?ctx.setLineDash([12,10]):ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(top.left+i*top.width/LANES,0);ctx.lineTo(bottom.left+i*bottom.width/LANES,H);ctx.stroke()}ctx.setLineDash([]);const offset=(sectorTime*260)%78;for(let y=-78+offset;y<H;y+=78){const r=roadBounds(y);ctx.strokeStyle='#ffffff0e';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(r.left,y);ctx.lineTo(r.left+r.width,y);ctx.stroke()}}
function drawRock(h,r){ctx.save();ctx.translate(r.x+r.w/2,r.y+r.h/2);ctx.rotate(h.age*.7+h.phase);ctx.fillStyle='#ff557d';glow('#ff557d',18);ctx.beginPath();for(let i=0;i<8;i++){const a=i/8*TAU,rad=(i%2?.78:1)*r.w*.52;i?ctx.lineTo(Math.cos(a)*rad,Math.sin(a)*rad):ctx.moveTo(Math.cos(a)*rad,Math.sin(a)*rad)}ctx.closePath();ctx.fill();ctx.strokeStyle='#ffd5df99';ctx.lineWidth=2;ctx.stroke();clearGlow();ctx.restore()}
function drawWall(r){ctx.fillStyle='#ff5ca8';glow('#ff5ca8',20);ctx.fillRect(r.x,r.y,r.w,r.h);ctx.fillStyle='#fff8';ctx.fillRect(r.x+r.w*.1,r.y+r.h*.18,r.w*.8,Math.max(2,r.h*.12));clearGlow()}
function drawDrone(h,r){ctx.save();ctx.translate(r.x+r.w/2,r.y+r.h/2);ctx.fillStyle='#ff6b8f';glow('#ff557d',20);ctx.beginPath();ctx.moveTo(0,-r.h*.55);ctx.lineTo(r.w*.55,0);ctx.lineTo(0,r.h*.45);ctx.lineTo(-r.w*.55,0);ctx.closePath();ctx.fill();ctx.fillStyle='#240b22';ctx.beginPath();ctx.arc(0,0,r.w*.16,0,TAU);ctx.fill();clearGlow();ctx.restore()}
function drawLaser(h){const xTop=laneX(h.lane,0),xBottom=laneX(h.lane,H),topW=roadBounds(0).width/LANES*.75,bottomW=roadBounds(H).width/LANES*.75,live=h.age>h.warning;ctx.fillStyle=live?'#b06cff55':'#ffdf6b18';ctx.beginPath();ctx.moveTo(xTop-topW/2,0);ctx.lineTo(xTop+topW/2,0);ctx.lineTo(xBottom+bottomW/2,H);ctx.lineTo(xBottom-bottomW/2,H);ctx.closePath();ctx.fill();ctx.strokeStyle=live?'#d8a6ff':'#ffd166';ctx.lineWidth=live?5:2;ctx.setLineDash(live?[]:[10,10]);glow(ctx.strokeStyle,live?25:10);ctx.stroke();ctx.setLineDash([]);clearGlow();if(!live){ctx.fillStyle='#ffd166';ctx.font='900 14px system-ui';ctx.textAlign='center';ctx.fillText('!',laneX(h.lane,ship.y),ship.y-55)}}
function drawPickup(p){const x=laneX(p.lane,p.y),size=11+8*clamp(p.y/H,0,1),color=p.type==='shield'?'#58f0ad':'#79f8ff';ctx.save();ctx.translate(x,p.y);ctx.rotate(p.age*2.7);ctx.fillStyle=color;glow(color,22);if(p.type==='shield'){ctx.strokeStyle=color;ctx.lineWidth=5;ctx.beginPath();ctx.arc(0,0,size,0,TAU);ctx.stroke();ctx.fillRect(-3,-size*.65,6,size*1.3)}else{ctx.beginPath();ctx.moveTo(0,-size);ctx.lineTo(size*.68,0);ctx.lineTo(0,size);ctx.lineTo(-size*.68,0);ctx.closePath();ctx.fill()}clearGlow();ctx.restore()}
function drawShip(now){if(ship.inv>0&&Math.floor(now/70)%2===0)return;ctx.save();ctx.translate(ship.x,ship.y);const bank=(ship.target-ship.x)*.012;ctx.rotate(clamp(bank,-.22,.22));const flame=24+Math.sin(now/38)*7,thruster=ctx.createLinearGradient(0,20,0,20+flame);thruster.addColorStop(0,'#fff');thruster.addColorStop(.25,'#79f8ff');thruster.addColorStop(1,'#79f8ff00');ctx.fillStyle=thruster;ctx.beginPath();ctx.moveTo(-9,18);ctx.lineTo(0,20+flame);ctx.lineTo(9,18);ctx.closePath();ctx.fill();if(ship.shield){ctx.strokeStyle='#58f0ad';ctx.lineWidth=3;glow('#58f0ad',24);ctx.beginPath();ctx.arc(0,0,35+Math.sin(now/100)*2,0,TAU);ctx.stroke()}ctx.fillStyle='#79f8ff';glow('#79f8ff',27);ctx.beginPath();ctx.moveTo(0,-35);ctx.lineTo(31,25);ctx.lineTo(10,17);ctx.lineTo(0,28);ctx.lineTo(-10,17);ctx.lineTo(-31,25);ctx.closePath();ctx.fill();ctx.fillStyle='#101832';ctx.beginPath();ctx.moveTo(0,-22);ctx.lineTo(9,9);ctx.lineTo(0,15);ctx.lineTo(-9,9);ctx.closePath();ctx.fill();ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(0,-5,4,0,TAU);ctx.fill();clearGlow();ctx.restore()}
function draw(now){ctx.save();if(shake>0)ctx.translate((Math.random()-.5)*shake,(Math.random()-.5)*shake);drawBackground(now);drawRoad();for(const h of hazards){if(h.type==='laser')drawLaser(h);else{const r=objectRect(h);if(h.type==='rock')drawRock(h,r);else if(h.type==='wall')drawWall(r);else drawDrone(h,r)}}for(const p of pickups)drawPickup(p);for(const p of particles){ctx.globalAlpha=clamp(p.life/p.max,0,1);ctx.fillStyle=p.color;glow(p.color,8);ctx.fillRect(p.x-p.size/2,p.y-p.size/2,p.size,p.size)}ctx.globalAlpha=1;clearGlow();drawShip(now);ctx.restore()}

function actAt(clientX,clientY){const p=canvasPoint(clientX,clientY,canvas.getBoundingClientRect(),W,H),r=roadBounds(ship.y),lane=Math.floor((p.x-r.left)/r.width*LANES);moveTo(lane)}
canvas.addEventListener('pointerdown',e=>{dragging=true;canvas.setPointerCapture?.(e.pointerId);actAt(e.clientX,e.clientY)});canvas.addEventListener('pointermove',e=>{if(dragging)actAt(e.clientX,e.clientY)});canvas.addEventListener('pointerup',()=>dragging=false);canvas.addEventListener('pointercancel',()=>dragging=false);
addEventListener('keydown',e=>{if(adMuted)return;if(e.target.closest?.('a,button')&&['Space','Enter'].includes(e.code))return;if(['ArrowLeft','ArrowRight','KeyA','KeyD','Space','Enter'].includes(e.code))e.preventDefault();if(e.repeat)return;if(e.code==='ArrowLeft'||e.code==='KeyA')moveTo(ship.lane-1);if(e.code==='ArrowRight'||e.code==='KeyD')moveTo(ship.lane+1);if((e.code==='Space'||e.code==='Enter')&&!running)(startButton.hidden?document.querySelector('#replay'):startButton).click()});
startButton.addEventListener('click',()=>{ensureAudio();startRun()});
document.querySelector('#help').addEventListener('click',()=>tutorial.classList.contains('hidden')?showTutorial():hideTutorial());
document.querySelector('#mute').addEventListener('click',e=>{muted=!muted;if(!muted)ensureAudio();syncAudio();e.currentTarget.textContent=muted?'×':'♫';e.currentTarget.setAttribute('aria-label',muted?'Enable music and sound':'Mute music and sound');e.currentTarget.setAttribute('aria-pressed',String(muted))});
document.querySelector('#pause').addEventListener('click',()=>{if(!running)return;paused=!paused;document.querySelector('#pause').textContent=paused?'▶':'Ⅱ';paused?gameplayStop():gameplayStart();document.querySelector('#eyebrow').textContent='FLIGHT PAUSED';document.querySelector('#message-title').textContent='The rift can wait.';document.querySelector('#message-copy').textContent='Your run is safe. Resume when ready.';document.querySelector('#final-sector').textContent=`${sectorIndex+1}/5`;document.querySelector('#final-shards').textContent=shards;document.querySelector('#replay').textContent='RESUME';message.classList.toggle('show',paused)});
function setAdMuted(value){adMuted=value;syncAudio()}
window.onPlatformPause?.(setAdMuted);
document.querySelector('#replay').addEventListener('click',async()=>{ensureAudio();if(paused){paused=false;document.querySelector('#pause').textContent='Ⅱ';message.classList.remove('show');gameplayStart();return}const button=document.querySelector('#replay');button.disabled=true;await midgameAd(setAdMuted);button.disabled=false;startRun()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running&&!paused&&!adMuted)document.querySelector('#pause').click()});
function loop(now){if(adMuted){last=now;requestAnimationFrame(loop);return}const dt=Math.min(.033,(now-last)/1000);last=now;update(dt);draw(now);requestAnimationFrame(loop)}
new ResizeObserver(fitCanvas).observe(stage);fitCanvas();resetRun();await initSDK().catch(()=>false);last=performance.now();requestAnimationFrame(loop);
