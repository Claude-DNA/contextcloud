import { notFound } from 'next/navigation';
import Arc from '@/app/workspace/arc-cloud/page';
import Characters from '@/app/workspace/characters-cloud/page';
import Stage from '@/app/workspace/scenes-cloud/page';
import World from '@/app/workspace/world-cloud/page';
import Ideas from '@/app/workspace/ideas-cloud/page';
import References from '@/app/workspace/references-cloud/page';
import Flow from '@/app/workspace/traditional/page';
import Visual from '@/app/workspace/visual/page';
import Generator from '@/app/workspace/character-generator/page';
import Audition from '@/app/workspace/audition/page';
const screens:Record<string,React.ComponentType>={'traditional':Flow,'arc-cloud':Arc,'characters-cloud':Characters,'scenes-cloud':Stage,'world-cloud':World,'ideas-cloud':Ideas,'references-cloud':References,'visual':Visual,'character-generator':Generator,'audition':Audition,'illustrations':Arc,'visual-advanced':Visual};
export async function generateStaticParams(){return Object.keys(screens).map(screen=>({screen}))}
export default async function LearnScreen({params}:{params:Promise<{screen:string}>}){const Screen=screens[(await params).screen];if(!Screen)notFound();return <Screen/>}
