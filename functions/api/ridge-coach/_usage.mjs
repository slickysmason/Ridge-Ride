const limitsFrom=env=>{
  const limit=(name,fallback,whole=false)=>{
    const value=env[name]===undefined ? fallback : Number(env[name]);
    if(!Number.isFinite(value) || value<=0 || (whole && !Number.isSafeInteger(value)))throw new Error('Invalid '+name);
    return value;
  };
  return {dailyCalls:limit('RIDGE_DAILY_CALLS',35,true),dailyTokens:limit('RIDGE_DAILY_TOKENS',300000,true),
    dailyUsd:limit('RIDGE_DAILY_USD',.5),monthlyUsd:limit('RIDGE_MONTHLY_USD',5)};
};
const utcDay=()=>new Date().toISOString().slice(0,10);

// scope: a rider with their own key gets their own count. The site owner (null) keeps the original one.
export async function usageMeter(env,scope=null){
  const table=scope ? 'ridge_coach_usage_riders_v1' : 'ridge_coach_usage_v1', monthOf=day=>(scope ? scope+':' : '')+day.slice(0,7);
  const limits=limitsFrom(env),db=env.DB;
  if(!db)throw new Error('Space database is unavailable');
  await db.exec('CREATE TABLE IF NOT EXISTS '+table+' (month_key VARCHAR('+(scope ? 60 : 7)+') PRIMARY KEY, day_key VARCHAR(10) NOT NULL, revision BIGINT NOT NULL, calls BIGINT NOT NULL, tokens BIGINT NOT NULL, day_cost BIGINT NOT NULL, month_cost BIGINT NOT NULL)');
  const sql=(query,...values)=>db.prepare(query).bind(...values);
  const read=month=>sql('SELECT day_key, revision, calls, tokens, day_cost, month_cost FROM '+table+' WHERE month_key=?',month).first();
  const snapshot=(row,day)=>{
    const current=row?.day_key===day;
    return {...limits,calls:current ? Number(row.calls) : 0,tokens:current ? Number(row.tokens) : 0,
      usd:current ? Number(row.day_cost)/1e6 : 0,monthUsd:Number(row?.month_cost ?? 0)/1e6};
  };
  async function apply(month,row,sqlFields,values){
    const result=await sql('UPDATE '+table+' SET '+sqlFields+', revision=revision+1 WHERE month_key=? AND revision=?',
      ...values,month,Number(row.revision)).run();
    const changes=result?.meta?.changes;
    if(typeof changes!=='number')throw new Error('Database did not confirm the usage write');
    return changes===1;
  }
  return {
    async report(){
      const day=utcDay();
      return snapshot(await read(monthOf(day)),day);
    },
    async reserve(tokens,cost){
      for(let retry=0;retry<8;retry++){
        const day=utcDay(),month=monthOf(day);
        let row=await read(month);
        if(!row){
          await sql('INSERT INTO '+table+' (month_key,day_key,revision,calls,tokens,day_cost,month_cost) VALUES (?,?,0,0,0,0,0) ON DUPLICATE KEY UPDATE revision=revision',month,day).run();
          row=await read(month);
        }
        if(row.day_key>day)continue;
        const used=snapshot(row,day);
        const dayCost=(row.day_key===day ? Number(row.day_cost) : 0)+cost;
        const monthCost=Number(row.month_cost)+cost;
        if(used.calls>=limits.dailyCalls || used.tokens+tokens>limits.dailyTokens ||
          dayCost>Math.floor(limits.dailyUsd*1e6) || monthCost>Math.floor(limits.monthlyUsd*1e6))return null;
        if(await apply(month,row,'day_key=?, calls=?, tokens=?, day_cost=?, month_cost=?',
          [day,used.calls+1,used.tokens+tokens,dayCost,monthCost]))return {day,month,tokens,cost};
      }
      throw new Error('Could not reserve coach usage');
    },
    async settle(ticket,tokens,cost){
      for(let retry=0;retry<8;retry++){
        const row=await read(ticket.month);
        if(row.day_key===ticket.day){
          if(await apply(ticket.month,row,'tokens=?, day_cost=?, month_cost=?',
            [Number(row.tokens)+tokens-ticket.tokens,Number(row.day_cost)+cost-ticket.cost,Number(row.month_cost)+cost-ticket.cost]))return;
        } else if(await apply(ticket.month,row,'month_cost=?',[Number(row.month_cost)+cost-ticket.cost]))return;
      }
      throw new Error('Could not settle coach usage');
    }
  };
}
