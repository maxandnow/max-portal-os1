import { applyD1Migrations, createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import type { D1Migration } from "@cloudflare/vitest-plugin";
import { expect, it, vi } from "vitest";
import worker from "../../apps/worker/src/index";
import sourceGateway from "../../apps/worker/src/research-source-gateway";
import { handleProjectICV } from "../../apps/worker/src/project-icv-gateway";
import type { Env } from "../../apps/worker/src/types";
import { instituteProjectPlan } from "../../icvs/institute-project-plan";

const plans = [
  { label: "existing project", plan: {name:"Synthetic research project",module:"max-sport",steps:[
    {key:"research",name:"Research New York sportsbook regulations",capability:"research",dependsOn:[]},
    {key:"analysis",name:"Analyze the research",capability:"analysis",dependsOn:["research"]},
    {key:"writing",name:"Write the report",capability:"writing",dependsOn:["analysis"]},
    {key:"review",name:"Review the report",capability:"review",dependsOn:["writing"]},
  ]} },
  { label: "Institute investigation", plan: instituteProjectPlan("Research New York sportsbook regulations") },
];

it.each(plans)("coordinates $label through private service contracts and reviews",async({plan})=>{
  const bindings=env as unknown as Env & {TEST_MIGRATIONS:D1Migration[]};
  await applyD1Migrations(bindings.DB,bindings.TEST_MIGRATIONS);
  const now=new Date().toISOString();
  for (const [id,role] of [["research-icv","research"],["analysis-icv","analysis"],["writer-icv","writing"],["review-icv","review"]]) {
    await bindings.DB.prepare("INSERT OR IGNORE INTO icv_registry(id,name,role,domain,status,supervisor,updated_by,created_at,updated_at) VALUES(?,?,?,'global','inactive','governor','governor',?,?)").bind(id,id,role,now,now).run();
    await bindings.DB.prepare("UPDATE icv_registry SET status='active' WHERE id=? AND status!='active'").bind(id).run();
  }
  const reader={idFromName:(host:string)=>host,get:()=>({fetch:async()=>Response.json({pageStatus:"read",pageText:"Synthetic agency excerpt",contentSha256:"a".repeat(64),fetchedAt:new Date().toISOString()})})} as unknown as DurableObjectNamespace;
  const sourceEnv={WEB_DOMAIN_READER:reader,WEB_ALLOWED_DOMAINS:"agency.gov",RESEARCH_SOURCE_CATALOG:JSON.stringify([{url:"https://agency.gov/rules",title:"Synthetic New York sportsbook rules",source:"Synthetic agency",publishedAt:now,keywords:["sportsbook","regulations"]}])};
  const source={fetch:(url:string,init:RequestInit)=>sourceGateway.fetch(new Request(url,init),sourceEnv)} as unknown as Fetcher;
  const model="@cf/meta/llama-3.1-8b-instruct-fp8-fast";
  const runtime={...bindings,ENV:"test",ENVIRONMENT:"test",RESEARCH_SOURCE:source,PROJECT_ICV_EXECUTOR_ENABLED:"true",CLOUDFLARE_ACCOUNT_ID:"a".repeat(32),CLOUDFLARE_API_TOKEN:"synthetic-only-token",BEEMAX_REASONING_MODEL:model,BEEMAX_DAILY_FREE_NEURON_LIMIT:"9000",BEEMAX_MAX_BILLED_USD:"0.00"};
  const projectExecutor={fetch:async(url:string,init:RequestInit)=>{const context=createExecutionContext();const response=await handleProjectICV(new Request(url,init),runtime,context);await waitOnExecutionContext(context);return response;}} as unknown as Fetcher;
  const configured={...runtime,PROJECT_ICV_EXECUTOR:projectExecutor};
  async function call(path:string,body?:unknown) {
    const context=createExecutionContext(),response=await worker.fetch(new Request(`https://portal.test${path}`,body===undefined ? {headers:{Authorization:"Bearer synthetic-test-token"}} : {method:"POST",headers:{Authorization:"Bearer synthetic-test-token","Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify(body)}),configured,context);
    await waitOnExecutionContext(context);return response;
  }
  const external=vi.fn(async()=>Response.json({model,choices:[{message:{content:"Synthetic model draft"}}],usage:{prompt_tokens:100,completion_tokens:20}}));
  vi.stubGlobal("fetch",external);
  try {
    const created=await call("/api/projects",plan);
    expect(created.status).toBe(201);const project=await created.json() as {id:string};
    expect((await call(`/api/projects/${project.id}/start`,{})).status).toBe(202);
    for (const [index, { key: name }] of plan.steps.entries()) {
      const current=await (await call(`/api/projects/${project.id}`)).json() as {steps:{id:string;stepKey:string;status:string;resultId:string|null}[]};
      const step=current.steps.find((item)=>item.stepKey===name)!;
      expect(step.status,name).toBe("review");expect(step.resultId).toBeTruthy();
      for (const later of plan.steps.slice(index + 1)) expect(current.steps.find((item)=>item.stepKey===later.key)?.status).toBe("pending");
      expect((await call(`/api/projects/${project.id}/steps/${step.id}/review`,{reason:`Reviewed synthetic ${name} output`})).status).toBe(200);
    }
    const completed=await call(`/api/projects/${project.id}/review`,{reason:"Reviewed synthetic project"});
    expect((await completed.json() as {status:string}).status).toBe("completed");
    expect(external).toHaveBeenCalledTimes(plan.steps.length - 1);
    expect(await bindings.DB.prepare("SELECT count(*) AS n FROM orchestration_results r JOIN orchestration_steps s ON s.id=r.step_id WHERE s.project_id=?").bind(project.id).first()).toEqual({n:plan.steps.length});
    expect(await bindings.DB.prepare("SELECT count(*) AS n FROM project_icv_operations WHERE project_id=? AND status='completed'").bind(project.id).first()).toEqual({n:plan.steps.length - 1});
  } finally {vi.unstubAllGlobals();}
},30000);
