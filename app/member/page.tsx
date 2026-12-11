"use client";

import { ChevronRight, Flame, MapPin, Trophy } from "lucide-react";
import Link from "next/link";
import { RewardJourney } from "@/components/reward-journey";
import { useState } from "react";
import { CheckinButton } from "@/components/checkin-button";
import { demoActivity, demoMember, demoPlan } from "@/lib/demo/data";
import { formatMoney } from "@/lib/format";

export default function MemberDashboard() {
  const [visits, setVisits] = useState(demoPlan.visitsThisMonth);
  const [earned, setEarned] = useState(demoPlan.earnedThisMonth);
  const [activities, setActivities] = useState(demoActivity);
  function handleSuccess({ amount, gym, checkedInAt }: { amount: number; gym: string; checkedInAt: string }) {
    setVisits((value) => value + 1); setEarned((value) => value + amount);
    setActivities((value) => [{ id: crypto.randomUUID(), gym, date: "Just now", amount, state: "Available" }, ...value]);
  }
  return <main className="member-main"><p className="greeting">Good morning, {demoMember.firstName} 👋</p><h1 className="member-title">Ready when you are.</h1><p className="membership-label">GYMORA MONTHLY · {formatMoney(demoPlan.price)} / month</p>
    <section className="earn-card" aria-label="Monthly reward progress"><div className="earn-card-top"><div><span className="overline">You earned back</span><strong className="earn-value">{formatMoney(earned)}</strong><span className="earn-sub">because you showed up {visits} times.</span></div><div className="reward-chip">EFFECTIVE COST<b>{formatMoney(Math.max(0, demoPlan.price - earned))}</b></div></div><div className="reward-bar"><span style={{ width: `${Math.min(100, (earned / demoPlan.maxReward) * 100)}%` }} /></div><div className="reward-footer"><span>{visits} visits</span><span>{formatMoney(demoPlan.maxReward - earned)} more to earn</span></div></section>
    <RewardJourney visits={visits} demo /><CheckinButton onSuccess={handleSuccess} />
    <div className="section-row"><h2>This month</h2><Link href="/member/rewards">View wallet <ChevronRight size={15} /></Link></div><section className="stats-row"><div className="small-stat"><span>VISITS</span><b>{visits}</b></div><div className="small-stat"><span>STREAK</span><b>{demoMember.streak} <small>🔥</small></b></div><div className="small-stat"><span>NEXT REWARD</span><b className="green">+ CHF 5</b></div></section>
    <div className="section-row"><h2>Recent activity</h2><Link href="/member/activity">See all</Link></div><section className="activity-list">{activities.slice(0, 3).map((item) => <div className="activity-item" key={item.id}><span className="activity-icon"><MapPin /></span><div className="activity-copy"><b>{item.gym}</b><span>{item.date}</span></div><span className="activity-amount">+ {formatMoney(item.amount)}</span></div>)}</section>
    <div className="section-row"><h2>Keep your momentum</h2></div><section className="activity-list"><div className="activity-item"><span className="activity-icon" style={{ background: "#fff1ce", color: "#b68224" }}><Flame /></span><div className="activity-copy"><b>{demoMember.streak}-day streak</b><span>One visit away from your next milestone</span></div><Trophy size={18} color="#b68224" /></div></section>
  </main>;
}
