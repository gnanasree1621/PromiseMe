import test from "node:test";
import assert from "node:assert/strict";
import {initial,streak,shift,dateKey,report,plan} from "../shared/model.ts";
import {mutate,safeProfile} from "../backend/actions.mjs";
import {hashPassword,verifyPassword,newToken,tokenHash,parseSession,validPassword} from "../backend/security.mjs";
import {makePlan,clearModelCache,verifyGeminiModel,getGeminiConfig} from "../backend/coach.mjs";
const at=d=>new Date(d+"T12:00:00Z");
const withEnv=async(vars,fn)=>{const saved={};for(const k of Object.keys(vars)){saved[k]=process.env[k];if(vars[k]===undefined)delete process.env[k];else process.env[k]=vars[k]}const oldFetch=globalThis.fetch;clearModelCache();try{await fn()}finally{globalThis.fetch=oldFetch;clearModelCache();for(const k of Object.keys(vars)){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k]}}};
const mockGemini=({model="gemini-test-flash",methods=["generateContent"],onGenerate})=>async(url,options)=>{
  const u=String(url);
  if((!options?.method||options.method==="GET")&&u.endsWith(`/models/${model}`)){
    return new Response(JSON.stringify({name:`models/${model}`,supportedGenerationMethods:methods}),{status:200});
  }
  if(options?.method==="POST"&&u.includes(`/models/${model}:generateContent`)){
    return onGenerate(u,options,JSON.parse(options.body));
  }
  return new Response(JSON.stringify({error:{message:"Not found"}}),{status:404});
};
const make=async()=>{const state=initial();await mutate(state,{type:"create",title:"Become a software developer",reason:"Build a future I am proud of",category:"Learning",minutes:30},at("2027-01-01"));return state};
test("timezone and year transition",()=>{assert.equal(dateKey("Asia/Kolkata",new Date("2027-01-01T22:00:00Z")),"2027-01-02");assert.equal(shift("2027-01-01",-1),"2026-12-31")});
test("creates 7 real daily tasks, checks and unchecks same day",async()=>{const s=await make(),p=s.promises[0];assert.equal(p.tasks.length,7);assert.equal(p.planSource,"template");assert.ok(p.tasks.every(t=>t.includes("30 min")));await mutate(s,{type:"check",id:p.id},at("2027-01-01"));assert.deepEqual(p.checks,["2027-01-01"]);await mutate(s,{type:"check",id:p.id},at("2027-01-01"));assert.equal(p.checks.length,0)});
test("streak preserves historical longest",()=>{assert.deepEqual(streak(["2027-01-01","2027-01-02","2027-01-04"],"2027-01-04"),{cur:1,best:2});assert.equal(streak(["2027-01-01","2027-01-02"],"2027-01-03").cur,2)});
test("comeback challenge adds three check-ins and keeps old history",async()=>{const s=await make(),p=s.promises[0];for(const d of ["2027-01-01","2027-01-02"])await mutate(s,{type:"check",id:p.id},at(d));await mutate(s,{type:"comeback",id:p.id},at("2027-01-04"));for(const d of ["2027-01-04","2027-01-05","2027-01-06"])await mutate(s,{type:"check",id:p.id},at(d));assert.equal(p.comebackDone.length,3);assert.equal(p.checks.length,5);assert.equal(streak(p.checks,"2027-01-06").best,3);await mutate(s,{type:"comeback",id:p.id},at("2027-01-08"));assert.equal(p.comebackWins,1)});
test("letter body stripped before unlock, returned after unlock",async()=>{const s=initial();await mutate(s,{type:"letter",body:"Private message"},at("2027-01-01"));assert.equal(safeProfile(s,at("2027-12-30")).letters[0].body,undefined);assert.equal(safeProfile(s,at("2027-12-31")).letters[0].body,"Private message");await mutate(s,{type:"letter",body:"Next year"},at("2027-12-31"));assert.equal(s.letters[1].unlock,"2028-12-31")});
test("annual report computed from actual data",async()=>{const s=await make(),p=s.promises[0];for(const d of ["2027-01-01","2027-01-02"])await mutate(s,{type:"check",id:p.id},at(d));const r=report(s.promises,2027,"2027-01-04");assert.equal(r.active,2);assert.equal(r.completed,2);assert.equal(r.possible,4);assert.equal(r.rate,50);assert.equal(r.longest,2)});
test("archive excludes paused dates and retains history",async()=>{const s=await make(),p=s.promises[0];await mutate(s,{type:"check",id:p.id},at("2027-01-01"));await mutate(s,{type:"archive",id:p.id},at("2027-01-02"));await assert.rejects(mutate(s,{type:"check",id:p.id},at("2027-01-03")),/not found/);await mutate(s,{type:"archive",id:p.id},at("2027-01-05"));assert.equal(report(s.promises,2027,"2027-01-05").possible,3);assert.equal(p.checks.length,1)});
test("rejects invalid request and settings",async()=>{const s=initial();await assert.rejects(mutate(s,null),/Invalid action/);await assert.rejects(mutate(s,{type:"create",title:"x",reason:"y",category:"Other",minutes:500}),/Invalid category/);await assert.rejects(mutate(s,{type:"settings",timezone:"fake",reminder:"12:00"}),/Unsupported timezone/)});
test("password hashing and token handling",async()=>{const pw="example-long-test-password",hash=await hashPassword(pw);assert.notEqual(hash,pw);assert.equal(await verifyPassword(pw,hash),true);assert.equal(await verifyPassword("wrong",hash),false);assert.equal(validPassword("short"),false);const token=newToken();assert.equal(parseSession("pm_session="+token+"; other=1"),token);assert.notEqual(tokenHash(token),token);assert.equal(parseSession("pm_session=bad"),null)});
test("Gemini config normalizes models/ prefix and rejects unsupported model",async()=>{
  await withEnv({GEMINI_API_KEY:"mock-key",GEMINI_MODEL:"models/gemini-test-flash"},async()=>{
    assert.equal(getGeminiConfig().model,"gemini-test-flash");
    globalThis.fetch=mockGemini({methods:["embedContent"]});
    const status=await verifyGeminiModel();
    assert.equal(status.available,false);
    assert.equal(status.status,"unsupported_model");
  });
});
test("Gemini fallback and mocked successful response with thought filtering",async()=>{
  await withEnv({GEMINI_API_KEY:undefined,GEMINI_MODEL:undefined},async()=>{
    const fallback=await makePlan({title:"Read",category:"Reading",minutes:10,useAI:true});
    assert.equal(fallback.planSource,"template");
    assert.equal(fallback.aiSucceeded,false);
    assert.ok(fallback.warning);
  });
  await withEnv({GEMINI_API_KEY:"mock-test-key",GEMINI_MODEL:"gemini-test-flash"},async()=>{
    globalThis.fetch=mockGemini({onGenerate:(_url,options)=>{
      assert.equal(options.headers["x-goog-api-key"],"mock-test-key");
      const tasks=Array.from({length:7},(_,i)=>`Day ${i+1}: Read focused chapter ${i+1} and write one takeaway (10 min)`);
      return new Response(JSON.stringify({candidates:[{content:{parts:[{thought:true,text:"internal reasoning"},{text:JSON.stringify(tasks)}]}}]}),{status:200});
    }});
    const ai=await makePlan({title:"Read",reason:"Grow knowledge",category:"Reading",minutes:10,experienceLevel:"beginner",useAI:true});
    assert.equal(ai.planSource,"gemini");
    assert.equal(ai.aiSucceeded,true);
    assert.equal(ai.tasks.length,7);
    assert.ok(ai.tasks.every(t=>t.endsWith("· 10 min")));
    assert.ok(ai.tasks.every(t=>!/^Day \d+:/.test(t)));
    assert.ok(ai.tasks.every(t=>!t.includes("(10 min)")));
  });
});
test("domain templates cover AI Engineer, Emotional Strength, Daily Coding, Learning Skills, Fitness",()=>{
  const cases=[
    {title:"AI Engineer",category:"Career",minutes:45,match:/ai|machine learning|dataset/i},
    {title:"Emotional Strength",category:"Wellbeing",minutes:15,match:/emotion|breathing|boundary/i},
    {title:"Daily Coding",category:"Learning",minutes:30,match:/coding|programming|refactor/i},
    {title:"Learning Skills",category:"Learning",minutes:20,match:/foundational|recall|skill/i},
    {title:"Fitness",category:"Wellbeing",minutes:40,match:/warm-up|cardio|strength/i}
  ];
  for(const c of cases){
    const tasks=plan(c.title,c.category,c.minutes);
    assert.equal(tasks.length,7,`${c.title} should have 7 tasks`);
    assert.equal(new Set(tasks).size,7,`${c.title} tasks should be unique`);
    assert.ok(tasks.every(t=>t.endsWith(`· ${c.minutes} min`)),`${c.title} should enforce time limit`);
    assert.ok(tasks.some(t=>c.match.test(t)),`${c.title} tasks should be domain specific`);
  }
});
test("existing template resolutions upgrade to AI plan without losing progress across all 5 goals",async()=>{
  const scenarios=[
    {title:"AI Engineer",reason:"Switch into applied ML work",category:"Career",minutes:45,experienceLevel:"intermediate",steps:[
      "Map transformer attention inputs and outputs on paper",
      "Implement cosine similarity retrieval in Python",
      "Inspect 20 real evaluation prompts for failure modes",
      "Build a minimal RAG prototype script locally",
      "Add latency and answer-faithfulness checks to your script",
      "Refactor prompt templates and document trade-offs",
      "Write a concise case study summarizing your prototype"
    ]},
    {title:"Emotional Strength",reason:"Stay calm under pressure",category:"Wellbeing",minutes:15,experienceLevel:"beginner",steps:[
      "Track one emotional trigger and body sensation today",
      "Practice box breathing for four slow rounds",
      "Write one self-compassionate reframe after a tough moment",
      "Pause ten seconds before responding in a tense chat",
      "Draft one clear boundary phrase you want to practice",
      "Take a quiet screen-free check-in walk outdoors",
      "Review one stressful moment you handled with composure"
    ]},
    {title:"Daily Coding",reason:"Build software fluency",category:"Learning",minutes:30,experienceLevel:"intermediate",steps:[
      "Solve one array two-pointer problem from scratch",
      "Refactor a messy helper function into clean modules",
      "Write three unit tests covering edge-case inputs",
      "Build a small CLI timer utility in JavaScript",
      "Debug an async race scenario using trace logs",
      "Read one open-source pull request and note patterns",
      "Review the week's commits and plan next week's kata"
    ]},
    {title:"Learning Skills",reason:"Learn faster and retain more",category:"Learning",minutes:20,experienceLevel:"beginner",steps:[
      "Outline one topic using three simple focus questions",
      "Study a short source and close it to recall key points",
      "Create five active-recall flashcards for tricky concepts",
      "Apply the new skill in a tiny real-world exercise",
      "Explain the idea out loud as if teaching a friend",
      "Review missed flashcards and rewrite weaker explanations",
      "Pick next week's learning target and schedule slots"
    ]},
    {title:"Fitness",reason:"Feel energized and strong",category:"Wellbeing",minutes:40,experienceLevel:"advanced",steps:[
      "Complete dynamic mobility warmup and tempo squat circuit",
      "Run interval sprints with measured recovery walks",
      "Execute upper-body push-pull supersets with strict form",
      "Perform hip mobility drills and zone-2 brisk recovery",
      "Complete unilateral leg stability and core endurance sets",
      "Hit a progressive conditioning circuit tracked by rounds",
      "Log weekly volume, recovery notes and next block targets"
    ]}
  ];
  await withEnv({GEMINI_API_KEY:"mock-test-key",GEMINI_MODEL:"gemini-test-flash"},async()=>{
    const state=initial();
    for(const sc of scenarios){
      await mutate(state,{type:"create",title:sc.title,reason:sc.reason,category:sc.category,minutes:sc.minutes,experienceLevel:"beginner",useAI:false},at("2027-01-01"));
    }
    for(const p of state.promises){
      await mutate(state,{type:"check",id:p.id},at("2027-01-01"));
      await mutate(state,{type:"check",id:p.id},at("2027-01-02"));
      assert.equal(p.planSource,"template");
    }
    let capturedPrompts=[];
    globalThis.fetch=mockGemini({onGenerate:(_url,_opts,body)=>{
      const prompt=body.contents[0].parts[0].text;
      capturedPrompts.push(prompt);
      const match=scenarios.find(s=>prompt.includes(`"goal":"${s.title}"`));
      assert.ok(match,"Prompt should contain goal JSON");
      return new Response(JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify(match.steps)}]}}]}),{status:200});
    }});
    for(let i=0;i<scenarios.length;i++){
      const sc=scenarios[i],p=state.promises[i];
      await mutate(state,{type:"generate_plan",id:p.id,experienceLevel:sc.experienceLevel,minutes:sc.minutes},at("2027-01-03"));
      assert.equal(p.planSource,"gemini");
      assert.equal(p.experienceLevel,sc.experienceLevel);
      assert.ok(p.planGeneratedAt);
      assert.deepEqual(p.checks,["2027-01-01","2027-01-02"]);
      assert.equal(p.tasks.length,7);
      assert.ok(p.tasks.every(t=>t.endsWith(`· ${sc.minutes} min`)));
    }
    assert.ok(capturedPrompts.every(pr=>pr.includes('"totalCheckIns":2')));
    assert.ok(capturedPrompts.every(pr=>pr.includes('"motivation":')));

    // Verify regeneration avoids repeating previous tasks and preserves progress
    let regenPrompt="";
    globalThis.fetch=mockGemini({onGenerate:(_url,_opts,body)=>{
      regenPrompt=body.contents[0].parts[0].text;
      const fresh=Array.from({length:7},(_,k)=>`Fresh advanced AI engineering lab step ${k+1} focused on evals`);
      return new Response(JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify(fresh)}]}}]}),{status:200});
    }});
    await mutate(state,{type:"generate_plan",id:state.promises[0].id,experienceLevel:"advanced",minutes:60},at("2027-01-04"));
    assert.ok(regenPrompt.includes("previousTasksToAvoidRepeating"));
    assert.equal(state.promises[0].minutes,60);
    assert.equal(state.promises[0].experienceLevel,"advanced");
    assert.deepEqual(state.promises[0].checks,["2027-01-01","2027-01-02"]);
    assert.ok(state.promises[0].tasks.every(t=>t.endsWith("· 60 min")));

    // Simulated MongoDB round-trip / refresh preserves saved AI plan with zero fetch calls
    const persisted=JSON.parse(JSON.stringify(state));
    globalThis.fetch=async()=>{throw Error("Refresh must not call Gemini")};
    const loaded=safeProfile(persisted,at("2027-01-04"));
    assert.equal(loaded.promises[0].planSource,"gemini");
    assert.equal(loaded.promises[0].tasks.length,7);
  });
});
test("rate limit and invalid AI output preserve existing plan and progress",async()=>{
  await withEnv({GEMINI_API_KEY:"mock-test-key",GEMINI_MODEL:"gemini-test-flash"},async()=>{
    const state=initial();
    await mutate(state,{type:"create",title:"Fitness",reason:"Energy",category:"Wellbeing",minutes:25,useAI:false},at("2027-01-01"));
    const p=state.promises[0];
    await mutate(state,{type:"check",id:p.id},at("2027-01-01"));
    const originalTasks=[...p.tasks];

    globalThis.fetch=mockGemini({onGenerate:()=>new Response("Too many requests",{status:429,headers:{"retry-after":"42"}})});
    await assert.rejects(
      mutate(state,{type:"generate_plan",id:p.id},at("2027-01-02")),
      err=>err.status===429&&err.code==="RATE_LIMITED"&&err.retryAfterSeconds===42
    );
    assert.equal(p.planSource,"template");
    assert.deepEqual(p.tasks,originalTasks);
    assert.deepEqual(p.checks,["2027-01-01"]);

    globalThis.fetch=mockGemini({onGenerate:()=>new Response(JSON.stringify({candidates:[{content:{parts:[{text:"not valid json"}]}}]}),{status:200})});
    await assert.rejects(
      mutate(state,{type:"generate_plan",id:p.id},at("2027-01-02")),
      err=>err.status===502&&err.code==="BAD_RESPONSE"
    );
    assert.equal(p.planSource,"template");
    assert.deepEqual(p.tasks,originalTasks);
  });
});
