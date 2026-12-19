import {createServer} from 'node:http'
const origins=['http://localhost:3000','http://127.0.0.1:3000']
const costs=new Map([['status',0],['balance',1],['profile',2],['report',5]])
export function api(db,chain,clock=Date.now) {
  return createServer(async(req,res)=>{
    const send=(code,data)=>{res.writeHead(code);res.end(JSON.stringify(data))}
    res.setHeader('Content-Type','application/json')
    res.setHeader('Cache-Control','no-store')
    const origin=req.headers.origin
    if(origin && !origins.includes(origin)) return send(403,{error:'origin'})
    if(origin) res.setHeader('Access-Control-Allow-Origin',origin)
    res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type')
    res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS')
    if(req.method==='OPTIONS') return send(204,null)
    try {
      const path=req.url.split('?')[0]
      if(req.method==='POST' && ['/api/auth/challenge','/api/auth/verify'].includes(path)) {
        let raw=''
        for await(const chunk of req){raw+=chunk;if(raw.length>4096)return send(413,{error:'size'})}
        let input
        try {input=JSON.parse(raw)} catch {return send(400,{error:'json'})}
        const {address,challengeId,signature}=input??{}
        if(path.endsWith('challenge')){
          if(typeof address!=='string'||!/^0x[0-9a-f]{40}$/i.test(address))return send(400,{error:'address'})
          return send(200,db.challenge(address.toLowerCase(),chain.address,clock()))
        }
        const row=typeof challengeId==='string' && db.lookup(challengeId,clock())
        if(row && typeof signature==='string' && await chain.verify(row,signature)){
          const session=db.consume(challengeId,clock())
          if(session) return send(200,session)
        }
        return send(401,{error:'Invalid or expired challenge'})
      }
      const route=path.slice(5), cost=costs.get(route)
      if(req.method!=='GET'||!path.startsWith('/api/')||cost===undefined)return send(404,{error:'route'})
      const token=/^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization)?.[1]
      const address=token && db.wallet(token,clock())
      if(!address)return send(401,{error:'Authentication required'})
      const bond=await chain.bond(address)
      const key=[chain.address,address,bond.depositedAt].join(':')
      const {code,...quota}=db.reserve(key,bond.units,cost,bond.accessUntil*1000,clock)
      const info={address,contract:chain.address,...bond,...quota,cost}
      if(code!==200)return send(code,{...info,error:code===402?'No active collateral':'Insufficient capacity'})
      const data=cost ? await chain.read(address,route,bond.blockNumber) : {}
      return send(200,{...info,...data})
    } catch {return send(503,{error:'Chain or storage unavailable'})}
  })
}
