import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {store} from './store.js'
import {api} from './api.js'
const wallet=i=>'0x'+i.toString(16).padStart(40,'0')
async function fixture(t){
  let now=100000
  const db=store(':memory:')
  const s=api(db,{address:'fixture',verify:async(_,sig)=>sig==='valid',
    bond:async w=>({units:w===wallet(0)?10:w===wallet(11)?0:1,depositedAt:100,accessUntil:145}),
    read:async()=>({balanceWei:'123'})},()=>now)
  s.listen(0,'127.0.0.1');await once(s,'listening')
  t.after(()=>{s.close();db.close()})
  const call=(path,token,body)=>fetch('http://127.0.0.1:'+s.address().port+'/api/'+path,{
    headers:{Authorization:'Bearer '+token},...(body?{method:'POST',body:JSON.stringify(body)}:{})
  })
  async function login(i){
    const {challengeId}=await (await call('auth/challenge',null,{address:wallet(i)})).json()
    const verify=signature=>call('auth/verify',null,{challengeId,signature})
    assert.equal((await verify('bad')).status,401)
    const both=await Promise.all([verify('valid'),verify('valid')])
    assert.deepEqual(both.map(r=>r.status).sort(),[200,401])
    return (await both.find(r=>r.ok).json()).token
  }
  return {login,call,advance:n=>now+=n}
}
test('HTTP costs, independent expiry and hard 45s cutoff',async t=>{
  const {call,login,advance}=await fixture(t)
  assert.equal((await call('status')).status,401)
  assert.equal((await call('balance',await login(11))).status,402)
  const a=await login(0),b=await login(0)
  const left=async(path,token)=>(await (await call(path,token)).json()).available
  assert.equal(await left('report',a),5)
  advance(1000)
  assert.equal(await left('profile',b),3)
  assert.equal(await left('balance',a),2)
  assert.equal((await call('report',a)).status,429)
  advance(13999)
  assert.equal(await left('status',b),2)
  advance(1)
  assert.equal(await left('status',a),7)
  advance(1000)
  assert.equal(await left('status',b),10)
  advance(29000)
  assert.equal((await call('balance',a)).status,402)
})
test('20 concurrent requests, shared wallet vs 10 wallets',async t=>{
  const {call,login}=await fixture(t)
  for(const ids of [[0,0],Array.from({length:10},(_,i)=>i+1)]){
    const tokens=await Promise.all(ids.map(login))
    const out=await Promise.all(Array.from({length:20},(_,i)=>call('balance',tokens[i%tokens.length])))
    for(const status of [200,429])assert.equal(out.filter(r=>r.status===status).length,10)
  }
})
test('quota persists across reopen and expired challenges cannot be used',()=>{
  const dir=mkdtempSync(tmpdir()+'/stake-')
  const file=dir+'/test.sqlite'
  let db=store(file)
  try{
    db.reserve('a',5,5,60000,()=>0)
    const {challengeId}=db.challenge('a','test',0)
    db.close();db=store(file)
    assert.equal(db.consume(challengeId,120000),null)
    assert.equal(db.reserve('a',5,1,60000,()=>1).code,429)
  }finally{db.close();rmSync(dir,{recursive:true})}
})
