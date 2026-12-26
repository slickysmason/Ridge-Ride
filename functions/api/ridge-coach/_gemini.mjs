// Google Gemini (free tier available) behind the same Coach protocol the app already speaks.
// The app sends OpenAI Responses-style items (messages, function_call, function_call_output,
// reasoning); this turns them into Gemini contents and turns Gemini's stream back into the
// app's {delta} / {end, items} events. Gemini 3 needs each function call's thoughtSignature sent
// back on the next turn, so it rides along as a 'reasoning' item the app already stores and returns.
import {coachTools} from './_tools.mjs';

const base='https://generativelanguage.googleapis.com/v1beta/models/';
const signaturePrefix='gemini:';
export const isGeminiSignature=item=>item?.type==='reasoning' && typeof item.encrypted_content==='string' && item.encrypted_content.startsWith(signaturePrefix);

const declarations=coachTools.map(tool=>({name:tool.name,description:tool.description,parametersJsonSchema:tool.parameters}));

function parseJson(text,fallback){try{return JSON.parse(text);}catch{return fallback;}}

export function geminiContents(input){
  const signatures=new Map(), names=new Map(), contents=[];
  for(const item of input){
    if(isGeminiSignature(item)){
      const value=parseJson(item.encrypted_content.slice(signaturePrefix.length),null);
      if(value?.call_id && value.signature)signatures.set(value.call_id,value.signature);
    }
    if(item.type==='function_call')names.set(item.call_id,item.name);
  }
  const push=(role,part)=>{
    const last=contents.at(-1);
    if(last?.role===role)last.parts.push(part);else contents.push({role,parts:[part]});
  };
  for(const item of input){
    if(item.role==='user')push('user',{text:item.content});
    else if(item.role==='assistant')push('model',{text:item.content});
    else if(item.type==='function_call'){
      const part={functionCall:{name:item.name,args:parseJson(item.arguments,{})}};
      if(!item.call_id.startsWith('gc_'))part.functionCall.id=item.call_id;
      if(signatures.has(item.call_id))part.thoughtSignature=signatures.get(item.call_id);
      push('model',part);
    } else if(item.type==='function_call_output'){
      const output=parseJson(item.output,item.output);
      const part={functionResponse:{name:names.get(item.call_id) ?? 'unknown',
        response:output && typeof output==='object' && !Array.isArray(output) ? output : {result:output}}};
      if(!item.call_id.startsWith('gc_'))part.functionResponse.id=item.call_id;
      push('user',part);
    }
    // Reasoning items from OpenAI conversations are skipped: Gemini can't read them.
  }
  return contents;
}

export function geminiBody(model,instructions,input,maxOutput,thinking=true){
  const body={systemInstruction:{parts:[{text:instructions}]},contents:geminiContents(input),
    tools:[{functionDeclarations:declarations}],toolConfig:{functionCallingConfig:{mode:'AUTO'}},
    generationConfig:{maxOutputTokens:maxOutput}};
  if(thinking)body.generationConfig.thinkingConfig=model.startsWith('gemini-2.5') ? {thinkingBudget:1024} : {thinkingLevel:'low'};
  return body;
}

export function geminiRequest(model,key,body,stream,timeout){
  return fetch(base+encodeURIComponent(model)+(stream ? ':streamGenerateContent?alt=sse' : ':generateContent'),{method:'POST',
    signal:AbortSignal.timeout(timeout),headers:{'x-goog-api-key':key,'Content-Type':'application/json'},body:JSON.stringify(body)});
}

export const geminiTokens=usage=>usage ? (usage.promptTokenCount ?? 0)+(usage.candidatesTokenCount ?? 0)+(usage.thoughtsTokenCount ?? 0)+(usage.toolUsePromptTokenCount ?? 0) : 0;

// Gemini SSE → the app's stream events.
export function geminiStream(body,{encoded,settle,report}){
  let buffer='',finished=false,usage=null,finish=null;
  const calls=[], decoder=new TextDecoder();
  const close=async controller=>{
    await settle(geminiTokens(usage));
    const items=[];
    for(const call of calls){
      if(call.signature)items.push({type:'reasoning',encrypted_content:signaturePrefix+JSON.stringify({call_id:call.call_id,signature:call.signature})});
      items.push({type:'function_call',name:call.name,call_id:call.call_id,arguments:call.arguments});
    }
    controller.enqueue(encoded({type:'end',items,usage:await report(),incomplete:finish==='MAX_TOKENS' && !calls.length}));
    finished=true;
  };
  return body.pipeThrough(new TransformStream({
    async transform(chunk,controller){
      if(finished)return;
      buffer+=decoder.decode(chunk,{stream:true});
      let end;
      while(!finished && (end=buffer.indexOf('\n'))>=0){
        const line=buffer.slice(0,end).trimEnd();buffer=buffer.slice(end+1);
        if(!line.startsWith('data:'))continue;
        try{
          const event=JSON.parse(line.slice(5).trim());
          if(event.error)throw new Error(event.error.message ?? 'Gemini error');
          if(event.usageMetadata)usage=event.usageMetadata;
          const candidate=event.candidates?.[0];
          for(const part of candidate?.content?.parts ?? []){
            if(part.functionCall){
              calls.push({name:part.functionCall.name,call_id:part.functionCall.id || 'gc_'+crypto.randomUUID(),
                arguments:JSON.stringify(part.functionCall.args ?? {}),signature:part.thoughtSignature ?? null});
            } else if(typeof part.text==='string' && part.text && !part.thought){
              controller.enqueue(encoded({type:'delta',text:part.text}));
            }
          }
          if(candidate?.finishReason){
            finish=candidate.finishReason;
            if(!['STOP','MAX_TOKENS'].includes(finish) && !calls.length)throw new Error('Gemini stopped: '+finish);
          }
        }catch{
          controller.enqueue(encoded({type:'error',message:'The Coach response was interrupted. Check usage before retrying.'}));
          finished=true;
        }
      }
    },
    async flush(controller){
      if(finished)return;
      if(finish)await close(controller);
      else controller.enqueue(encoded({type:'error',message:'The Coach stream ended before completion.'}));
    }
  }));
}

export function geminiError(status,detail=''){
  if(status===400 && /api key/i.test(detail))return 'Gemini rejected the API key. Save it again in Coach settings (or check GEMINI_API_KEY in Spacefast).';
  if(status===401 || status===403)return 'Gemini rejected the API key. Save it again in Coach settings (or check GEMINI_API_KEY in Spacefast).';
  if(status===429)return 'Gemini’s free-tier limit was reached. Wait a minute (or until tomorrow for the daily limit) and try again.';
  if(status===404)return 'That Gemini model is unavailable to this API key. Pick another model in Coach settings.';
  return 'Gemini returned HTTP '+status+(detail ? ': '+detail.slice(0,160) : '')+'.';
}
