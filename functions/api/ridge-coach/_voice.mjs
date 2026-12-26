// The race coach's voice: Gemini text-to-speech, with its own small daily limit so race radio
// never uses up the Coach chat's allowance.
// The lighter model first: race radio needs speed more than studio quality.
const models=['gemini-3.8-flash-lite-tts','gemini-3.8-flash-tts','gemini-3.1-flash-tts-preview'];
export const voices=['Fenrir','Algenib','Puck','Orus','Kore','Sadachbia','Charon','Achird'];

async function count(env,scope){
  const table=scope ? 'ridge_voice_usage_riders_v1' : 'ridge_voice_usage_v1';
  const db=env.DB;
  if(!db)throw new Error('Space database is unavailable');
  const limit=Number(env.RIDGE_DAILY_VOICE ?? 300);
  await db.exec('CREATE TABLE IF NOT EXISTS '+table+' (day_key VARCHAR('+(scope ? 60 : 10)+') PRIMARY KEY, calls BIGINT NOT NULL)');
  const day=(scope ? scope+':' : '')+new Date().toISOString().slice(0,10);
  const row=await db.prepare('SELECT calls FROM '+table+' WHERE day_key=?').bind(day).first();
  const calls=Number(row?.calls ?? 0);
  if(calls>=limit)return {ok:false,calls,limit};
  if(row)await db.prepare('UPDATE '+table+' SET calls=calls+1 WHERE day_key=?').bind(day).run();
  else await db.prepare('INSERT INTO '+table+' (day_key, calls) VALUES (?, 1)').bind(day).run();
  return {ok:true,calls:calls+1,limit};
}
function audioFrom(result){
  for(const step of result?.steps ?? []){
    if(step.type!=='model_output')continue;
    for(const part of step.content ?? [])if(part.type==='audio' && part.data)return part.data;
  }
  return result?.output_audio?.data ?? null;
}
export async function speak({env,body,headers,scope=null}){
  const text=typeof body?.text==='string' ? body.text.trim() : '';
  const style=typeof body?.style==='string' ? body.style.trim().slice(0,160) : 'energetic';
  const voice=voices.includes(body?.voice) ? body.voice : voices[0];
  if(!text || text.length>400)return Response.json({error:'Say something short.'},{status:400,headers});
  if(!env.GEMINI_API_KEY)return Response.json({error:'Set GEMINI_API_KEY under Variables for this Space to give the coach a voice.'},{status:503,headers});
  const used=await count(env,scope);
  if(!used.ok)return Response.json({error:'The coach’s voice reached today’s limit ('+used.limit+' lines).'},{status:429,headers});
  let last='', quota=false;
  const started=Date.now();
  // The style goes in the speech-metadata field (the text is read word for word, so no stage directions
  // in it). A model that refuses the field gets the words alone.
  const request=(model,styled)=>({model,
    input:[{type:'user_input',content:[styled ? {type:'text',text,annotations:[{type:'speech_metadata',style}]} : {type:'text',text}]}],
    response_format:{type:'audio'},generation_config:{speech_config:[{voice}]}});
  const tried=[];
  for(const model of models){
    // Never run past Spacefast's time limit trying more models.
    if(Date.now()-started>9000)break;
    for(const styled of [true,false]){
      let response;
      try{
        response=await fetch('https://generativelanguage.googleapis.com/v1beta/interactions',{method:'POST',signal:AbortSignal.timeout(Math.max(3000,18000-(Date.now()-started))),
          headers:{'x-goog-api-key':env.GEMINI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(request(model,styled))});
      }catch(failure){
        last='Gemini could not be reached ('+(failure?.name==='TimeoutError' ? 'no answer within 18 seconds' : String(failure?.cause?.code ?? failure?.message ?? failure).slice(0,120))+').';
        return Response.json({error:last},{status:502,headers});
      }
      if(!response.ok){
        const detail=await response.json().catch(()=>null);
        const message=detail?.error?.message ?? 'HTTP '+response.status;
        tried.push(model.replace('gemini-','')+(styled ? '' : ' (no style)')+': '+message.slice(0,90));
        last=message;
        if(response.status===429)quota=true;
        // A 400 can mean this model won't take the style: try it once with the words alone.
        if(styled && response.status===400)continue;
        break;
      }
      const data=audioFrom(await response.json().catch(()=>null));
      if(!data){tried.push(model+': no audio');last='Gemini returned no audio.';break;}
      const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
      return new Response(bytes,{headers:{...headers,'Content-Type':'audio/wav','X-Voice-Model':model,'X-Voice-Style':styled ? 'styled' : 'plain','X-Voice-Calls':String(used.calls)}});
    }
  }
  if(tried.length)last=tried.join(' · ');
  // Every voice model said "quota": Gemini's free tier allows only a few voice lines a minute and a day.
  if(quota)return Response.json({error:'Gemini’s voice quota is used up for now (the free tier allows only a few voice lines per minute and per day). '+last.slice(0,120)},{status:429,headers});
  return Response.json({error:last || 'No voice model is available.'},{status:502,headers});
}
