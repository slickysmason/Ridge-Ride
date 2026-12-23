'use strict';

const earthElevation=(()=>{
  const zoom=13, count=2**zoom, radians=Math.PI/180, capacity=36;
  function pixel(latitude,longitude){
    return [(longitude+180)/360*count,(1-Math.asinh(Math.tan(latitude*radians))/Math.PI)*count/2];
  }
  const [baseX,baseY]=pixel(28.8722,-81.324);
  const localTile=(x,y)=>Math.abs(x-Math.floor(baseX))<=3 && Math.abs(y-Math.floor(baseY))<=3;
  function create(coordinates,changed=()=>{}){
    const cache=new Map(),pending=new Map(),failed=new Map(),roadGrid=new Map();
    let version=0,position='';
    function ensure(x,y){
      const key=x+'_'+y;
      if(cache.has(key))return Promise.resolve();
      if(failed.has(key) && failed.get(key)>Date.now())return Promise.resolve();
      if(!pending.has(key)){
        const url=localTile(x,y) ? 'terrain/'+key+'.png' : `https://tiles.mapterhorn.com/${zoom}/${x}/${y}.webp`;
        pending.set(key,(async()=>{
          const response=await fetch(url,{signal:AbortSignal.timeout(10000)});
          if(!response.ok)throw new Error('Terrain tile unavailable');
          const bitmap=await createImageBitmap(await response.blob(),{colorSpaceConversion:'none'});
          try{
            const canvas=document.createElement('canvas');
            const size=bitmap.width;
            canvas.width=canvas.height=size;
            const ctx=canvas.getContext('2d',{willReadFrequently:true});
            ctx.drawImage(bitmap,0,0);
            const rgb=ctx.getImageData(0,0,size,size).data,values=new Float32Array(size*size);
            for(let i=0,j=0;i<values.length;i++,j+=4)values[i]=rgb[j]*256+rgb[j+1]+rgb[j+2]/256-32768;
            cache.set(key,{size,values});
            failed.delete(key);
            while(cache.size>capacity)cache.delete(cache.keys().next().value);
            roadGrid.clear();
            version++;changed();
          }finally{bitmap.close();}
        })().catch(()=>{failed.set(key,Date.now()+45000);}).finally(()=>pending.delete(key)));
      }
      return pending.get(key);
    }
    const asTile=(x,z)=>{
      const {latitude,longitude}=coordinates(x,z);
      return pixel(latitude,longitude);
    };
    function prepare(x,z,wait=false){
      const [a,b]=asTile(x,z),u=Math.floor(a),v=Math.floor(b),key=u+'_'+v;
      if(!wait && position===key && !failed.size)return;
      position=key;
      const center=ensure(u,v),neighbours=[];
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)if(i || j)neighbours.push(ensure(u+i,v+j));
      const job=Promise.all([center,...neighbours]);
      return wait ? job : undefined;
    }
    function sample(x,z){
      const [u,v]=asTile(x,z),a=Math.floor(u),b=Math.floor(v),data=cache.get(a+'_'+b);
      if(!data)return null;
      const {size,values}=data;
      const row=Math.min(size-1,Math.max(0,(v-b)*size-.5)),col=Math.min(size-1,Math.max(0,(u-a)*size-.5));
      const y=Math.floor(row),x0=Math.floor(col),y1=Math.min(y+1,size-1),x1=Math.min(x0+1,size-1);
      const upper=values[y*size+x0]+(values[y*size+x1]-values[y*size+x0])*(col-x0);
      const lower=values[y1*size+x0]+(values[y1*size+x1]-values[y1*size+x0])*(col-x0);
      return upper+(lower-upper)*(row-y);
    }
    function revisionAt(x,z){
      const [u,v]=asTile(x,z),key=Math.floor(u)+'_'+Math.floor(v);
      return cache.has(key) ? key : '';
    }
    function smooth(x,z){
      const h=sample(x,z);
      if(h===null)return null;
      const mean=[[x-12,z],[x+12,z],[x,z-12],[x,z+12]].reduce((sum,[u,v])=>sum+(sample(u,v) ?? h),0)*.25;
      return Math.max(-3,h*.64+mean*.36);
    }
    const gridStep=8;
    function grid(x,z){
      const key=x+','+z;
      if(roadGrid.has(key))return roadGrid.get(key);
      const height=smooth(x*gridStep,z*gridStep);
      if(height!==null){
        if(roadGrid.size>=18000)roadGrid.delete(roadGrid.keys().next().value);
        roadGrid.set(key,height);
      }
      return height;
    }
    function road(x,z){
      const i=Math.floor(x/gridStep),j=Math.floor(z/gridStep);
      const a=grid(i,j),b=grid(i+1,j),c=grid(i,j+1),d=grid(i+1,j+1);
      if(a===null || b===null || c===null || d===null)return smooth(x,z);
      const u=x/gridStep-i,v=z/gridStep-j;
      return (a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v;
    }
    function preparePoint(x,z){
      const needed=new Set();
      for(const [dx,dz] of [[0,0],[-24,-24],[-24,24],[24,-24],[24,24]]){
        const [u,v]=asTile(x+dx,z+dz);
        needed.add(Math.floor(u)+'_'+Math.floor(v));
      }
      return Promise.all([...needed].map(key=>ensure(...key.split('_').map(Number))));
    }
    return {get version(){return version;},prepare,preparePoint,sample,road,revisionAt};
  }
  return {create,pixel};
})();
