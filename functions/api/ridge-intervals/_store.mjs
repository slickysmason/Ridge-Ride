const table='ridge_intervals_v1',day=86400000;
const text=new TextEncoder(),decode=new TextDecoder();
export function base64(bytes){
  let value='';
  for(let offset=0;offset<bytes.length;offset+=8192)value+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
  return btoa(value).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
export const unbase64=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),character=>character.charCodeAt(0));
export const nonce=()=>base64(crypto.getRandomValues(new Uint8Array(32)));
const digest=value=>crypto.subtle.digest('SHA-256',text.encode(value));
export async function same(a,b){
  if(typeof a!=='string' || !a || a.length>512 || typeof b!=='string' || !b)return false;
  const [x,y]=await Promise.all([digest(a),digest(b)]);
  const lhs=new Uint8Array(x),rhs=new Uint8Array(y);
  let diff=0;
  for(let i=0;i<lhs.length;i++)diff|=lhs[i]^rhs[i];
  return diff===0;
}
export async function signed(secret,value){
  const key=await crypto.subtle.importKey('raw',await digest('sign:'+secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return base64(new Uint8Array(await crypto.subtle.sign('HMAC',key,text.encode(value))));
}
export async function store(env){
  if(!env.DB)throw new Error('Spacefast database is unavailable.');
  const db=env.DB;
  await db.exec('CREATE TABLE IF NOT EXISTS '+table+' (k VARCHAR(140) PRIMARY KEY, payload MEDIUMTEXT NOT NULL, expires BIGINT NOT NULL)');
  const sql=(query,...args)=>db.prepare(query.replaceAll('{table}',table)).bind(...args);
  const key=await crypto.subtle.importKey('raw',await digest('encrypt:'+env.INTERVALS_STORAGE_KEY),'AES-GCM',false,['encrypt','decrypt']);
  async function seal(k,value){
    const iv=crypto.getRandomValues(new Uint8Array(12)),additionalData=text.encode(k);
    const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,text.encode(JSON.stringify(value)));
    return base64(iv)+'.'+base64(new Uint8Array(ciphertext));
  }
  async function reveal(row){
    const [iv,body]=row.payload.split('.');
    const value=await crypto.subtle.decrypt({name:'AES-GCM',iv:unbase64(iv),additionalData:text.encode(row.k)},key,unbase64(body));
    return JSON.parse(decode.decode(value));
  }
  const getRow=k=>sql('SELECT k,payload,expires FROM {table} WHERE k=? AND expires>?',k,Date.now()).first();
  const remove=k=>sql('DELETE FROM {table} WHERE k=?',k).run();
  const write=async(k,value)=>{
    const encrypted=await seal(k,value);
    await sql('INSERT INTO {table} (k,payload,expires) VALUES (?,?,?) ON DUPLICATE KEY UPDATE payload=VALUES(payload),expires=VALUES(expires)',k,encrypted,8640000000000000).run();
  };
  return {
    get:async k=>{const row=await getRow(k);return row ? reveal(row) : null;},
    async page(prefix,after,count){
      const rows=await sql('SELECT k,payload FROM {table} WHERE k LIKE ? AND k>? ORDER BY k LIMIT ?',prefix+'%',after,count).all();
      return Promise.all(rows.results.map(async row=>({key:row.k,value:await reveal(row)})));
    },
    write,remove,
    clear:prefix=>sql('DELETE FROM {table} WHERE k LIKE ?',prefix+'%').run(),
    async lease(job,run){
      const k='lock:'+job,claim=nonce(),now=Date.now();
      await sql('INSERT INTO {table} (k,payload,expires) VALUES (?,?,?) ON DUPLICATE KEY UPDATE k=k',k,claim,now+35000).run();
      await sql('UPDATE {table} SET payload=?,expires=? WHERE k=? AND expires<=?',claim,now+35000,k,now).run();
      const held=await getRow(k);
      if(held?.payload!==claim)return null;
      try{return await run();}
      finally{await sql('DELETE FROM {table} WHERE k=? AND payload=?',k,claim).run();}
    }
  };
}
export {day};
