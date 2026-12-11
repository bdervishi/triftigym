import { describe, expect, it, vi } from "vitest";
import { partnerOnboardingSchema } from "@/lib/schemas/partner-onboarding";
const auth=vi.hoisted(()=>({user:null as {id:string}|null,rpc:vi.fn()}));
vi.mock("@/lib/supabase/server",()=>({createServerSupabaseClient:async()=>({auth:{getUser:async()=>({data:{user:auth.user}})},rpc:auth.rpc})}));
import { POST } from "@/app/api/partners/onboarding/route";
const data={gymName:"Test Gym",companyName:"Test GmbH",contactName:"Test Person",phone:"+41445556677",address:"Teststrasse 1",postalCode:"8000",city:"Zürich",gymType:"gym",consent:true};
const request=(body:unknown,origin="https://trifti.example")=>new Request("https://trifti.example/api/partners/onboarding",{method:"POST",headers:{origin},body:JSON.stringify(body)});
describe("Gym self onboarding",()=>{
  it("requires complete details and affirmative consent",()=>{
    expect(partnerOnboardingSchema.safeParse(data).success).toBe(true);
    expect(partnerOnboardingSchema.safeParse({...data,consent:false}).success).toBe(false);
    expect(partnerOnboardingSchema.safeParse({...data,address:""}).success).toBe(false);
  });
  it("rejects client supplied ownership and approval",()=>{
    for(const extra of [{status:"approved"},{applicant_id:"other-user"},{email:"other@example.com"},{role:"gym_owner"}])
      expect(partnerOnboardingSchema.safeParse({...data,...extra}).success).toBe(false);
  });
  it("rejects cross-origin requests",async()=>{expect((await POST(request(data,"https://other.example"))).status).toBe(403);});
  it("requires authentication",async()=>{auth.user=null;expect((await POST(request(data))).status).toBe(401);});
  it("waits for database confirmation",async()=>{
    auth.user={id:"user"};auth.rpc.mockResolvedValue({data:"application-id",error:null});
    expect((await POST(request(data))).status).toBe(201);
    auth.rpc.mockResolvedValue({data:null,error:{code:"23505"}});
    expect((await POST(request(data))).status).toBe(409);
  });
});
