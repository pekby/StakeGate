import { DatabaseSync } from 'node:sqlite'
import { randomBytes, createHash } from 'node:crypto'
const random = () => randomBytes(32).toString('hex')
const digest = token => createHash('sha256').update(token).digest('hex')
export function store(path) {
  const db = new DatabaseSync(path)
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS challenges(id TEXT PRIMARY KEY,w TEXT,msg TEXT,expiry INTEGER);
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,w TEXT,expiry INTEGER);
    CREATE TABLE IF NOT EXISTS usage(bond TEXT,cost INTEGER,expiry INTEGER);
    CREATE INDEX IF NOT EXISTS byBond ON usage(bond,expiry);`)
  const sql = s => db.prepare(s)
  return {
    close:()=>db.close(),
    challenge(w,domain,now) {
      const id=random(), expiresAt=now+120000
      const message=['StakeGate login only',domain,'Monad Testnet 10143',w,id,new Date(expiresAt).toISOString()].join('\n')
      sql('DELETE FROM challenges WHERE expiry<=?').run(now)
      sql('INSERT INTO challenges VALUES(?,?,?,?)').run(id,w,message,expiresAt)
      return {challengeId:id,message,expiresAt}
    },
    lookup:(id,now)=>sql('SELECT * FROM challenges WHERE id=? AND expiry>?').get(id,now),
    consume(id,now) {
      const row=sql('DELETE FROM challenges WHERE id=? AND expiry>? RETURNING w').get(id,now)
      if(!row) return null
      const token=random(), expiresAt=now+3600000
      sql('DELETE FROM sessions WHERE expiry<=?').run(now)
      sql('INSERT INTO sessions VALUES(?,?,?)').run(digest(token),row.w,expiresAt)
      return {token,expiresAt,address:row.w}
    },
    wallet:(token,now)=>sql('SELECT w FROM sessions WHERE id=? AND expiry>?').get(digest(token),now)?.w,
    reserve(key,capacity,cost,until,clock=Date.now) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const now=clock()
        sql('DELETE FROM usage WHERE expiry<=?').run(now)
        const recovery=sql('SELECT cost,expiry AS recoverAt FROM usage WHERE bond=? ORDER BY expiry').all(key)
        const total=now<until ? capacity : 0
        let available=Math.max(0,total-recovery.reduce((s,r)=>s+r.cost,0))
        const code=!cost ? 200 : !total ? 402 : available<cost ? 429 : 200
        if(cost && code===200) {
          sql('INSERT INTO usage VALUES(?,?,?)').run(key,cost,now+15000)
          available-=cost
          recovery.push({cost,recoverAt:now+15000})
        }
        db.exec('COMMIT')
        return {code,capacity:total,available,recovery}
      } catch(e) {db.exec('ROLLBACK');throw e}
    }
  }
}
