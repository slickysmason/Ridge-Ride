'use strict';

const activityArchive=(()=>{
  const megabyte=1024*1024, maxActivity=32*megabyte, decoder=new TextDecoder();
  const crcTable=Uint32Array.from({length:256},(_,value)=>{
    for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1) ? 0xedb88320 : 0);
    return value;
  });
  const number=value=>value!==null && value!=='' && Number.isFinite(Number(value)) ? Number(value) : null;
  const read=async(blob,offset,size)=>{
    if(!Number.isSafeInteger(offset) || !Number.isSafeInteger(size) || offset<0 || size<0 || offset+size>blob.size)
      throw new Error('The ZIP directory is incomplete.');
    return new DataView(await blob.slice(offset,offset+size).arrayBuffer());
  };
  async function inflate(blob,format,limit=maxActivity){
    const reader=blob.stream().pipeThrough(new DecompressionStream(format)).getReader();
    const parts=[];
    let size=0;
    try{
      for(;;){
        const {value,done}=await reader.read();
        if(done)break;
        size+=value.length;
        if(size>limit)throw new Error('Expanded activity file is too large.');
        parts.push(value);
      }
      return new Blob(parts);
    }finally{await reader.cancel().catch(()=>{});}
  }
  async function directory(file){
    const start=Math.max(0,file.size-65557),tail=await read(file,start,file.size-start);
    let at=tail.byteLength-22;
    for(;at>=0;at--){
      if(tail.getUint32(at,true)===0x06054b50 && at+22+tail.getUint16(at+20,true)===tail.byteLength)break;
    }
    if(at<0 || tail.getUint16(at+4,true) || tail.getUint16(at+6,true))throw new Error('Choose a complete, single-file ZIP archive.');
    let count=tail.getUint16(at+10,true),size=tail.getUint32(at+12,true),offset=tail.getUint32(at+16,true);
    const u64=(view,index)=>Number(view.getBigUint64(index,true));
    if(count===65535 || size===0xffffffff || offset===0xffffffff){
      const locator=await read(file,start+at-20,20);
      if(locator.getUint32(0,true)!==0x07064b50 || locator.getUint32(16,true)!==1)throw new Error('The ZIP64 directory is invalid.');
      const end=await read(file,u64(locator,8),56);
      if(end.getUint32(0,true)!==0x06064b50 || end.getUint32(16,true) || end.getUint32(20,true))throw new Error('The ZIP64 directory is invalid.');
      count=u64(end,32);size=u64(end,40);offset=u64(end,48);
    }
    if(count>120000 || size>48*megabyte)throw new Error('This ZIP directory is too large.');
    const view=await read(file,offset,size),entries=[];
    for(let index=0,i=0;i<count;i++){
      if(index+46>size || view.getUint32(index,true)!==0x02014b50)throw new Error('The ZIP directory is damaged.');
      const length=view.getUint16(index+28,true),extra=view.getUint16(index+30,true),comment=view.getUint16(index+32,true);
      const nameStart=index+46,extraStart=nameStart+length,end=extraStart+extra;
      if(end+comment>size)throw new Error('The ZIP directory is truncated.');
      const name=decoder.decode(new Uint8Array(view.buffer,nameStart,length)).replaceAll('\\','/');
      let expanded=view.getUint32(index+24,true),packed=view.getUint32(index+20,true),local=view.getUint32(index+42,true);
      for(let p=extraStart;p+4<=end;){
        const type=view.getUint16(p,true),length=view.getUint16(p+2,true),stop=p+4+length;
        p+=4;
        if(stop>end)throw new Error('The ZIP entry is invalid.');
        if(type===1){
          if(expanded===0xffffffff && p+8<=stop){expanded=u64(view,p);p+=8;}
          if(packed===0xffffffff && p+8<=stop){packed=u64(view,p);p+=8;}
          if(local===0xffffffff && p+8<=stop)local=u64(view,p);
        }
        p=stop;
      }
      entries.push({name,expanded,packed,local,method:view.getUint16(index+10,true),flags:view.getUint16(index+8,true),crc:view.getUint32(index+16,true)});
      index=end+comment;
    }
    return entries;
  }
  async function unpack(file,entry,limit=maxActivity){
    const {local,packed,expanded,method,flags}=entry;
    if(flags&1 || packed>limit || expanded>limit || ![0,8].includes(method))throw new Error('Unsupported or oversized ZIP entry.');
    const header=await read(file,local,30);
    if(header.getUint32(0,true)!==0x04034b50)throw new Error('The ZIP entry is damaged.');
    const offset=local+30+header.getUint16(26,true)+header.getUint16(28,true);
    if(!Number.isSafeInteger(offset+packed) || offset+packed>file.size)throw new Error('The ZIP entry is truncated.');
    const chunk=file.slice(offset,offset+packed),blob=method===0 ? chunk : await inflate(chunk,'deflate-raw',limit);
    if(blob.size!==expanded)throw new Error('The ZIP entry has an invalid size.');
    const bytes=new Uint8Array(await blob.arrayBuffer());
    let crc=0xffffffff;
    for(const byte of bytes)crc=crcTable[(crc^byte)&255]^(crc>>>8);
    if(((crc^0xffffffff)>>>0)!==entry.crc)throw new Error('The ZIP entry did not pass its checksum.');
    return blob;
  }
  function csv(text){
    const records=[];
    let row=[],value='',quoted=false;
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(c==='"'){
        if(quoted && text[i+1]==='"'){value+='"';i++;}
        else quoted=!quoted;
      }else if(!quoted && (c===',' || c==='\n' || c==='\r')){
        row.push(value);value='';
        if(c!==','){records.push(row);row=[];if(c==='\r' && text[i+1]==='\n')i++;}
      }else value+=c;
    }
    if(value || row.length)records.push([...row,value]);
    const headings=records.shift() ?? [];
    const col=name=>headings.findIndex(field=>field.trim().toLowerCase()===name);
    const file=col('filename'),type=col('activity type'),name=col('activity name');
    return new Map(records.filter(row=>row[file]).map(row=>[row[file].trim().split(/[\\/]/).at(-1).toLowerCase(),{type:row[type],name:row[name]}]));
  }
  const cycling=type=>/ride|cycling|biking|bicycle|velomobile|handcycle/i.test(type ?? '');
  const descendants=(node,name)=>[...node.getElementsByTagNameNS('*',name)];
  const field=(node,name)=>node.getElementsByTagNameNS('*',name)[0]?.textContent ?? null;
  function geoDistance(a,b){
    const rad=Math.PI/180;
    const value=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lon-a.lon)*rad/2)**2;
    return 12742000*Math.asin(Math.sqrt(Math.min(1,value)));
  }
  async function xmlActivity(file,options){
    const xml=await file.text();
    if(/<!DOCTYPE/i.test(xml))throw new Error('Unsupported activity XML.');
    const doc=new DOMParser().parseFromString(xml,'application/xml'),root=doc.documentElement;
    if(root.localName==='parsererror' || doc.querySelector('parsererror'))throw new Error('Activity XML is invalid.');
    const gpx=root.localName==='gpx';
    if(!gpx && root.localName!=='TrainingCenterDatabase')throw new Error('Choose a GPX or TCX activity.');
    const groups=gpx ? descendants(root,'trkseg') : descendants(root,'Activity').filter(item=>cycling(item.getAttribute('Sport')));
    if(gpx && !options.cycling && !cycling(field(root,'type')))throw new Error('No verified cycling session was found.');
    const raw=[];
    for(const [segment,group] of groups.entries()){
      for(const point of descendants(group,gpx ? 'trkpt' : 'Trackpoint')){
        const at=Date.parse(field(point,gpx ? 'time' : 'Time'));
        if(!Number.isFinite(at))continue;
        raw.push({at,segment,lat:number(gpx ? point.getAttribute('lat') : field(point,'LatitudeDegrees')),
          lon:number(gpx ? point.getAttribute('lon') : field(point,'LongitudeDegrees')),
          elevation:number(field(point,gpx ? 'ele' : 'AltitudeMeters')),distance:number(field(point,'DistanceMeters')),
          power:number(field(point,'Watts') ?? field(point,'power')),cadence:number(field(point,'Cadence') ?? field(point,'cad')),
          speed:number(field(point,'Speed') ?? field(point,'speed')),
          heart:number(field(point,'HeartRateBpm') ?? field(point,'hr'))});
      }
    }
    raw.sort((a,b)=>a.at-b.at);
    const start=raw[0]?.at,seconds=(raw.at(-1)?.at-start)/1000;
    if(!(seconds>0 && seconds<=172800))throw new Error('No timed cycling track was found.');
    let distance=null,ascent=null;
    const samples=[];
    for(const sample of raw){
      const previous=samples.at(-1),dt=(sample.at-(previous?.at ?? sample.at))/1000;
      if(dt===0 && previous)continue;
      if(previous?.segment===sample.segment){
        if([sample.lat,sample.lon,previous.lat,previous.lon].every(Number.isFinite)){
          const delta=geoDistance(previous,sample);
          distance=(distance ?? 0)+delta;
          sample.speed??=delta/dt;
        }
        if([sample.elevation,previous.elevation].every(Number.isFinite))ascent=(ascent ?? 0)+Math.max(0,sample.elevation-previous.elevation);
      }
      sample.distance??=distance;
      sample.t=(sample.at-start)/1000;
      samples.push(sample);
    }
    const bytes=await file.arrayBuffer(), digest=await crypto.subtle.digest('SHA-256',bytes);
    const hash=[...new Uint8Array(digest)].map(value=>value.toString(16).padStart(2,'0')).join('');
    const folded=trainingMetrics.section(samples,0,seconds);
    const summary={id:'archive-'+hash,kind:'ride',day:trainingMetrics.day(start),startedAt:start,seconds,elapsed:seconds,
      title:options.title || field(root,'name') || file.name,mode:'Cycling',distance:samples.findLast(sample=>sample.distance!==null)?.distance ?? null,ascent,
      source:'Activity archive',metrics:{avgPower:folded.average.power,avgHeart:folded.average.heart,avgSpeed:folded.average.speed,avgCadence:folded.average.cadence},
      ftp:null,score:null,laps:0};
    summary.ftp=trainingMetrics.selectedFtp(summary,await coachingData.ftpHistory());
    summary.performance=trainingMetrics.calculate(samples,seconds,summary.ftp,summary.metrics.avgPower);
    return [{summary,samples,fit:{name:file.name,bytes,gps:samples.some(sample=>sample.lat!==null && sample.lon!==null)},details:{}}];
  }
  async function decode(blob,filename,options={}){
    if(blob.size>maxActivity)throw new Error('Activity file is larger than 32 MB.');
    let name=filename.split(/[\\/]/).at(-1).slice(0,180);
    const magic=new Uint8Array(await blob.slice(0,16).arrayBuffer());
    if(magic[0]===31 && magic[1]===139){
      blob=await inflate(blob,'gzip');
      name=name.replace(/\.gz$/i,'');
    }
    if(!/\.(fit|tcx|gpx)$/i.test(name)){
      const probe=new Uint8Array(await blob.slice(0,4096).arrayBuffer()),text=decoder.decode(probe);
      if(decoder.decode(probe.slice(8,12))==='.FIT')name+='.fit';
      else if(/<TrainingCenterDatabase\b/i.test(text))name+='.tcx';
      else if(/<gpx\b/i.test(text))name+='.gpx';
      else throw new Error('Original file is not a FIT, TCX or GPX activity.');
    }
    const file=new File([blob],name);
    return /\.fit$/i.test(name) ? fitImport.read(file) : xmlActivity(file,options);
  }
  async function importZip(file,onProgress=()=>{},signal){
    const entries=await directory(file);
    const manifest=entries.find(entry=>/(^|\/)activities\.csv$/i.test(entry.name));
    const tags=manifest ? csv(await (await unpack(file,manifest,48*megabyte)).text()) : new Map();
    const rides=entries.filter(entry=>/\.(fit|tcx|gpx)(\.gz)?$/i.test(entry.name));
    const result={added:0,duplicates:0,skipped:0,failed:0};
    for(const [index,entry] of rides.entries()){
      if(signal?.aborted)break;
      const name=entry.name.split('/').at(-1);
      const tag=tags.get(name.toLowerCase());
      if(tag?.type && !cycling(tag.type)){result.skipped++;continue;}
      onProgress(index+1,rides.length);
      try{
        const activities=await decode(await unpack(file,entry),name,{cycling:cycling(tag?.type),title:tag?.name});
        for(const activity of activities){
          activity.summary={...activity.summary,title:String(tag?.name || activity.summary.title).slice(0,160),
            source:'Activity archive',provenance:'user-original-archive',coachEligible:true};
          if(await rideCalendarStore.importRide(activity))result.added++;
          else result.duplicates++;
        }
      }catch(error){
        if(/No (cycling|verified cycling)/.test(error.message))result.skipped++;
        else result.failed++;
      }
    }
    return {...result,total:rides.length,cancelled:Boolean(signal?.aborted)};
  }
  return {decode,importZip};
})();
