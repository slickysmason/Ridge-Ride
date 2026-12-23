'use strict';

const earthGuidance=(()=>{
  const plans=new WeakMap();
  function create(ride){
    const {itinerary,graph}=ride, legs=[],turns=[];
    let length=0;
    for(const [index,edge] of itinerary.edges.entries()){
      const from=index===0 ? itinerary.offset : itinerary.turnLeg===index-1 ? edge.length-itinerary.turnAt : 0;
      const to=index===itinerary.edges.length-1 ? itinerary.end : index===itinerary.turnLeg ? itinerary.turnAt : edge.length;
      legs.push({edge,from,to,start:length,end:length+to-from});
      length+=to-from;
      const next=itinerary.edges[index+1];
      if(!next)continue;
      const choice=graph.options(edge).find(item=>item.edge===next);
      if(index===itinerary.turnLeg || choice && Math.abs(choice.angle)>=33){
        const direction=index===itinerary.turnLeg ? 'uturn' : choice.angle<0 ? 'left' : 'right';
        turns.push({leg:index,distance:length,direction,street:earthGraph.label(next.road)});
      }
    }
    const profile={legs,turns,length,ascent:null,state:'loading'};
    const step=20;
    async function sample(){
      if(!graph.elevation){profile.state='unavailable';return;}
      const count=Math.ceil(length/step)+1,heights=new Float32Array(count);
      let index=0,anchor=null;
      for(let i=0;i<count;i++){
        const distance=Math.min(length,i*step);
        while(index<legs.length-1 && legs[index].end<distance)index++;
        const leg=legs[index], [x,z]=leg.edge.at(leg.from+distance-leg.start);
        if(!i || !anchor || Math.hypot(x-anchor[0],z-anchor[1])>=600){
          await graph.elevation.preparePoint?.(x,z);
          anchor=[x,z];
        }
        let height=graph.elevation.along ? graph.elevation.along(leg.edge,leg.from+distance-leg.start) : graph.elevation.road(x,z);
        if(height==null && graph.elevation.preparePoint){await graph.elevation.preparePoint(x,z);height=graph.elevation.road(x,z);}
        if(height==null){
          profile.state='unavailable';
          window.dispatchEvent(new Event('ridge-earth-data'));
          return;
        }
        heights[i]=leg.edge.road.bridge ? Math.max(1.4,height) : height;
        if(i && i%128===0)await new Promise(resolve=>setTimeout(resolve,0));
      }
      const ascent=new Float32Array(count);
      const smooth=i=>(heights[Math.max(0,i-1)]+2*heights[i]+heights[Math.min(count-1,i+1)])/4;
      for(let i=count-2;i>=0;i--)ascent[i]=ascent[i+1]+Math.max(0,smooth(i+1)-smooth(i));
      profile.ascent=ascent;profile.heights=heights;
      profile.state='ready';
      window.dispatchEvent(new Event('ridge-earth-data'));
    }
    profile.ready=sample().catch(()=>{profile.state='unavailable';window.dispatchEvent(new Event('ridge-earth-data'));});
    return profile;
  }
  function progress(ride){
    if(!ride?.itinerary)return null;
    let plan=plans.get(ride.itinerary);
    if(!plan){plan=create(ride);plans.set(ride.itinerary,plan);}
    const leg=plan.legs[ride.leg];
    const offset=ride.turn ? leg.to-ride.turn.enter+ride.turn.offset/ride.turn.path.length*(ride.turn.enter+ride.turn.leave) : ride.offset;
    const distance=ride.arrived ? plan.length : Math.max(0,Math.min(plan.length,leg.start+offset-leg.from));
    const remaining=plan.length-distance;
    const next=plan.turns.find(turn=>turn.leg>=ride.leg && (turn.distance>=distance || ride.turn && turn.leg===ride.leg));
    let ascent=remaining===0 ? 0 : plan.state==='ready' ? null : plan.state==='loading' ? 'Calculating…' : 'Unavailable';
    if(remaining>0 && plan.ascent){
      const i=Math.min(plan.ascent.length-2,Math.floor(distance/20));
      const fraction=(distance-i*20)/(Math.min(plan.length,(i+1)*20)-i*20);
      ascent=plan.ascent[i]+(plan.ascent[i+1]-plan.ascent[i])*fraction;
    }
    return {remaining,ascent,next:next ? {...next,remaining:Math.max(0,next.distance-distance)} : null};
  }
  // The planned route's elevation as a course the ride's elevation chart can draw
  // (length, and at(distance) → {distance, y, grade}). Null until the heights are in.
  const courses=new WeakMap();
  function course(ride){
    if(!ride?.itinerary)return null;
    progress(ride);
    const plan=plans.get(ride.itinerary);
    if(plan?.state!=='ready' || !plan.heights)return null;
    let made=courses.get(plan);
    if(made)return made;
    const h=plan.heights,last=h.length-1,step=20;
    // Light smoothing so map noise doesn't draw as spikes; grade over ±60 m like a rider feels it.
    const smooth=Float32Array.from(h,(_,i)=>{let sum=0,n=0;for(let k=-2;k<=2;k++){const j=i+k;if(j>=0&&j<=last){sum+=h[j];n++;}}return sum/n;});
    const y=d=>{const f=Math.max(0,Math.min(last,d/step)),i=Math.min(last-1,Math.floor(f));return last ? smooth[i]+(smooth[i+1]-smooth[i])*(f-i) : smooth[0];};
    made={length:plan.length,key:'earth-'+Math.round(plan.length)+'-'+last,
      at(distance){
        const d=Math.max(0,Math.min(plan.length,distance)),a=Math.max(0,d-60),b=Math.min(plan.length,d+60);
        return {distance:d,y:y(d),grade:b>a ? Math.max(-.2,Math.min(.2,(y(b)-y(a))/(b-a))) : 0};
      }};
    courses.set(plan,made);
    return made;
  }
  return {progress,course,async totalAscent(graph,itinerary){
    const plan=create({graph,itinerary});
    await plan.ready;
    return plan.ascent?.[0] ?? null;
  }};
})();
