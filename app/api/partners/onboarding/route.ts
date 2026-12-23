import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sendOpenPartnerMails } from "@/lib/partner-mails";
import { partnerOnboardingSchema } from "@/lib/schemas/partner-onboarding";
export async function POST(request:Request){
  if(request.headers.get("origin")!==new URL(request.url).origin) return NextResponse.json({error:"Ungültiger Ursprung."},{status:403});
  try {
    const db=await createServerSupabaseClient();
    const {data:{user}}=await db.auth.getUser();
    if(!user) return NextResponse.json({error:"Bitte anmelden."},{status:401});
    const parsed=partnerOnboardingSchema.safeParse(await request.json().catch(()=>null));
    if(!parsed.success) return NextResponse.json({error:"Bitte alle Pflichtfelder und die Bestätigung prüfen."},{status:400});
    const {data,error}=await db.rpc("submit_partner_application",{p_data:parsed.data});
    if(error) return NextResponse.json({error:error.code==="23505"?"Zu dieser E-Mail besteht bereits eine Anfrage. Bitte kontaktiere Gymora.":"Einreichen fehlgeschlagen. Bitte bestätige deine E-Mail und versuche es erneut."},{status:409});
    await sendOpenPartnerMails();
    return NextResponse.json({id:data},{status:201});
  } catch { return NextResponse.json({error:"Verbindung vorübergehend nicht verfügbar."},{status:503}); }
}
