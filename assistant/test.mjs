import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('schema.sql',import.meta.url),'utf8'));
const env={DB:{prepare(sql){const stmt=db.prepare(sql);return {bind(...args){return {run:()=>({meta:stmt.run(...args)}),first:()=>stmt.get(...args)}}}}},OWNER_ID:'123',GITHUB_CLIENT_ID:'mock',GITHUB_CLIENT_SECRET:'mock',SITE:'https://site.test',DEEPSEEK_API_KEY:'mock'};
let user=456,calls=0,key='';
global.fetch=async url=>{
 if(url==='https://github.com/login/oauth/access_token')return Response.json({access_token:'mock'});
 if(url==='https://api.github.com/user')return Response.json({id:user});
 assert.equal(url,'https://api.deepseek.com/chat/completions');
 calls++;
 return Response.json({choices:[{message:{content:'test'}}]})
};
const post=(path,body={question:'hello',context:'note'},origin=env.SITE)=>worker.fetch(new Request('https://service.test/'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(body)}),env);
const login=()=>post('login',{code:'12345678',verifier:'0'.repeat(64)});
assert.equal((await post('ask')).status,401);
assert.equal((await login()).status,403);
user=123;key=(await (await login()).json()).key;
assert.equal((await post('ask',{},'https://other.test')).status,403);
assert.equal((await post('ask',{question:'x'.repeat(801),context:''})).status,400);
assert.equal(calls,0);
const results=await Promise.all(Array.from({length:55},()=>post('ask')));
assert.ok(results.every(r=>r.status===200));
assert.equal(calls,55);
await post('logout');assert.equal((await post('ask')).status,401);
console.log('Auth, origin, bounds, 55 requests without a quota and logout passed');
