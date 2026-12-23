'use strict';

const earthFlorida=(()=>{
  const origin=[28.8722,-81.3240],metres=111195.08,cos=Math.cos(origin[0]*Math.PI/180);
  const coords=(latitude,longitude)=>[(longitude-origin[1])*metres*cos,(origin[0]-latitude)*metres];
  let manifest,streetIndex;
  async function catalogue(){
    manifest ??= fetch('central-florida/index.json').then(response=>{
      if(!response.ok)throw new Error('The Central Florida map is unavailable. Choose the bundled DeBary map to ride there.');
      return response.json();
    }).catch(error=>{manifest=null;throw error;});
    return manifest;
  }
  async function compressed(file,message){
    const response=await fetch('central-florida/'+file+'.json.gz',{signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw new Error(message);
    const blob=await response.blob(),tag=new Uint8Array(await blob.slice(0,2).arrayBuffer());
    if(tag[0]!==31 || tag[1]!==139)return JSON.parse(await blob.text());
    return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).json();
  }
  const tile=key=>compressed(key,'A Central Florida map tile could not load.');
  function streets(){
    streetIndex ??= compressed('streets-v1','The regional street index could not load.').then(([areas,rows])=>
      rows.map(([name,x,z,locality,town])=>({name,point:[x,z],type:'Street',area:areas[locality],
        nearby:town===locality ? '' : areas[town]}))).catch(error=>{streetIndex=null;throw error;});
    return streetIndex;
  }
  async function create(planning=false){
    const {size,tiles,places,bounds,outlines}=await catalogue(),keys=new Set(tiles);
    const graph=earthGraph.make({id:'florida',origin,nodes:[],roads:[],places});
    graph.index={size,keys,places,bounds,outlines};
    let latest='',travelJob=null;
    const finished=new Set(),roadsReady=new Set(),jobs=new Map();
    const keyOf=point=>[Math.floor(point[0]/size),Math.floor(point[1]/size)];
    function ensure(key,roadsOnly=planning){
      if(!keys.has(key) || finished.has(key) || roadsOnly && roadsReady.has(key))return Promise.resolve();
      const job=roadsOnly ? 'roads:'+key : key;
      if(roadsOnly && jobs.has(key))return jobs.get(key);
      if(!jobs.has(job))jobs.set(job,tile(key).then(data=>{
        graph.append(roadsOnly ? [data[0],[],[]] : data,key);
        roadsReady.add(key);
        if(!roadsOnly)finished.add(key);
      }).finally(()=>jobs.delete(job)));
      return jobs.get(job);
    }
    graph.load=async (point,radius=1)=>{
      const [x,z]=keyOf(point),neighbors=[];
      await ensure(x+'_'+z);
      for(let i=-radius;i<=radius;i++)for(let j=-radius;j<=radius;j++)if(i || j)neighbors.push((x+i)+'_'+(z+j));
      for(let index=0;index<neighbors.length;index+=4){
        await Promise.all(neighbors.slice(index,index+4).map(key=>ensure(key)));
      }
      return graph;
    };
    graph.loadTiles=async (nearby,{progress=()=>{},signal,roadsOnly=planning}={})=>{
      for(let i=0;i<nearby.length;i+=5){
        signal?.throwIfAborted();
        await Promise.all(nearby.slice(i,i+5).map(key=>ensure(key,roadsOnly)));
        progress(Math.min(i+5,nearby.length),nearby.length);
      }
    };
    graph.prefetch=point=>{
      const key=keyOf(point).join('_');
      if(latest===key || travelJob)return;
      latest=key;
      travelJob=graph.load(point).catch(()=>{setTimeout(()=>{if(latest===key)latest='';},5000);})
        .finally(()=>{travelJob=null;});
    };
    return graph;
  }
  return {create,coords,streets};
})();
