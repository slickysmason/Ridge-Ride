// Who is signed in, and what's kept secret for them. Used by the account server and by the Coach, so
// signing in to Ridge Ride is all a device needs.
import {base64,unbase64} from '../ridge-intervals/_store.mjs';

const encoder=new TextEncoder(), tables=new WeakMap(), secretTables=new WeakMap();
export const hash=async value=>new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
export const key43=value=>/^[A-Za-z0-9_-]{43}$/.test(value ?? '');
// Each rider has their own account; RIDGE_ACCOUNT_STORAGE_KEY encrypts everything at rest.
export const configured=env=>env.DB && key43(env.RIDGE_ACCOUNT_STORAGE_KEY);
export const digestToken=async(env,token)=>base64(await hash('ridge-account-session:'+token+':'+env.RIDGE_ACCOUNT_STORAGE_KEY));
export const query=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
export const cleanEmail=value=>typeof value==='string' ? value.trim().toLowerCase() : '';
// The site owner: the original single-account email. Their old synced data moves into their account.
export const ownerEmail=env=>cleanEmail(env.RIDGE_ACCOUNT_EMAIL ?? '');

export function createTables(env){
  if(!tables.has(env.DB))tables.set(env.DB,(async()=>{
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_users (id VARCHAR(43) PRIMARY KEY, email VARCHAR(254) NOT NULL UNIQUE, salt VARCHAR(43) NOT NULL, secret VARCHAR(43) NOT NULL, created BIGINT NOT NULL)');
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_sessions (id VARCHAR(43) PRIMARY KEY, account VARCHAR(43) NOT NULL, expires BIGINT NOT NULL)');
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_records (account VARCHAR(43) NOT NULL, id VARBINARY(650) NOT NULL, revision VARCHAR(64) NOT NULL, payload MEDIUMTEXT NOT NULL, PRIMARY KEY (account,id))');
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_public (account VARCHAR(43) PRIMARY KEY, pid VARCHAR(22) NOT NULL UNIQUE, shared INT NOT NULL, card TEXT NOT NULL, updated BIGINT NOT NULL)');
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_feed (account VARCHAR(43) NOT NULL, id VARCHAR(160) NOT NULL, started BIGINT NOT NULL, summary TEXT NOT NULL, PRIMARY KEY (account,id))');
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_kudos (account VARCHAR(43) NOT NULL, ride VARCHAR(160) NOT NULL, giver VARCHAR(43) NOT NULL, PRIMARY KEY (account,ride,giver))');
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_parts (account VARCHAR(43) NOT NULL, id VARBINARY(650) NOT NULL, part INT NOT NULL, revision VARCHAR(64) NOT NULL, payload MEDIUMTEXT NOT NULL, PRIMARY KEY (account,id,part))');
    await env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_failures (email VARCHAR(254) PRIMARY KEY, count INT NOT NULL, since BIGINT NOT NULL)');
  })().catch(error=>{tables.delete(env.DB);throw error;}));
  return tables.get(env.DB);
}

export async function session(request,env){
  const match=(request.headers.get('Cookie') ?? '').match(/(?:^|;\s*)__Host-ridge_account=([A-Za-z0-9_-]{43})(?=;|$)/);
  if(!match)return null;
  await createTables(env);
  return query(env,'SELECT u.id,u.email FROM ridge_user_sessions s JOIN ridge_users u ON u.id=s.account WHERE s.id=? AND s.expires>?',
    await digestToken(env,match[1]),Date.now()).first();
}

export async function recordCipher(env,id,revision,value,decrypt=false){
  const key=await crypto.subtle.importKey('raw',await hash('ridge-account-storage:'+env.RIDGE_ACCOUNT_STORAGE_KEY),
    'AES-GCM',false,[decrypt ? 'decrypt' : 'encrypt']);
  const additionalData=encoder.encode(JSON.stringify([id,revision]));
  if(decrypt){
    const [iv,ciphertext]=value.split('.');
    return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unbase64(iv),additionalData},key,unbase64(ciphertext)));
  }
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,encoder.encode(value));
  return base64(iv)+'.'+base64(new Uint8Array(bytes));
}

// ---- The Coach's setup for one rider: their own Gemini key (encrypted) and the model they picked. ----
export const coachModels=['gemini-3.5-flash','gemini-2.5-flash','gemini-3.1-flash-lite','gpt-6.2-sol','gpt-6.2-astra','gpt-6-luna'];
const secretId='coach:gemini-key';
function secretTable(env){
  if(!secretTables.has(env.DB))secretTables.set(env.DB,env.DB.exec('CREATE TABLE IF NOT EXISTS ridge_user_coach (account VARCHAR(43) PRIMARY KEY, payload TEXT NOT NULL, model VARCHAR(40) NOT NULL, updated BIGINT NOT NULL)')
    .catch(error=>{secretTables.delete(env.DB);throw error;}));
  return secretTables.get(env.DB);
}
export async function coachSetup(env,account){
  await secretTable(env);
  const row=await query(env,'SELECT payload,model,updated FROM ridge_user_coach WHERE account=?',account).first();
  let key=null;
  // Tied to this account: the row is useless copied onto someone else's. Unreadable means not set.
  if(row?.payload){try{key=await recordCipher(env,secretId,account,row.payload,true);}catch{key=null;}}
  return {key,model:row?.model || null,updated:row ? Number(row.updated) : null};
}
export async function saveCoachSetup(env,account,{key,model}){
  await secretTable(env);
  await query(env,'INSERT IGNORE INTO ridge_user_coach (account,payload,model,updated) VALUES (?,?,?,?)',account,'','',Date.now()).run();
  if(key!==undefined)await query(env,'UPDATE ridge_user_coach SET payload=?,updated=? WHERE account=?',
    key===null ? '' : await recordCipher(env,secretId,account,key),Date.now(),account).run();
  if(model!==undefined)await query(env,'UPDATE ridge_user_coach SET model=?,updated=? WHERE account=?',model,Date.now(),account).run();
}
