import assert from'node:assert/strict';
import{readFileSync}from'node:fs';
import{clamp,overlap,angularDistance,stackOverlap,canvasPoint,isNewBest,laneCenter,circleRectHit}from'./dist/core.js';
assert.equal(clamp(8,0,5),5);
assert.equal(overlap({x:0,y:0,w:10,h:10},{x:9,y:9,w:2,h:2}),true);
assert.ok(angularDistance(.1,Math.PI*2-.1)<.21);
assert.equal(stackOverlap({x:8,w:10},{x:0,w:10}),2);
assert.deepEqual(canvasPoint(500,300,{left:0,top:0,width:1000,height:600},960,540),{x:480,y:270});
const letterboxed=canvasPoint(100,300,{left:0,top:0,width:1200,height:600},960,540);
assert.ok(Math.abs(letterboxed.x-30)<1e-9);
assert.equal(letterboxed.y,270);
assert.equal(isNewBest(10,10),false);
assert.equal(isNewBest(11,10),true);
assert.equal(laneCenter(2,960),480);
assert.equal(circleRectHit({x:5,y:5,r:3},{x:7,y:4,w:4,h:4}),true);
assert.equal(circleRectHit({x:0,y:0,r:2},{x:5,y:5,w:4,h:4}),false);
assert.match(readFileSync('./dist/index.html','utf8'),/<button id="start"[^>]*>START GAME<\/button>/);
const pages=['index.html','about.html','privacy.html','terms.html','contact.html'];
for(const page of pages){const html=readFileSync(`./dist/${page}`,'utf8');assert.match(html,/<title>[^<]+<\/title>/);assert.match(html,/href="privacy\.html"/);assert.match(html,/href="contact\.html"/)}
assert.deepEqual(readFileSync('./dist/ads.txt','utf8').split(/\r?\n/).filter(line => line && !line.startsWith("#")), [
  "google.com, pub-4049662098933376, DIRECT, f08c47fec0942fa0",
  "google.com, pub-5519830896693885, DIRECT, f08c47fec0942fa0",
  "google.com, pub-4764333688337558, DIRECT, f08c47fec0942fa0",
]);
assert.match(readFileSync('./dist/robots.txt','utf8'),/User-agent: \*\s+Allow: \//);
console.log('core checks passed');
