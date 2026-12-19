export const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
export const angularDistance=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
export const stackOverlap=(moving,base)=>Math.max(0,Math.min(moving.x+moving.w,base.x+base.w)-Math.max(moving.x,base.x));
export const canvasPoint=(clientX,clientY,rect,width,height)=>{
  const scale=Math.min(rect.width/width,rect.height/height);
  return{x:(clientX-rect.left-(rect.width-width*scale)/2)/scale,y:(clientY-rect.top-(rect.height-height*scale)/2)/scale};
};
export const isNewBest=(score,best)=>score>best;
export const laneCenter=(lane,width,lanes=5)=>(lane+.5)*width/lanes;
export const circleRectHit=(circle,rect)=>{
  const x=clamp(circle.x,rect.x,rect.x+rect.w),y=clamp(circle.y,rect.y,rect.y+rect.h);
  return(circle.x-x)**2+(circle.y-y)**2<circle.r**2;
};
export const storage={
  get(key){try{return Number(localStorage.getItem(key))||0}catch{return 0}},
  set(key,value){try{localStorage.setItem(key,String(value))}catch{}}
};
