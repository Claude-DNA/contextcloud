import { NextRequest, NextResponse } from 'next/server';
import { SwarmError } from '@/lib/swarm';

export const privateHeaders = {'Cache-Control':'no-store, private','Pragma':'no-cache','X-Content-Type-Options':'nosniff'};
export function privateJson(value:unknown,status=200) {
  return NextResponse.json(value,{status,headers:privateHeaders});
}
export function errorResponse(error:unknown) {
  if(error instanceof SwarmError)return privateJson({error:error.message,...(error.details?{details:error.details}:{})},error.status);
  // Never log request bodies, credentials or raw SQL parameters.
  console.error('[swarm] unexpected error');return privateJson({error:'Swarm operation failed'},500);
}
export function validateOrigin(req:NextRequest) {
  const origin=req.headers.get('origin');
  if(origin) {
    const allowed=[req.nextUrl.origin];
    const host=req.headers.get('host');
    if(host)allowed.push(`https://${host}`,`http://${host}`);
    if(!allowed.includes(origin))throw new SwarmError(403,'Origin not permitted');
  }
}
export async function boundedJson(req:NextRequest):Promise<Record<string,unknown>>{
  if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw new SwarmError(415,'Use application/json');
  const limit=256*1024;
  if(Number(req.headers.get('content-length'))>limit)throw new SwarmError(413,'Request too large');
  const reader=req.body?.getReader(),parts:Uint8Array[]=[];
  if(!reader)throw new SwarmError(400,'Missing request body');
  let bytes=0;
  try{
    while(true){
      const {done,value}=await reader.read();if(done)break;
      bytes+=value.byteLength;if(bytes>limit){await reader.cancel();throw new SwarmError(413,'Request too large');}
      parts.push(value);
    }
    const parsed=JSON.parse(Buffer.concat(parts).toString('utf8'));
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('object expected');
    return parsed;
  }catch(e){if(e instanceof SwarmError)throw e;throw new SwarmError(400,'Invalid JSON object');}
  finally {reader.releaseLock();}
}
export function bearer(req:NextRequest):string|null {
  const h=req.headers.get('authorization');
  if(h===null)return null;
  if(!h.startsWith('Bearer '))throw new SwarmError(401,'Use a swarm bearer token');
  return h.slice(7).trim();
}
