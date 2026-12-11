import { ArrowLeft, MapPin } from "lucide-react";
import Link from "next/link";
import { demoActivity } from "@/lib/demo/data";
import { formatMoney } from "@/lib/format";

export default function ActivityPage() { return <main className="member-main"><div className="member-page-heading"><Link className="back-link" href="/member"><ArrowLeft /></Link><h1>Activity</h1></div><p style={{ color: "#6d7974", fontSize: 14, margin: "-10px 0 20px" }}>Your validated gym visits and rewards.</p><section className="activity-list">{demoActivity.map(item => <div className="activity-item" key={item.id}><span className="activity-icon"><MapPin /></span><div className="activity-copy"><b>{item.gym}</b><span>{item.date} · Reward {item.state.toLowerCase()}</span></div><span className="activity-amount">+ {formatMoney(item.amount)}</span></div>)}</section></main>; }
