import React from "react";
import s from "./money.module.css";
import type { FlowNode, Upcoming } from "../../utils/money";

export const fmt = (v: number) => Math.round(Math.abs(v)).toLocaleString("en-US");
export const sgn = (v: number) => (v > 0.5 ? "+" : v < -0.5 ? "\u2212" : "") + fmt(v);
export const dm = (d: Date) => `${d.getDate()}.${d.getMonth() + 1}`;
export const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
export const SHORT_M = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"];
export const WD = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
export const nice = (name: string) =>
    name === "Uncategorized" ? "ללא קטגוריה" : name.replace(/\s*-\s*הו"?ק$/, "").replace(/\s+חיוב$/, "").replace(/^(.+?)\s+משכורת$/, "משכורת, $1").replace(/\s*\*\s*/g, " ").replace(/\s+SUB$/i, "").trim();

export const C = {
    ink: "var(--m-ink)", mu: "var(--m-mu)", in: "var(--m-in)", out: "var(--m-out)", amb: "var(--m-amb)", fix: "var(--m-fix)",
    s3: "var(--m-s3)", c1: "var(--m-c1)", c2: "var(--m-c2)", c3: "var(--m-c3)", c4: "var(--m-c4)", c5: "var(--m-c5)", soft: "var(--m-soft)",
};

export const Hero: React.FC<{ label: string; value: string; color?: string; unit?: string; line?: React.ReactNode; children?: React.ReactNode }> = ({
    label, value, color, unit = "₪", line, children,
}) => (
    <section className={s.hero} aria-label={label}>
        <span className={s.heroLabel}>{label}</span>
        <div className={s.heroNum}>
            <b style={{ color }}>{value}</b>
            {unit && <span>{unit}</span>}
        </div>
        {line && <span className={s.heroLine}>{line}</span>}
        {children}
    </section>
);

export const Line: React.FC<{ dot?: string; text: React.ReactNode; right?: React.ReactNode; rightColor?: string; onClick?: () => void }> = ({ dot, text, right, rightColor, onClick }) => {
    const inner = (
        <>
            <span className={s.dotText}>
                {dot && <span className={s.dot} style={{ background: dot }} />}
                <span>{text}</span>
            </span>
            {right !== undefined && <span className={s.amt} style={{ color: rightColor }}>{right}</span>}
        </>
    );
    return onClick ? <button type="button" className={s.line} onClick={onClick}>{inner}</button> : <div className={s.line}>{inner}</div>;
};

export const More: React.FC<{ label: string; children: React.ReactNode; open?: boolean }> = ({ label, children, open }) => (
    <details className={s.more} open={open}>
        <summary>{label}</summary>
        <div className={s.moreBody}>{children}</div>
    </details>
);

export const Card: React.FC<{ title?: string; aside?: React.ReactNode; children: React.ReactNode }> = ({ title, aside, children }) => (
    <section className={s.card}>
        {(title || aside) && (
            <div className={s.cardHead}>
                {title && <h2>{title}</h2>}
                {aside && <span className={s.sub}>{aside}</span>}
            </div>
        )}
        {children}
    </section>
);

export const Bar: React.FC<{ pct: number; color: string; mark?: number; h?: number }> = ({ pct, color, mark, h = 8 }) => (
    <span className={s.bar} style={{ height: h }}>
        <span className={s.barFill} style={{ width: `${Math.max(0, Math.min(pct, 100))}%`, background: color }} />
        {mark !== undefined && <span className={s.barMark} style={{ right: `${mark}%` }} />}
    </span>
);

const KIND: Record<Upcoming["kind"], string> = { income: "הכנסה", fixed: "קבוע", card: "חיוב אשראי" };
export const EventRows: React.FC<{ list: Upcoming[]; today: Date }> = ({ list, today }) => (
    <div>
        {list.map((e, i) => {
            const tomorrow = Math.round((e.date.getTime() - today.getTime()) / 864e5) === 1;
            return (
                <div key={i} className={s.evRow}>
                    <span className={s.date}>
                        <small>{tomorrow ? "מחר" : WD[e.date.getDay()]}</small>
                        <b>{dm(e.date)}</b>
                    </span>
                    <span className={s.evName}>
                        <span>{nice(e.name)}</span>
                        <small>{KIND[e.kind]}</small>
                    </span>
                    <span className={s.amt} style={{ color: e.amount > 0 ? C.in : undefined }}>{sgn(e.amount)}</span>
                </div>
            );
        })}
    </div>
);

/* ---------- money-flow diagram ---------- */
const toneColor = (t: FlowNode["tone"], i: number) =>
    t === "fixed" ? "var(--m-fix)" : t === "over" ? "var(--m-amb)" : t === "expected" ? "var(--m-soft)" : t === "left" ? "var(--m-in)" : t === "short" ? "var(--m-out)" : [C.c1, C.c2, C.c3, C.c4, C.c5][i % 5];

export const Sankey: React.FC<{ sources: FlowNode[]; dests: FlowNode[]; width?: number; height?: number }> = ({ sources, dests, width = 358, height = 400 }) => {
    const W = width, H = height, gap = 8, bw = 12;
    const tot = Math.max(dests.reduce((a, d) => a + d.value, 0), sources.reduce((a, d) => a + d.value, 0), 1);
    const k = (H - gap * (dests.length - 1)) / tot;
    const sgap = 14, sk = (H - sgap * (sources.length - 1)) / tot;
    const xs = W - 12, xm = W * 0.6, xc = W * 0.4;
    const paths: React.ReactNode[] = [], nodes: React.ReactNode[] = [], txt: React.ReactNode[] = [];
    let sy = 0, my = 0;
    sources.forEach((src) => {
        const h = src.value * sk, col = src.tone === "short" ? "var(--m-out)" : "var(--m-in)", op = src.tone === "expected" ? 0.45 : 1;
        const x0 = xs, x1 = xm + bw, cx = (x0 + x1) / 2;
        paths.push(<path key={"sp" + src.key} d={`M${x0},${sy} C${cx},${sy} ${cx},${my} ${x1},${my} L${x1},${my + h} C${cx},${my + h} ${cx},${sy + h} ${x0},${sy + h} Z`} fill={col} opacity={0.14 * op + 0.04} />);
        nodes.push(<rect key={"sn" + src.key} x={xs} y={sy} width={bw} height={Math.max(h, 2)} rx={3} fill={col} opacity={op} />);
        const ty = sy + Math.min(h / 2, 60);
        txt.push(<text key={"st" + src.key} x={xs - 8} y={ty - 2} textAnchor="end" fontSize={13} fontWeight={700} fill="var(--m-ink)" fontFamily="var(--m-font)">{src.label}</text>);
        txt.push(<text key={"sv" + src.key} x={xs - 8} y={ty + 14} textAnchor="end" fontSize={12} fill="var(--m-mu)" fontFamily="var(--m-num)">{fmt(src.value)}</text>);
        sy += h + sgap; my += h;
    });
    nodes.push(<rect key="mid" x={xm} y={0} width={bw} height={tot * sk} rx={3} fill="var(--m-ink)" />);
    let cy = 0, mcur = 0, lastTy = -99, ci = 0;
    dests.forEach((d) => {
        const col = toneColor(d.tone, d.tone === "cat" ? ci++ : 0);
        const h = d.value * k, mh = d.value * sk, x0 = xm, x1 = xc + bw, cx = (x0 + x1) / 2;
        paths.push(<path key={"dp" + d.key} d={`M${x0},${mcur} C${cx},${mcur} ${cx},${cy} ${x1},${cy} L${x1},${cy + h} C${cx},${cy + h} ${cx},${mcur + mh} ${x0},${mcur + mh} Z`} fill={col} opacity={0.26} />);
        nodes.push(<rect key={"dn" + d.key} x={xc} y={cy} width={bw} height={Math.max(h, 2)} rx={3} fill={col} />);
        const ty = Math.max(cy + h / 2 + 4, lastTy + 19), nw = fmt(d.value).length * 7 + 6;
        txt.push(<text key={"dv" + d.key} x={xc - 8} y={ty} textAnchor="end" fontSize={12} fill="var(--m-mu)" fontFamily="var(--m-num)">{fmt(d.value)}</text>);
        txt.push(<text key={"dt" + d.key} x={xc - 8 - nw} y={ty} textAnchor="end" fontSize={12.5} fill="var(--m-ink)" fontFamily="var(--m-font)">{d.label}</text>);
        lastTy = ty;
        if (d.note && h > 70) {
            txt.push(<text key={"dnote" + d.key} x={xc - 8} y={ty + 16} textAnchor="end" fontSize={11} fill="var(--m-dim)" fontFamily="var(--m-font)">{d.note}</text>);
            lastTy = ty + 16;
        }
        cy += h + gap; mcur += mh;
    });
    const label = `לאן הכסף הולך: ${dests.map((d) => `${d.label} ${fmt(d.value)}`).join(", ")}`;
    return (
        <svg className={s.svg} viewBox={`0 0 ${W} ${Math.max(H, lastTy + 10)}`} role="img" aria-label={label}>
            {paths}{nodes}{txt}
        </svg>
    );
};

/* ---------- 30-day balance path ---------- */
export const BalancePath: React.FC<{ days: Date[]; bal: number[]; low?: { date: Date; value: number } | null; high?: { date: Date; value: number } | null; width?: number; height?: number }> = ({
    days, bal, low, high, width = 358, height = 170,
}) => {
    if (bal.length < 2) return null;
    const W = width, H = height, pt = 16, pb = 22, ih = H - pt - pb, n = bal.length - 1;
    const mn = Math.min(...bal), mx = Math.max(...bal), pad = Math.max((mx - mn) * 0.15, 100);
    const lo = mn - pad, hi = mx + pad;
    const x = (i: number) => 6 + (W - 12) * i / n, y = (v: number) => pt + ih * (1 - (v - lo) / (hi - lo));
    let d = `M${x(0)},${y(bal[0])}`;
    for (let i = 1; i <= n; i++) d += ` L${x(i)},${y(bal[i - 1])} L${x(i)},${y(bal[i])}`;
    const area = `${d} L${x(n)},${H - pb} L${x(0)},${H - pb} Z`;
    const idx = (dt?: Date) => (dt ? days.findIndex((q) => q.getTime() === dt.getTime()) : -1);
    const li = idx(low?.date), hiI = idx(high?.date);
    const ticks = [0, Math.round(n / 4), Math.round(n / 2), Math.round((3 * n) / 4), n];
    return (
        <svg className={s.svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`יתרה צפויה ל־${n} יום${low ? `, נקודה נמוכה ${fmt(low.value)} ב־${dm(low.date)}` : ""}`}>
            <defs>
                <linearGradient id="bpfill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="currentColor" stopOpacity={0.12} />
                    <stop offset="1" stopColor="currentColor" stopOpacity={0} />
                </linearGradient>
            </defs>
            <g style={{ color: "var(--m-ink)" }}>
                <path d={area} fill="url(#bpfill)" />
                <path d={d} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" />
                <circle cx={x(0)} cy={y(bal[0])} r={4.5} fill="currentColor" />
            </g>
            {li > 0 && (
                <g>
                    <circle cx={x(li)} cy={y(bal[li])} r={4.5} fill="var(--m-amb)" />
                    <text x={x(li) + 8} y={y(bal[li]) + 16} fontSize={11} fill="var(--m-amb)" fontFamily="var(--m-num)">{fmt(bal[li])}</text>
                </g>
            )}
            {hiI > 0 && hiI !== li && (
                <g>
                    <circle cx={x(hiI)} cy={y(bal[hiI])} r={4.5} fill="var(--m-in)" />
                    <text x={x(hiI) - 8} y={y(bal[hiI]) + 4} textAnchor="end" fontSize={11} fill="var(--m-in)" fontFamily="var(--m-num)">{fmt(bal[hiI])}</text>
                </g>
            )}
            {ticks.map((t, i) => (
                <text key={i} x={x(t)} y={H - 5} textAnchor={i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle"} fontSize={10.5} fill="var(--m-mu)" fontFamily="var(--m-num)">{dm(days[t])}</text>
            ))}
        </svg>
    );
};

/* ---------- net per month ---------- */
export const MonthBars: React.FC<{ history: Array<{ date: Date; net: number; forecast: boolean }> }> = ({ history }) => {
    const mx = Math.max(...history.map((h) => Math.abs(h.net)), 1);
    return (
        <div style={{ display: "flex" }}>
            {history.map((h, i) => {
                const hh = (Math.abs(h.net) / mx) * 46, col = h.net >= 0 ? "var(--m-in)" : "var(--m-out)";
                const fill: React.CSSProperties = h.forecast
                    ? { background: `repeating-linear-gradient(135deg, ${col} 0 4px, transparent 4px 7px)`, outline: `1px solid ${col}` }
                    : { background: col };
                return (
                    <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                        <span className={s.amt} style={{ fontSize: 12, color: col }}>{sgn(h.net)}</span>
                        <span style={{ height: 48, width: 28, display: "flex", alignItems: "flex-end" }}>
                            {h.net >= 0 && <span style={{ height: hh, width: "100%", borderRadius: "5px 5px 0 0", ...fill }} />}
                        </span>
                        <span style={{ height: 1, width: 44, background: "var(--m-s3)" }} />
                        <span style={{ height: 48, width: 28, display: "flex", alignItems: "flex-start" }}>
                            {h.net < 0 && <span style={{ height: hh, width: "100%", borderRadius: "0 0 5px 5px", ...fill }} />}
                        </span>
                        <span className={s.sub} style={{ fontSize: 12 }}>{SHORT_M[h.date.getMonth()]}{h.forecast ? " (צפי)" : ""}</span>
                    </div>
                );
            })}
        </div>
    );
};
