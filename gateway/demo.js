// Run only with eleven distinct disposable, funded Monad Testnet accounts.
import {createWalletClient,createPublicClient,http,getAddress} from 'viem'
import {privateKeyToAccount} from 'viem/accounts'
import {monadTestnet as chain} from 'viem/chains'
import abi from '../contracts/StakeGate.abi.json' with {type:'json'}
const address=getAddress(process.env.CONTRACT_ADDRESS)
const config={chain,transport:http(process.env.RPC_URL)}
const rpc=createPublicClient(config)
const accounts=(process.env.DEMO_KEYS||'').split(',').filter(Boolean).map(k=>privateKeyToAccount(k.trim()))
delete process.env.DEMO_KEYS
if(accounts.length!==11||new Set(accounts.map(a=>a.address)).size!==11)throw Error('Expected eleven different test accounts')
if(await rpc.getChainId()!==10143||!await rpc.getCode({address}))throw Error('Check testnet contract')
const unit=10n**16n
const value=i=>i===0?10n*unit:unit
const bond=a=>rpc.readContract({address,abi,functionName:'getBond',args:[a.address]})
async function send(account,i,fn){
  const hash=await createWalletClient({...config,account}).writeContract({address,abi,functionName:fn,value:fn==='deposit'?value(i):0n})
  console.log(fn,account.address,hash)
  const receipt=await rpc.waitForTransactionReceipt({hash})
  if(receipt.status!=='success')throw Error('Transaction failed '+hash)
}
async function batch(fn){
  const results=await Promise.allSettled(accounts.map(fn))
  const failures=results.filter(x=>x.status==='rejected')
  if(failures.length)throw Error(failures.length+' operations failed. Inspect receipts and retry withdrawal when unlocked.')
  return results.map(x=>x.value)
}
const base='http://127.0.0.1:8787/api/'
async function post(path,body){
  const r=await fetch(base+'auth/'+path,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  if(!r.ok)throw Error('Authentication failed')
  return r.json()
}
const get=(path,token)=>fetch(base+path,{redirect:'error',headers:{Authorization:'Bearer '+token}})
async function run(){
  if(process.argv[2]==='withdraw'){
    const {timestamp}=await rpc.getBlock()
    await batch(async(a,i)=>{
      const [amount,,,unlock]=await bond(a)
      if(amount && timestamp>=unlock)await send(a,i,'withdraw')
      else if(amount)throw Error('Still locked')
    })
    return
  }
  if(process.argv[2]!=='deposit')throw Error('Choose deposit or withdraw')
  const tokens=await batch(async(a,i)=>{
    if((await bond(a))[0] || await rpc.getBalance({address:a.address})<=value(i))throw Error('Check funding')
    const {challengeId,message}=await post('challenge',{address:a.address})
    if(!message.startsWith('StakeGate login only\n'+address+'\nMonad Testnet 10143\n'+a.address.toLowerCase()+'\n'+challengeId+'\n'))throw Error('Unexpected challenge')
    return (await post('verify',{challengeId,signature:await a.signMessage({message})})).token
  })
  await batch((a,i)=>send(a,i,'deposit'))
  const initial=await Promise.all(tokens.map(async token=>(await (await get('status',token)).json()).available))
  if(!initial.every((n,i)=>n===Number(value(i)/unit)))throw Error('Unexpected capacity')
  const start=Date.now()
  const results=await Promise.all([tokens.slice(0,1),tokens.slice(1)].map(async list=>{
    const responses=await Promise.all(Array.from({length:20},(_,i)=>get('balance',list[i%list.length])))
    return {wallets:list.length,accepted:responses.filter(r=>r.status===200).length,rejected:responses.filter(r=>r.status===429).length}
  }))
  const elapsed=Date.now()-start
  console.table(results)
  console.log('Elapsed ms',elapsed)
  if(elapsed>=15000||results.some(r=>r.accepted!==10||r.rejected!==10))throw Error('Experiment inconclusive')
}
run().catch(e=>{console.error(e.shortMessage||e.message.split('\n')[0]);process.exitCode=1})
