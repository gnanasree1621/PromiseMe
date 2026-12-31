import {dateKey,shift,daysBetween,streak} from "../shared/model.ts";
import {makePlan} from "./coach.mjs";
import {randomUUID} from "node:crypto";
export class ActionError extends Error{constructor(message,status=400,meta={}){super(message);this.status=status;if(meta.code)this.code=meta.code;if(typeof meta.retryable==="boolean")this.retryable=meta.retryable;if(typeof meta.retryAfterSeconds==="number")this.retryAfterSeconds=meta.retryAfterSeconds}}
const str=(v,max)=>typeof v==="string"?v.trim().slice(0,max):"";
const categories=["Learning","Wellbeing","Reading","Career","Creativity","Personal","Other"];
const levels=["beginner","intermediate","advanced"];
const timezones=["Asia/Kolkata","UTC","Asia/Dubai","Asia/Singapore","Europe/London","America/New_York","America/Los_Angeles","Australia/Sydney"];
function computeProgress(p,today){
  const checks=Array.isArray(p.checks)?p.checks:[];
  const st=streak(checks,today);
  const daysSinceStart=daysBetween(p.start,today);
  const windowStart=shift(today,-13)>p.start?shift(today,-13):p.start;
  let possible=0,done=0;
  for(let d=windowStart;d<=today;d=shift(d,1)){
    if(p.pausePeriods?.some(g=>d>g.start&&(!g.end||d<g.end)))continue;
    possible++;
    if(checks.includes(d))done++;
  }
  return {
    totalCheckIns:checks.length,
    currentStreak:st.cur,
    bestStreak:st.best,
    daysSinceStart,
    recentCompletionRate:possible?Math.round(done/possible*100):0
  };
}
export function safeProfile(state,now=new Date()){const today=dateKey(state.settings.timezone,now);return {...state,letters:state.letters.map(l=>today>=l.unlock?{...l}:{id:l.id,created:l.created,unlock:l.unlock}),today}}
export async function mutate(state,a,now=new Date()){
  if(!a||typeof a!=="object"||Array.isArray(a))throw new ActionError("Invalid action");
  const today=dateKey(state.settings.timezone,now),p=state.promises.find(x=>x.id===a.id);
  let warning;
  switch(a.type){
    case "create":{
      const title=str(a.title,120),reason=str(a.reason,1000),category=str(a.category,30),minutes=Number(a.minutes);
      const experienceLevel=a.experienceLevel===undefined?"beginner":str(a.experienceLevel,20).toLowerCase();
      if(!title||!reason||state.promises.length>=100)throw new ActionError("Title and reason are required; maximum 100 promises.");
      if(!categories.includes(category)||!Number.isInteger(minutes)||minutes<5||minutes>180)throw new ActionError("Invalid category or daily minutes.");
      if(!levels.includes(experienceLevel))throw new ActionError("Invalid experience level.");
      const result=await makePlan({
        title,reason,category,minutes,experienceLevel,
        progress:{totalCheckIns:0,currentStreak:0,bestStreak:0,daysSinceStart:0,recentCompletionRate:0},
        useAI:a.useAI===true
      });
      warning=result.warning;
      const promise={
        id:randomUUID(),title,reason,category,minutes,experienceLevel,
        start:today,checks:[],tasks:result.tasks,planSource:result.planSource,
        ...(result.planSource==="gemini"?{planGeneratedAt:now.toISOString()}:{})
      };
      state.promises.push(promise);break
    }
    case "generate_plan":{
      if(!p||p.archived)throw new ActionError("Promise not found",404);
      const targetMinutes=a.minutes===undefined?p.minutes:Number(a.minutes);
      const targetLevel=a.experienceLevel===undefined?(levels.includes(p.experienceLevel)?p.experienceLevel:"beginner"):str(a.experienceLevel,20).toLowerCase();
      if(!Number.isInteger(targetMinutes)||targetMinutes<5||targetMinutes>180)throw new ActionError("Daily minutes must be between 5 and 180.");
      if(!levels.includes(targetLevel))throw new ActionError("Invalid experience level.");
      const progress=computeProgress(p,today);
      const result=await makePlan({
        title:p.title,reason:p.reason,category:p.category,
        minutes:targetMinutes,experienceLevel:targetLevel,
        progress,previousTasks:p.tasks,
        regenerate:p.planSource==="gemini",useAI:true
      });
      if(!result.aiSucceeded){
        const err=result.error||{};
        throw new ActionError(
          err.message||"Could not generate an AI plan right now. Your existing plan and progress are unchanged.",
          err.status||503,
          {code:err.code||"UNAVAILABLE",retryable:err.retryable!==false,retryAfterSeconds:err.retryAfterSeconds}
        );
      }
      p.tasks=result.tasks;
      p.planSource="gemini";
      p.experienceLevel=targetLevel;
      p.minutes=targetMinutes;
      p.planGeneratedAt=now.toISOString();
      break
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
