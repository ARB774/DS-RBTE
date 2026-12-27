"use client";
import { useActionState,useState,useEffect,useRef } from "react";
import { createSituationAction } from "@/app/actions/situations";
export function CreationForm({children}:{children:React.ReactNode}) {
 const [profile,setProfile]=useState('DILEMMA');
 const personal=profile==='DILEMMA';
 const hidesSensitivity=personal||profile==='IMMUNITY';
 const root=useRef<HTMLFormElement>(null);
 useEffect(()=>{
  const details=root.current?.querySelector<HTMLDetailsElement>('.creation-extra');
  if(details)details.open=!personal&&profile!=='IMMUNITY';
  root.current?.querySelectorAll<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>('.creation-extra input,.creation-extra textarea,.creation-extra select').forEach(control=>{control.disabled=profile==='IMMUNITY';});
  root.current?.querySelectorAll<HTMLSelectElement>('.sensitivity-field select').forEach(control=>{control.disabled=hidesSensitivity;});
 },[hidesSensitivity,personal,profile]);
 const [state,action,pending]=useActionState(async (_previous: {error:string},form:FormData)=>{
  const result=await createSituationAction(form);
  return {error:result?.error ?? "Не удалось создать ситуацию"};
 },{error:""});
 return <form ref={root} data-profile={profile} onChange={e=>{const el=e.target;if(el instanceof HTMLSelectElement&&el.name==='profile')setProfile(el.value);}} action={action} className="card p-6 space-y-5"><style>{`[data-profile] .personal-create-next,[data-profile] .immunity-create-next,[data-profile] .other-create-next{display:none}[data-profile="DILEMMA"] .personal-create-next,[data-profile="IMMUNITY"] .immunity-create-next,[data-profile="CONFLICT"] .other-create-next,[data-profile="LT_CLOUD"] .other-create-next{display:inline}[data-profile="IMMUNITY"] .creation-extra,[data-profile="DILEMMA"] .sensitivity-field,[data-profile="IMMUNITY"] .sensitivity-field{display:none}`}</style><fieldset disabled={pending} className="space-y-5">{children}</fieldset><p role="alert">{state.error}</p></form>;
}
