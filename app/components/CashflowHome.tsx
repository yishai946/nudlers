import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import s from "./CashflowHome.module.css";
import {
    buildCashflow, day0, parseLocalDate, projectionEvents, spendingCategories, sumTotals, variableInRange,
    type CategoryRow, type MoneyEvent, type ProjectionDay, type RecurringRow, type SummaryRow, type Totals,
} from "../utils/cashflow";

// Home screen: monthly cash flow (RiseUp-style logic), 30-day balance path and a money calendar.
// Reads the same report endpoints the rest of the app uses; nothing here writes data.

type Tab = "flow" | "path" | "cal";

const WD = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const WD_SHORT = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const SHORT = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"];

const fmt = (v: number) => Math.round(Math.abs(v)).toLocaleString("en-US");
const fmt2 = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sgn = (v: number) => (v > 0.5 ? "+" : v < -0.5 ? "\u2212" : "") + fmt(v);
const pad = (v: number) => String(v).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addD = (d: Date, k: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + k);
const dm = (d: Date) => `${d.getDate()}.${d.getMonth() + 1}`;
const nice = (name: string) =>
    name === "Uncategorized" ? "ללא קטגוריה" : name.replace(/\s+חיוב$/, "").replace(/^(.+?)\s+משכורת$/, "משכורת, $1");

interface Data {
    mtd: Totals; wk: Totals; p1: Totals | null; p2: Totals | null;
    cats: CategoryRow[]; recurring: RecurringRow[]; projection: ProjectionDay[]; syncedAt: string | null;
}

async function getJson<T>(url: string): Promise<T> {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status}`);
    return r.json() as Promise<T>;
}
const items = <T,>(x: { items?: T[] } | T[] | null | undefined): T[] => (Array.isArray(x) ? x : x?.items || []);

const CashflowHome: React.FC = () => {
    const today = useMemo(() => day0(new Date()), []);
    const [data, setData] = useState<Data | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [tab, setTab] = useState<Tab>("flow");
    const [open, setOpen] = useState<string>("fix");
    const [pIdx, setPIdx] = useState(0);
    const [cSel, setCSel] = useState<number | null>(null);

    const load = useCallback(async () => {
        const Y = today.getFullYear(), M = today.getMonth();
        const range = (a: Date, b: Date, extra = "") => `/api/reports/monthly-summary?startDate=${iso(a)}&endDate=${iso(b)}&limit=1000${extra}`;
        const monthStart = new Date(Y, M, 1), weekStart = addD(today, -today.getDay());
        try {
            const [mtd, wk, p1, p2, cats, rec, proj, status] = await Promise.all([
                getJson<{ items?: SummaryRow[] }>(range(monthStart, today)),
                getJson<{ items?: SummaryRow[] }>(range(weekStart, today)),
                getJson<{ items?: SummaryRow[] }>(range(new Date(Y, M - 1, 1), new Date(Y, M, 0))).catch(() => null),
                getJson<{ items?: SummaryRow[] }>(range(new Date(Y, M - 2, 1), new Date(Y, M - 1, 0))).catch(() => null),
                getJson<{ items?: CategoryRow[] }>(range(monthStart, today, "&groupBy=category")).catch(() => null),
                getJson<{ recurring?: RecurringRow[] }>("/api/reports/recurring-payments?limit=500"),
                getJson<{ projection?: ProjectionDay[] }>("/api/reports/projection"),
                getJson<{ latestScrape?: { created_at?: string } }>("/api/scrapers/status").catch(() => null),
            ]);
            setData({
                mtd: sumTotals(items(mtd)), wk: sumTotals(items(wk)),
                p1: p1 ? sumTotals(items(p1)) : null, p2: p2 ? sumTotals(items(p2)) : null,
                cats: items(cats), recurring: rec?.recurring || [], projection: proj?.projection || [],
                syncedAt: status?.latestScrape?.created_at || null,
            });
            setError(null);
        } catch (e) {
            setError(e instanceof Error ? e.message : "error");
        }
    }, [today]);

    useEffect(() => {
        const first = setTimeout(load, 0);
        const id = setInterval(load, 15 * 60 * 1000);
        return () => { clearTimeout(first); clearInterval(id); };
    }, [load]);

    const model = useMemo((): Model | null => {
        if (!data || !data.projection.length) return null;
        const cf = buildCashflow({ today, monthToDate: data.mtd, recurring: data.recurring, projection: data.projection });
        const days = data.projection.map((d) => parseLocalDate(d.date));
        const bal = data.projection.map((d) => Number(d.totalBalance) || 0);
        const evBy: Record<number, MoneyEvent[]> = {};
        projectionEvents(data.projection).forEach((e) => {
            const i = Math.round((e.date.getTime() - today.getTime()) / 864e5);
            if (i > 0 && i < days.length) (evBy[i] ||= []).push(e);
        });
        const weekStart = addD(today, -today.getDay());
        const wkVar = variableInRange(data.wk, cf.fixed, weekStart, today);
        return { cf, days, bal, evBy, weekStart, wkVar };
    }, [data, today]);

    const syncLabel = data?.syncedAt
        ? (() => { const d = new Date(data.syncedAt); return `סונכרן ${iso(day0(d)) === iso(today) ? "היום" : dm(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; })()
        : data ? "" : "טוען…";

    return (
        <div className={s.root}>
            <div className={s.wrap}>
                <header className={s.top}>
                    <h1>התזרים שלך</h1>
                    {syncLabel && <span className={s.chip}>{syncLabel}</span>}
                </header>
                {error && <div className={s.err}>לא הצלחתי לטעון חלק מהנתונים ({error}). אם הכספת נעולה, פתח אותה ונסה שוב.</div>}
                <nav className={s.tabs} aria-label="מסכים">
                    {([["flow", "תזרים"], ["path", "מסלול"], ["cal", "לוח"]] as const).map(([k, l]) => (
                        <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>
                    ))}
                </nav>
                {!model ? (
                    <p className={s.wait}>{error ? "" : "טוען את הנתונים…"}</p>
                ) : (
                    <div className={s.views}>
                        <FlowView on={tab === "flow"} model={model} data={data!} today={today} open={open} setOpen={setOpen} />
                        <PathView on={tab === "path"} model={model} idx={pIdx} setIdx={setPIdx} />
                        <CalView on={tab === "cal"} model={model} data={data!} today={today} sel={cSel} setSel={setCSel} />
                    </div>
                )}
            </div>
        </div>
    );
};

interface Model {
    cf: ReturnType<typeof buildCashflow>;
    days: Date[];
    bal: number[];
    evBy: Record<number, MoneyEvent[]>;
    weekStart: Date;
    wkVar: number;
}

const FlowView: React.FC<{ on: boolean; model: Model; data: Data; today: Date; open: string; setOpen: (k: string) => void }> = ({ on, model, data, today, open, setOpen }) => {
    const { cf, weekStart, wkVar } = model;
    const end = cf.endOfMonth;
    const segs: Array<[number, string, string]> = [
        [cf.fixedTotal, "#6B6963", "קבועות"],
        [cf.variableSpent, "var(--ink)", "משתנות עד היום"],
        [cf.variableForecast, "rgba(236,235,231,.28)", "משתנות צפויות"],
        [Math.max(end, 0), "var(--in)", "נשאר"],
    ];
    const base = Math.max(cf.incomeTotal, cf.fixedTotal + cf.variableSpent + cf.variableForecast, 1);
    const wkBud = Math.max(cf.perDayBudget * 7, 1);
    const pct = Math.min((wkVar / wkBud) * 100, 100);
    const rest = 6 - today.getDay();
    const cats = spendingCategories(data.cats).slice(0, 6);
    const groups = [
        {
            k: "inc", t: "הכנסות", tot: cf.incomeTotal, sub: `${fmt(cf.incomeReceived)} נכנסו · ${fmt(cf.incomeTotal - cf.incomeReceived)} עוד צפויים`,
            rows: [{ n: "נכנסו עד היום", d: `1 עד ${dm(today)}`, a: cf.incomeReceived, pill: "\u2713 נכנס", exp: false }]
                .concat(cf.incomeExpected.map((e) => ({ n: nice(e.name), d: dm(e.date), a: e.amount, pill: "צפוי", exp: true }))),
        },
        {
            k: "fix", t: "קבועות", tot: cf.fixedTotal, sub: `${fmt(cf.fixedWent)} ירדו · ${fmt(cf.fixedTotal - cf.fixedWent)} עוד צפויים`,
            rows: cf.fixed.map((f) => ({ n: nice(f.name), d: dm(f.date), a: f.amount, pill: f.expected ? "צפוי" : "\u2713 ירד", exp: f.expected })),
        },
        {
            k: "var", t: "משתנות", tot: cf.variableSpent, sub: `עד היום · בערך ${fmt(cf.weeklyPace)} ₪ בשבוע`,
            rows: cats.map((c) => ({ n: nice(c.name), d: c.count === 1 ? "עסקה אחת" : `${c.count} עסקאות`, a: c.amount, pill: "", exp: false })),
            foot: "לפי קטגוריה, כולל הקבועות שבה",
        },
    ];
    const M = cf.month;
    const months: Array<[string, number, boolean]> = [];
    if (data.p2) months.push([SHORT[(M + 10) % 12], data.p2.income - data.p2.card - data.p2.bank, false]);
    if (data.p1) months.push([SHORT[(M + 11) % 12], data.p1.income - data.p1.card - data.p1.bank, false]);
    months.push([`${SHORT[M]} (צפי)`, end, true]);
    const mx = Math.max(...months.map((m) => Math.abs(m[1])), 1);

    return (
        <section className={`${s.view} ${on ? s.on : ""}`} aria-label="התזרים החודשי">
            <div className={s.head}>
                <div className={s.row}><span style={{ fontSize: 17, fontWeight: 700 }}>התזרים של {MONTHS[M]}</span><span className={s.mu} style={{ fontSize: 12 }}>יום {cf.dayOfMonth} מתוך {cf.daysInMonth}</span></div>
                <div className={s.prog} style={{ height: 4, background: "var(--s2)" }}><span style={{ width: `${(cf.dayOfMonth / cf.daysInMonth) * 100}%`, background: "var(--ink)" }} /></div>
            </div>
            <div className={s.head}>
                <span className={s.lbl}>בקצב הזה תסיים את החודש עם</span>
                <div className={s.big}><b style={{ color: end >= 0 ? "var(--in)" : "var(--out)" }}>{sgn(end)}</b><span>₪</span></div>
                <span className={s.mu} style={{ fontSize: 14 }}>אם תמשיך להוציא כמו עד עכשיו, בערך {fmt(cf.weeklyPace)} ₪ בשבוע על דברים משתנים.</span>
            </div>
            <div className={s.card}>
                <h2>לאן הולכים {fmt(cf.incomeTotal)} ₪ ההכנסות של {MONTHS[M]}</h2>
                <div className={s.bar}>{segs.map(([v, c], i) => <span key={i} style={{ width: `${(v / base) * 100}%`, background: c }} />)}</div>
                <div className={s.leg}>
                    {segs.map(([v, c, l]) => <span key={l}><i style={{ background: c }} />{l} <b className={s.n}>{fmt(v)}</b></span>)}
                    {end < 0 && <span><i style={{ background: "var(--out)" }} />חסר <b className={s.n}>{fmt(end)}</b></span>}
                </div>
            </div>
            <div className={`${s.card} ${s.s2}`}>
                <span className={s.mu} style={{ fontSize: 13 }}>נשאר לך להוצאות משתנות עד סוף החודש</span>
                <div className={s.row}>
                    <span className={s.n} style={{ fontSize: 40, fontWeight: 600, letterSpacing: "-.03em" }}>{cf.left < 0 ? "\u2212" : ""}{fmt(cf.left)} ₪</span>
                    <span className={s.mu} style={{ fontSize: 13 }}><b className={s.n} style={{ color: "var(--ink)" }}>{fmt(cf.perDayBudget)}</b> ליום · <b className={s.n} style={{ color: "var(--ink)" }}>{fmt(cf.perDayBudget * 7)}</b> לשבוע</span>
                </div>
                <div className={s.row} style={{ fontSize: 13, marginTop: 4 }}>
                    <span>השבוע ({dm(weekStart)} עד {dm(addD(weekStart, 6))})</span>
                    <span><b className={s.n}>{fmt(wkVar)}</b> <span className={s.mu}>מתוך</span> <b className={s.n}>{fmt(cf.perDayBudget * 7)}</b></span>
                </div>
                <div className={s.prog}><span style={{ width: `${pct}%`, background: pct > 90 ? "var(--out)" : pct > 70 ? "var(--amb)" : "var(--in)" }} /></div>
                <span className={s.mu} style={{ fontSize: 13 }}>
                    {pct < 50 ? "שבוע רגוע עד עכשיו." : pct < 90 ? "חצית את רוב התקציב של השבוע." : "השבוע כבר מעבר לתקציב."}
                    {rest > 0 ? ` נשארו בו עוד ${rest === 1 ? "יום אחד" : `${rest} ימים`}.` : ""}
                </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {groups.map((g) => {
                    const isOpen = open === g.k;
                    return (
                        <div key={g.k} className={`${s.grp} ${isOpen ? s.grpOpen : ""}`}>
                            <button className={s.grpBtn} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? "" : g.k)}>
                                <span><span className={s.grpT}>{g.t}</span><span className={s.grpS}>{g.sub}</span></span>
                                <span className={`${s.grpTot} ${s.n}`}>{fmt(g.tot)}</span>
                                <span className={s.mu} aria-hidden="true" style={{ fontSize: 20, textAlign: "center" }}>{isOpen ? "\u2212" : "+"}</span>
                            </button>
                            {isOpen && (
                                <div className={s.lines}>
                                    {g.rows.map((r, i) => (
                                        <div key={i} className={s.line}>
                                            <span>{r.n}<small className={s.n} style={{ textAlign: "right" }}>{r.d}</small></span>
                                            {r.pill ? <span className={`${s.pill} ${r.exp ? s.pillExp : ""}`}>{r.pill}</span> : <span />}
                                            <span className={s.n} style={{ minWidth: 64, textAlign: "left" }}>{fmt2(r.a)}</span>
                                        </div>
                                    ))}
                                    {"foot" in g && g.foot && <div className={s.mu} style={{ fontSize: 12, paddingTop: 6 }}>{g.foot}</div>}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
            <div className={s.card}>
                <h2>איך נגמרו החודשים הקודמים</h2>
                <p className={s.mu} style={{ margin: "0 0 4px", fontSize: 13 }}>לפי תאריך הקנייה, לא לפי מועד החיוב.</p>
                <div className={s.months}>
                    {months.map(([m, v, fc]) => {
                        const h = (Math.abs(v) / mx) * 46, c = v >= 0 ? "var(--in)" : "var(--out)";
                        const fill: React.CSSProperties = fc ? { background: `repeating-linear-gradient(135deg,${c} 0 4px,transparent 4px 7px)`, outline: `1px solid ${c}` } : { background: c };
                        return (
                            <div key={m}>
                                <span className={s.n} style={{ fontSize: 13, color: c }}>{sgn(v)}</span>
                                <span className={s.up}>{v >= 0 && <span style={{ height: h, width: "100%", borderRadius: "5px 5px 0 0", ...fill }} />}</span>
                                <span className={s.axis} />
                                <span className={s.dn}>{v < 0 && <span style={{ height: h, width: "100%", borderRadius: "0 0 5px 5px", ...fill }} />}</span>
                                <span className={s.mu}>{m}</span>
                            </div>
                        );
                    })}
                </div>
            </div>
            <p className={s.note}>מה ש&quot;ירד&quot; או &quot;צפוי&quot; בקבועות מחושב מהתאריך הבא של כל חיוב קבוע. חשבונות שלא מחוברים ל־Nudlers לא נכללים.</p>
        </section>
    );
};

const DayEvents: React.FC<{ ev?: MoneyEvent[] }> = ({ ev }) =>
    ev && ev.length ? (
        <>{ev.map((e, i) => <div key={i} className={s.row} style={{ fontSize: 15 }}><span>{nice(e.name)}</span><b className={s.n} style={{ color: e.amount > 0 ? "var(--in)" : "var(--ink)" }}>{sgn(e.amount)} ₪</b></div>)}</>
    ) : <span className={s.mu} style={{ fontSize: 14 }}>אין תנועות בבנק ביום הזה.</span>;

const PathView: React.FC<{ on: boolean; model: Model; idx: number; setIdx: (i: number) => void }> = ({ on, model, idx, setIdx }) => {
    const { days, bal, evBy } = model;
    const last = days.length - 1;
    const i = Math.min(idx, last);
    const svgRef = useRef<SVGSVGElement>(null);
    const [w, setW] = useState(390);
    useEffect(() => {
        const el = svgRef.current; if (!el) return;
        const ro = new ResizeObserver(() => setW(el.clientWidth || 390));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    const H = 230, pt = 24, pb = 26, ih = H - pt - pb;
    const lo = Math.min(...bal) * 0.92, hi = Math.max(...bal) * 1.05 || 1;
    const x = (k: number) => (w * k) / Math.max(last, 1);
    const y = (v: number) => pt + ih * (1 - (v - lo) / (hi - lo || 1));
    let d = `M${x(0)},${y(bal[0])}`;
    for (let k = 1; k <= last; k++) { if (bal[k] !== bal[k - 1]) d += ` L${x(k)},${y(bal[k - 1])}`; d += ` L${x(k)},${y(bal[k])}`; }
    const loI = bal.indexOf(Math.min(...bal)), hiI = bal.indexOf(Math.max(...bal));
    const dlt = bal[i] - bal[0];
    const keys = Object.keys(evBy).map(Number).sort((a, b) => a - b);
    const ticks = [2, 9, 16, 23, 28].filter((k) => k <= last);
    return (
        <section className={`${s.view} ${on ? s.on : ""}`} aria-label="מסלול היתרה">
            <div className={s.head}>
                <span className={s.lbl}>היתרה בבנק</span>
                <div className={s.big}><b>{fmt(bal[i])}</b><span>₪</span></div>
                <div style={{ display: "flex", gap: 10, fontSize: 15 }}>
                    <span>יום {WD[days[i].getDay()]}, {dm(days[i])}</span>
                    <span style={{ color: i === 0 ? "var(--mu)" : dlt >= 0 ? "var(--in)" : "var(--out)" }}>{i === 0 ? "היום" : `${sgn(dlt)} ₪ מהיום`}</span>
                </div>
            </div>
            <div className={s.chart}>
                <svg ref={svgRef} viewBox={`0 0 ${w} ${H}`} aria-hidden="true">
                    <defs><linearGradient id="cfFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ECEBE7" stopOpacity=".14" /><stop offset="1" stopColor="#ECEBE7" stopOpacity="0" /></linearGradient></defs>
                    <path d={`${d} L${w},${H - pb} L0,${H - pb} Z`} fill="url(#cfFill)" />
                    <path d={d} fill="none" stroke="#ECEBE7" strokeWidth={2.5} strokeLinejoin="round" />
                    {ticks.map((k) => <text key={k} x={x(k)} y={H - 6} textAnchor="middle" fontSize={11} fill="rgba(236,235,231,.6)" fontFamily="Inter">{dm(days[k])}</text>)}
                </svg>
                <div className={s.mark} style={{ left: x(i) }} />
                <div className={s.dot} style={{ left: x(i), top: y(bal[i]) - 6 }} />
            </div>
            <div style={{ padding: "0 4px" }}>
                <label htmlFor="cf-scrub" className={s.mu} style={{ display: "block", fontSize: 12 }}>גרור כדי לראות כל יום</label>
                <input id="cf-scrub" className={s.range} type="range" min={0} max={last} step={1} value={i} dir="ltr" onChange={(e) => setIdx(Number(e.target.value))} />
            </div>
            <div className={s.card}><DayEvents ev={evBy[i]} /></div>
            <div className={s.duo}>
                <button onClick={() => setIdx(loI)}><span className={s.duoK} style={{ color: "var(--amb)" }}>הכי נמוך</span><span className={`${s.duoV} ${s.n}`}>{fmt(bal[loI])}</span><span className={s.mu} style={{ fontSize: 13 }}>{dm(days[loI])}</span></button>
                <button onClick={() => setIdx(hiI)}><span className={s.duoK} style={{ color: "var(--in)" }}>הכי גבוה</span><span className={`${s.duoV} ${s.n}`}>{fmt(bal[hiI])}</span><span className={s.mu} style={{ fontSize: 13 }}>{dm(days[hiI])}</span></button>
            </div>
            <h2 style={{ margin: "6px 4px 0", fontSize: 17 }}>מה זז בחשבון</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {keys.map((k) => {
                    const sum = evBy[k].reduce((t, e) => t + e.amount, 0);
                    return (
                        <button key={k} className={`${s.ev} ${k === i ? s.evOn : ""}`} onClick={() => setIdx(k)}>
                            <span style={{ display: "flex", flexDirection: "column" }}><b className={s.n} style={{ fontSize: 15, textAlign: "right" }}>{dm(days[k])}</b><span className={s.mu} style={{ fontSize: 11 }}>{WD[days[k].getDay()]}</span></span>
                            <span className={s.evNm}>{evBy[k].map((e) => nice(e.name)).join(" · ")}</span>
                            <b className={s.n} style={{ color: sum > 0 ? "var(--in)" : "var(--ink)" }}>{sgn(sum)} ₪</b>
                        </button>
                    );
                })}
            </div>
        </section>
    );
};

const CalView: React.FC<{ on: boolean; model: Model; data: Data; today: Date; sel: number | null; setSel: (i: number) => void }> = ({ on, model, data, today, sel, setSel }) => {
    const { days, bal, evBy, weekStart } = model;
    const last = days.length - 1;
    const min = Math.min(...bal), loI = bal.indexOf(min);
    let upTo = loI; while (upTo < last && bal[upTo + 1] <= min + 0.5) upTo++;
    const cur = sel ?? loI;
    const thr = min + (Math.max(...bal) - min) * 0.2;
    const rec = data.recurring.filter((r) => r.frequency === "monthly" && r.next_payment_date)
        .map((r) => ({ name: r.name, amt: Math.abs(Number(r.monthly_amount ?? r.price) || 0), day: parseLocalDate(String(r.next_payment_date)).getDate() }))
        .sort((a, b) => a.day - b.day);
    const recTot = rec.reduce((t, r) => t + r.amt, 0);
    return (
        <section className={`${s.view} ${on ? s.on : ""}`} aria-label="לוח הכסף">
            <div className={s.head}>
                <span className={s.lbl}>אפשר להוציא עד שהיתרה תעלה שוב, בלי לרדת מאפס</span>
                <div className={s.big}><b>{fmt(min)}</b><span>₪</span></div>
                <span style={{ fontSize: 14, color: "var(--amb)" }}>היתרה הכי נמוכה: {dm(days[loI])}{upTo > loI ? ` עד ${dm(days[upTo])}` : ""}</span>
            </div>
            <div className={s.card}>
                <div className={s.cal}>{WD_SHORT.map((d) => <span key={d} className={s.wd}>{d}</span>)}</div>
                <div className={s.cal}>
                    {Array.from({ length: 35 }, (_, k) => {
                        const dd = addD(weekStart, k);
                        const i = Math.round((dd.getTime() - today.getTime()) / 864e5);
                        if (i < 0 || i > last) return <button key={k} className={s.cell} disabled><span className={s.cellD}>{dd.getDate()}</span><span className={s.cellA} /></button>;
                        const net = (evBy[i] || []).reduce((t, e) => t + e.amount, 0);
                        const amt = Math.abs(net) < 0.5 ? "" : (net > 0 ? "+" : "\u2212") + (Math.abs(net) >= 1000 ? `${(Math.abs(net) / 1000).toFixed(1)}K` : Math.round(Math.abs(net)));
                        const on2 = i === cur;
                        const dot = Math.abs(net) < 0.5 ? "transparent" : net > 0 ? "var(--in)" : on2 ? "#111214" : "var(--out)";
                        return (
                            <button key={k} className={`${s.cell} ${on2 ? s.cellOn : bal[i] <= thr ? s.cellLow : ""}`} aria-pressed={on2} aria-label={dm(dd)} onClick={() => setSel(i)}>
                                <span className={s.cellD}>{dd.getDate()}</span>
                                <span className={s.cellA}><i style={{ background: dot }} />{amt}</span>
                            </button>
                        );
                    })}
                </div>
                <div className={s.leg}>
                    <span><i style={{ background: "var(--in)", borderRadius: "50%" }} />נכנס</span>
                    <span><i style={{ background: "var(--out)", borderRadius: "50%" }} />יוצא</span>
                    <span><i style={{ background: "rgba(217,164,65,.4)", width: 12 }} />הימים הכי נמוכים</span>
                </div>
            </div>
            <div className={`${s.card} ${s.s2}`}>
                <div className={s.row}>
                    <b style={{ fontSize: 15 }}>יום {WD[days[cur].getDay()]}, {dm(days[cur])}</b>
                    <span className={s.mu} style={{ fontSize: 13 }}>יתרה בסוף היום <b className={s.n} style={{ color: "var(--ink)", fontSize: 17 }}>{fmt(bal[cur])}</b></span>
                </div>
                <DayEvents ev={evBy[cur]} />
            </div>
            <div className={s.card}>
                <div className={s.row}><h2>יורד כל חודש לבד</h2><b className={s.n}>{fmt2(recTot)} ₪</b></div>
                {rec.map((r, k) => (
                    <div key={k} className={s.line} style={{ gridTemplateColumns: "48px minmax(0,1fr) auto" }}>
                        <span className={`${s.n} ${s.mu}`} style={{ textAlign: "right" }}>{r.day}</span><span>{nice(r.name)}</span><span className={s.n}>{fmt2(r.amt)}</span>
                    </div>
                ))}
            </div>
        </section>
    );
};

export default CashflowHome;
