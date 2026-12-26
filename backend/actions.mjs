import {dateKey,shift} from "../shared/model.ts";
import {makePlan} from "./coach.mjs";
import {randomUUID} from "node:crypto";
export class ActionError extends Error{constructor(message,status=400){super(message);this.status=status}}
const str=(v,max)=>typeof v==="string"?v.trim().slice(0,max):"";
const categories=["Learning","Wellbeing","Reading","Career","Creativity","Personal","Other"];
const timezones=["Asia/Kolkata","UTC","Asia/Dubai","Asia/Singapore","Europe/London","America/New_York","America/Los_Angeles","Australia/Sydney"];
export function safeProfile(state,now=new Date()){const today=dateKey(state.settings.timezone,now);return {...state,letters:state.letters.map(l=>today>=l.unlock?{...l}:{id:l.id,created:l.created,unlock:l.unlock}),today}}
export async function mutate(state,a,now=new Date()){
  if(!a||typeof a!=="object"||Array.isArray(a))throw new ActionError("Invalid action");
  const today=dateKey(state.settings.timezone,now),p=state.promises.find(x=>x.id===a.id);
  let warning;
  switch(a.type){
    case "create":{
      const title=str(a.title,120),reason=str(a.reason,1000),category=str(a.category,30),minutes=Number(a.minutes);
      if(!title||!reason||state.promises.length>=100)throw new ActionError("Title and reason are required; maximum 100 promises.");
      if(!categories.includes(category)||!Number.isInteger(minutes)||minutes<5||minutes>180)throw new ActionError("Invalid category or daily minutes.");
      const result=await makePlan({title,category,minutes,useAI:a.useAI===true});warning=result.warning;
      state.promises.push({id:randomUUID(),title,reason,category,minutes,start:today,checks:[],tasks:result.tasks,planSource:result.planSource});break
    }
    case "check":{
      if(!p||p.archived)throw new ActionError("Promise not found",404);
      if(p.checks.includes(today))p.checks=p.checks.filter(d=>d!==today);else p.checks.push(today);
      if(p.comebackStart&&today>=p.comebackStart&&today<=shift(p.comebackStart,2)){p.comebackDone=(p.comebackDone??[]).filter(d=>d!==today);if(p.checks.includes(today))p.comebackDone.push(today)}
      break
    }
    case "archive":{
      if(!p)throw new ActionError("Promise not found",404);p.archived=!p.archived;p.pausePeriods??=[];if(p.archived)p.pausePeriods.push({start:today});else if(p.pausePeriods.length)p.pausePeriods[p.pausePeriods.length-1].end=today;break
    }
    case "edit":{
      if(!p||!str(a.reason,1000))throw new ActionError("Reason required");p.reason=str(a.reason,1000);break
    }
    case "comeback":{
      if(!p||p.archived||p.start>=today||p.checks.includes(shift(today,-1)))throw new ActionError("Comeback becomes available after a missed day.");
      if(p.comebackStart&&today<=shift(p.comebackStart,2))throw new ActionError("Challenge already active");
      if(p.comebackDone?.length===3)p.comebackWins=(p.comebackWins??0)+1;
      p.comebackStart=today;p.comebackDone=p.checks.includes(today)?[today]:[];break
    }
    case "letter":{
      const body=str(a.body,8000);if(!body||state.letters.length>=20)throw new ActionError("Letter required; maximum 20 letters.");
      state.letters.push({id:randomUUID(),body,created:today,unlock:today.slice(5)==="12-31"?String(+today.slice(0,4)+1)+"-12-31":today.slice(0,4)+"-12-31"});break
    }
    case "settings":{
      const tz=str(a.timezone,80);if(!timezones.includes(tz))throw new ActionError("Unsupported timezone.");
      if(typeof a.reminder!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(a.reminder))throw new ActionError("Invalid reminder time.");
      state.settings={name:str(a.name,60),timezone:tz,reminder:a.reminder,enabled:a.enabled===true};break
    }
    default:throw new ActionError("Unknown action");
  }
  return {state,warning};
}
