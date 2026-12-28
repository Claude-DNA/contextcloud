'use client';
import { practiceRequest, practiceText, practiceStoragePrefix } from './data';
/** A learning document is entered/exited by a full navigation. This captured boundary means
 * delayed callbacks cannot fall through into production even after a route transition. */
let practiceDocument = typeof window !== 'undefined' && /^\/learn(?:\/|$)/.test(window.location.pathname);
export function inPractice(){
 if(typeof window!=='undefined'&&/^\/learn(?:\/|$)/.test(window.location.pathname))practiceDocument=true;
 return practiceDocument;
}
// Safety net for any existing or future component that uses window.fetch directly.
// Do not intercept Next.js document/asset requests. Never write to a production API.
if(typeof window!=='undefined'&&practiceDocument){
 const original=window.fetch.bind(window);
 window.fetch=(input,init)=>{
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,window.location.href);
  if(url.pathname.startsWith('/api/v1/'))return practiceRequest(input,init);
  if(url.origin===window.location.origin&&url.pathname.startsWith('/api/')){
   if(url.pathname==='/api/auth/session'&&(init?.method??'GET')==='GET')return Promise.resolve(new Response('null',{headers:{'content-type':'application/json'}}));
   return Promise.resolve(new Response(JSON.stringify({error:practiceText('Practice mode is isolated from account APIs.')}),{status:403,headers:{'content-type':'application/json'}}));
  }
  return original(input,init);
 };
}
export function studioFetch(input:RequestInfo|URL,init?:RequestInit):Promise<Response>{
 if(inPractice())return practiceRequest(input,init);
 return fetch(input,init);
}
export function practiceKey(key:string){return inPractice()?practiceStoragePrefix()+key:key}
export function practiceHref(href:string){
 if(!inPractice())return href;
 if(href.startsWith('/workspace/'))return href.replace('/workspace/','/learn/');
 return href;
}
