let keyPromise: Promise<CryptoKeyPair> | undefined
const encode = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,'0')).join('')
async function deviceKey(): Promise<CryptoKeyPair> {
 if (!keyPromise) keyPromise = (async () => {
  const db = await new Promise<IDBDatabase>((resolve,reject)=>{
   const request=indexedDB.open('tayco-connect-device-v1',1)
   request.onupgradeneeded=()=>request.result.createObjectStore('keys')
   request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)
  })
  try {
   const candidate=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
   return await new Promise<CryptoKeyPair>((resolve,reject)=>{
    const tx=db.transaction('keys','readwrite'),store=tx.objectStore('keys'),request=store.get('session-signing')
    let result: CryptoKeyPair
    request.onsuccess=()=>{result=request.result??candidate;if(!request.result)store.put(candidate,'session-signing')}
    tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)
   })
  } finally {db.close()}
 })().catch(error=>{keyPromise=undefined;throw error})
 return keyPromise
}
export async function signDeviceRequest(request: Request, challengeTransport: (body: {publicKey:string;method:string;target:string;bodyHash:string}) => Promise<Response>): Promise<Headers | Response> {
 const url=new URL(request.url)
 const pair=await deviceKey()
 const body=await request.clone().arrayBuffer()
 const digest=async (bytes: BufferSource)=>crypto.subtle.digest('SHA-256',bytes)
 const bodyHash=hex(await digest(new TextEncoder().encode(JSON.stringify([hex(await digest(body)),request.headers.get('content-type')??'',request.headers.get('idempotency-key')??'',request.headers.get('x-mutation-id')??'']))))
 const publicKey=encode(await crypto.subtle.exportKey('raw',pair.publicKey))
 const response=await challengeTransport({publicKey,method:request.method,target:url.pathname+url.search,bodyHash})
 if(!response.ok)return response
 const c=await response.json()
 if(!/^[A-Za-z0-9_-]{43}$/.test(c.challenge) || !/^[A-Za-z0-9_-]{43}$/.test(c.binding) || !Number.isSafeInteger(c.issuedAt) || !Number.isSafeInteger(c.expiresAt))throw new Error('Invalid device challenge')
 const wire=JSON.stringify(['tayco-connect-proof-v1',url.origin,request.method,url.pathname+url.search,bodyHash,c.binding,c.challenge,c.issuedAt,c.expiresAt])
 const signature=encode(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,new TextEncoder().encode(wire)))
 const headers=new Headers(request.headers);headers.set('X-Connect-Challenge',c.challenge);headers.set('X-Connect-Proof',signature)
 return headers
}
