import {createPublicClient,http,getAddress,verifyMessage,formatEther} from 'viem'
import {monadTestnet} from 'viem/chains'
import abi from '../contracts/StakeGate.abi.json' with {type:'json'}
import {store} from './store.js'
import {api} from './api.js'
const address=getAddress(process.env.CONTRACT_ADDRESS)
const c=createPublicClient({chain:monadTestnet,transport:http(process.env.RPC_URL,{timeout:5000,retryCount:1})})
if(await c.getChainId()!==10143 || !await c.getCode({address}))throw Error('Check Monad Testnet and deployment')
const chain={
  address,
  async verify({w,msg},signature){
    try{return await verifyMessage({address:w,message:msg,signature})}catch{return false}
  },
  async bond(user){
    const block=await c.getBlock({blockTag:'latest'})
    if(block.number==null || Math.abs(Date.now()/1000-Number(block.timestamp))>15)throw Error('stale RPC')
    const [amount,start,end,unlock]=await c.readContract({address,abi,functionName:'getBond',args:[user],blockNumber:block.number})
    const units=Number(amount/10000000000000000n)
    if(!Number.isSafeInteger(units)|| (amount && (end!==start+45n||unlock!==start+60n)))throw Error('invalid bond')
    return {amountWei:String(amount),units:block.timestamp<end?units:0,depositedAt:Number(start),accessUntil:Number(end),unlockAt:Number(unlock),blockNumber:String(block.number)}
  },
  async read(address,route,height){
    const params={address,blockNumber:BigInt(height)}
    const [balance,transactionCount,code]=await Promise.all([
      c.getBalance(params),route==='balance'?undefined:c.getTransactionCount(params),
      route==='report'?c.getCode(params):undefined
    ])
    if(typeof balance!=='bigint'||balance<0n||(route!=='balance'&&!Number.isSafeInteger(transactionCount)))throw Error('invalid RPC')
    return {balanceWei:String(balance),balanceMON:formatEther(balance),transactionCount,isContract:route==='report'?Boolean(code && code!=='0x'):undefined}
  }
}
api(store(process.env.DB_PATH||'stakegate.sqlite'),chain).listen(8787,'127.0.0.1',()=>console.log('StakeGate http://127.0.0.1:8787'))
