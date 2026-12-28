import { NextResponse } from 'next/server';
import { swarmGuide } from '@/lib/swarm-guide';

export async function GET(){
  return NextResponse.json(swarmGuide,{headers:{'Cache-Control':'public, max-age=300'}});
}
