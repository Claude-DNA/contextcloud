import { NextRequest } from 'next/server';
import { auth } from '@/lib/auth-config';
import { ensureSchema } from '@/lib/migrations';
import { runSwarm } from '@/lib/swarm';
import { bearer,boundedJson,errorResponse,privateJson,validateOrigin } from '@/lib/swarm-http';

export const dynamic='force-dynamic';
export async function POST(req:NextRequest){
  try{
    validateOrigin(req);
    const body=await boundedJson(req),token=bearer(req);
    const user=token===null?(await auth())?.user?.id??null:null;
    if(token===null&&!user)return privateJson({error:"Sign in or supply a swarm token"},401);
    if(token!==null&&!/^cc_swarm_[0-9a-f]{64}$/.test(token))return privateJson({error:"Invalid swarm token"},401);
    await ensureSchema();
    return privateJson(await runSwarm(body.project_id,user,token,body));
  }catch(error){return errorResponse(error);}
}
