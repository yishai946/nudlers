import React from "react";
import s from "./money.module.css";
import { useMoney, type MoneyModel } from "./useMoney";
import { useView } from "../Layout";
import { catLabel } from "../../utils/money";
import { MonthTransactions, OneTimeButton } from "./edit";
import { Bar, BalancePath, C, Card, EventRows, Hero, Line, MONTHS, MonthBars, More, Sankey, dm, fmt, nice, sgn } from "./ui";

// The six "שקל" screens. Each opens on one number and one sentence; the
// details from the fuller design sit one tap below, under "More".

type Go = (view: string) => void;

function useGo(): Go {
    const { setCurrentView, setSyncDrawerOpen } = useView();
    return (view: string) => {
        if (view === "sync") setSyncDrawerOpen(true);
        else setCurrentView(view as Parameters<typeof setCurrentView>[0]);
        if (typeof window !== "undefined") window.scrollTo({ top: 0 });
    };
}

const Shell: React.FC<{ children: (m: MoneyModel, go: Go) => React.ReactNode }> = ({ children }) => {
    const { model, error, loading } = useMoney();
    const go = useGo();
    return (
        <div className={s.root}>
            <div className={s.wrap}>
                {error && <div className={s.err}>לא הצלחתי לטעון חלק מהנתונים ({error}). אם הכספת נעולה, פתח אותה ונסה שוב.</div>}
                {loading && <p className={s.wait}>טוען את הנתונים…</p>}
                {!loading && !error && !model && <p className={s.wait}>אין עדיין מספיק נתונים. חבר חשבון בנק וסנכרן.</p>}
                {model && children(model, go)}
            </div>
        </div>
    );
};

const daysLeftText = (m: MoneyModel) => {
    const d = m.cf.daysInMonth - m.cf.dayOfMonth;
    return d === 1 ? "נשאר יום אחד" : `נשארו ${d} ימים`;
};
const syncText = (iso: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    return `עודכן ${dm(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/* ================= היום ================= */
export const TodayScreen: React.FC = () => (
    <Shell>
        {(m, go) => {
            const over = m.weekLeft < 0;
            const end = m.cf.endOfMonth;
            const next = m.upcoming[0];
            const room = m.lines.filter((l) => l.limit > l.spent).sort((a, b) => (b.limit - b.spent) - (a.limit - a.spent)).slice(0, 3);
            const overLines = m.lines.filter((l) => l.spent > l.limit);
            const segs = [
                { v: m.cf.fixedWent, c: C.fix, l: "קבועים ירדו" },
                { v: m.cf.variableSpent, c: C.ink, l: "משתנות" },
                { v: m.cf.fixedTotal - m.cf.fixedWent, c: "var(--m-soft)", l: "קבועים צפויים" },
                { v: m.cf.variableForecast, c: "var(--m-soft)", l: "משתנות צפויות" },
                { v: Math.max(end, 0), c: C.in, l: "נשאר" },
            ];
            const segTot = segs.reduce((a, x) => a + x.v, 0) || 1;
            return (
                <>
                    <Hero
                        label={over ? "השבוע הוצאת יותר מהקצב" : "אפשר להוציא עד שבת"}
                        value={fmt(m.weekLeft)}
                        color={over ? C.out : undefined}
                        line={`בערך ${fmt(m.cf.perDayBudget)} ₪ ביום, ו${MONTHS[m.cf.month]} ${end >= 0 ? "עדיין ייגמר בפלוס" : "צפוי להיגמר במינוס"}.`}
                    >
                        <span className={end >= 0 ? s.chipIn : s.chipOut}>סוף החודש: <b className={s.n}>{sgn(end)}</b> ₪</span>
                    </Hero>
                    {next && <Line dot={next.amount > 0 ? C.in : C.fix} text={`${Math.round((next.date.getTime() - m.today.getTime()) / 864e5) === 1 ? "מחר" : `ב־${dm(next.date)}`} ${next.amount > 0 ? "נכנס" : "יורד"}: ${nice(next.name)}`} right={sgn(next.amount)} rightColor={next.amount > 0 ? C.in : undefined} onClick={() => go("fixed")} />}
                    <Line dot={m.alerts.length ? C.amb : C.in} text={m.alerts.length ? `${m.alerts.length === 1 ? "דבר אחד" : `${m.alerts.length} דברים`} לבדוק` : "אין משהו לבדוק"} right="" onClick={() => go("monitor")} />
                    <Line dot={C.ink} text="בעו״ש עכשיו" right={fmt(m.balance)} onClick={() => go("assets")} />
                    <More label="עוד על השבוע והחודש">
                        <Card title="השבוע" aside={`מ־${dm(m.weekStart)}`}>
                            <p className={s.sub} style={{ marginBottom: 10 }}>הוצאת <b className={s.n}>{fmt(m.weekSpent)}</b> מתוך <b className={s.n}>{fmt(m.weekAllowance)}</b> שמתאימים לקצב.</p>
                            <Bar pct={(m.weekSpent / Math.max(m.weekAllowance, 1)) * 100} color={over ? C.out : C.ink} h={10} />
                            {room.length > 0 && (
                                <div style={{ marginTop: 12 }}>
                                    <p className={s.sub}>איפה יש מקום:</p>
                                    {room.map((l) => (
                                        <div key={l.category} className={s.row}><span>{catLabel(l.category)}</span><span className={s.sub}>נשאר <b className={s.amt} style={{ color: C.ink }}>{fmt(l.limit - l.spent)}</b></span></div>
                                    ))}
                                </div>
                            )}
                            {overLines.map((l) => (
                                <div key={l.category} className={s.note} style={{ marginTop: 10, color: C.amb }}>{catLabel(l.category)} כבר מעל: {fmt(l.spent)} מתוך {fmt(l.limit)}</div>
                            ))}
                        </Card>
                        <Card title={`${MONTHS[m.cf.month]} עד היום`} aside={`${m.cf.dayOfMonth} מתוך ${m.cf.daysInMonth} ימים`}>
                            <div className={s.row}><span>נכנס</span><span className={`${s.amt} ${s.inC}`}>{fmt(m.cf.incomeReceived)}</span></div>
                            <div className={s.row}><span>עוד צפוי להיכנס</span><span className={s.amt}>{fmt(m.cf.incomeTotal - m.cf.incomeReceived)}</span></div>
                            <div className={s.row}><span>יצא</span><span className={s.amt}>{fmt(m.cf.fixedWent + m.cf.variableSpent)}</span></div>
                            <div className={s.stack} style={{ marginTop: 8 }}>
                                {segs.map((x, i) => <span key={i} style={{ width: `${(x.v / segTot) * 100}%`, background: x.c }} />)}
                            </div>
                            <div className={s.legend}>{segs.map((x, i) => <span key={i}><i style={{ background: x.c }} />{x.l} <b className={s.amt} style={{ color: C.ink }}>{fmt(x.v)}</b></span>)}</div>
                        </Card>
                    </More>
                </>
            );
        }}
    </Shell>
);

/* ================= החודש ================= */
export const MonthScreen: React.FC = () => (
    <Shell>
        {(m, go) => {
            const end = m.cf.endOfMonth;
            const out = m.cf.fixedTotal + m.cf.variableSpent + m.cf.variableForecast;
            const dests = m.flow.dests;
            const tot = dests.reduce((a, d) => a + d.value, 0) || 1;
            const colorOf = (t: string, i: number) => (t === "fixed" ? C.fix : t === "over" ? C.amb : t === "expected" ? "var(--m-soft)" : t === "left" ? C.in : [C.c1, C.c2, C.c3, C.c4, C.c5][i % 5]);
            let ci = 0;
            const rows = dests.map((d) => ({ ...d, color: colorOf(d.tone, d.tone === "cat" ? ci++ : 0) }));
            const over = m.lines.filter((l) => l.spent > l.limit);
            return (
                <>
                    <Hero label={`נשאר בסוף ${MONTHS[m.cf.month]}`} value={sgn(end)} color={end >= 0 ? C.in : C.out}
                        line={`נכנסו או ייכנסו ${fmt(m.cf.incomeTotal)} ₪, ויצאו או עוד ייצאו ${fmt(out)}.`} />
                    <Card>
                        <div className={s.stack} style={{ height: 22, marginBottom: 6 }}>
                            {rows.map((d) => <span key={d.key} style={{ width: `${(d.value / tot) * 100}%`, background: d.color }} />)}
                        </div>
                        {rows.map((d) => (
                            <div key={d.key} className={s.row} style={{ fontSize: 16 }}>
                                <span className={s.dotText}><span className={s.dot} style={{ background: d.color, borderRadius: 3 }} />{d.label}</span>
                                <span className={s.amt}>{fmt(d.value)}</span>
                            </div>
                        ))}
                    </Card>
                    {over.map((l) => <Line key={l.category} dot={C.amb} text={`${catLabel(l.category)}: מעל התקציב`} right={`+${fmt(l.spent - l.limit)}`} rightColor={C.amb} onClick={() => go("plan")} />)}
                    <More label="לאן בדיוק הלך הכסף">
                        <Card title="מאיפה בא ולאן הלך" aside="החלק הבהיר עוד צפוי">
                            <Sankey sources={m.flow.sources} dests={m.flow.dests} />
                        </Card>
                        <Card title="לפי קטגוריה" aside={`עד ${dm(m.today)}`}>
                            {m.cats.slice(0, 8).map((c) => (
                                <div key={c.category} className={s.row}>
                                    <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                                        <span>{catLabel(c.category)}</span>
                                        <span className={s.sub} style={{ fontSize: 12 }}>{c.top.slice(0, 2).map((t) => nice(t.name)).join(" · ")}</span>
                                    </span>
                                    <span className={s.amt}>{fmt(c.amount)}</span>
                                </div>
                            ))}
                        </Card>
                        <Card title="איך נגמרו החודשים">
                            <MonthBars history={m.history} />
                        </Card>
                    </More>
                    <More label="עסקאות החודש ועריכה">
                        <MonthTransactions from={new Date(m.today.getFullYear(), m.today.getMonth(), 1)} to={m.today} />
                    </More>
                </>
            );
        }}
    </Shell>
);

/* ================= תקציב ================= */
export const PlanScreen: React.FC = () => (
    <Shell>
        {(m, go) => {
            const limit = m.lines.reduce((a, l) => a + l.limit, 0);
            const spent = m.lines.reduce((a, l) => a + Math.min(l.spent, l.limit * 10), 0);
            const left = limit - spent;
            const pct = (m.cf.dayOfMonth / m.cf.daysInMonth) * 100;
            const room = m.lines.filter((l) => l.limit > l.spent).sort((a, b) => (b.limit - b.spent) - (a.limit - a.spent)).slice(0, 3);
            const over = m.lines.filter((l) => l.spent > l.limit);
            return (
                <>
                    <Hero label="נשאר בתקציב החודש" value={fmt(left)} color={left < 0 ? C.out : undefined}
                        line={`הוצאת ${fmt(spent)} מתוך ${fmt(limit)}. ${daysLeftText(m)}.`} />
                    {over.map((l) => <Line key={l.category} dot={C.amb} text={`${catLabel(l.category)}: מעל ב־${fmt(l.spent - l.limit)}`} right={`${fmt(l.spent)} / ${fmt(l.limit)}`} rightColor={C.amb} />)}
                    {room.map((l) => <Line key={l.category} dot={C.in} text={`${catLabel(l.category)}: נשארו`} right={fmt(l.limit - l.spent)} />)}
                    {m.proposedBudgets && (
                        <div className={s.note}>
                            חלק מהתקציבים הם הצעה שלי לפי החודשים הקודמים, כי עוד לא הגדרת אותם.{" "}
                            <button type="button" className={s.btn} style={{ marginTop: 8, display: "block" }} onClick={() => go("budget")}>להגדיר תקציבים</button>
                        </div>
                    )}
                    <More label="כל הקטגוריות">
                        <Card title="משתנות" aside="הקו מסמן איפה צריך להיות היום">
                            {m.lines.map((l) => {
                                const p = (l.spent / Math.max(l.limit, 1)) * 100;
                                const col = l.spent > l.limit ? C.amb : p > pct ? C.ink : C.c2;
                                return (
                                    <div key={l.category} style={{ display: "flex", flexDirection: "column", gap: 8, padding: "12px 0", borderTop: "1px solid var(--m-s2)" }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                                            <span>{catLabel(l.category)}{l.proposed && <span className={s.sub} style={{ fontSize: 11 }}> · הצעה</span>}</span>
                                            <span className={s.amt}>{fmt(l.spent)} <span className={s.muted} style={{ fontWeight: 500 }}>/ {fmt(l.limit)}</span></span>
                                        </div>
                                        <Bar pct={p} color={col} mark={pct} />
                                    </div>
                                );
                            })}
                        </Card>
                        <Card title="קבועים" aside={fmt(m.cf.fixedTotal)}>
                            <p className={s.sub} style={{ marginBottom: 10 }}>לא חלק מהתקציב, כי הם יורדים לבד. {fmt(m.cf.fixedWent)} כבר ירדו, {fmt(m.cf.fixedTotal - m.cf.fixedWent)} עוד צפויים.</p>
                            <Bar pct={(m.cf.fixedWent / Math.max(m.cf.fixedTotal, 1)) * 100} color={C.fix} />
                        </Card>
                    </More>
                </>
            );
        }}
    </Shell>
);

/* ================= קבועים ================= */
export const FixedScreen: React.FC = () => (
    <Shell>
        {(m) => {
            const still = m.cf.fixedTotal - m.cf.fixedWent;
            return (
                <>
                    <Hero label="יורד ממך כל חודש לבד" value={fmt(m.cf.fixedTotal)}
                        line={still > 0.5 ? `${fmt(still)} ₪ מזה עוד לא ירדו ב${MONTHS[m.cf.month]}.` : `כל הקבועים של ${MONTHS[m.cf.month]} כבר ירדו.`} />
                    <Card title="הבא בתור">
                        <EventRows list={m.upcoming.slice(0, 3)} today={m.today} />
                    </Card>
                    {m.low && <Line dot={m.low.value < 0 ? C.out : C.amb} text={`העו״ש יורד ל־${fmt(m.low.value)} ב־${dm(m.low.date)}`} right={m.low.value < 0 ? "מינוס" : "בסדר"} rightColor={m.low.value < 0 ? C.out : C.in} />}
                    <More label="תחזית 30 יום וכל הקבועים">
                        <Card title="העו״ש ב־30 הימים הקרובים">
                            <BalancePath days={m.days} bal={m.bal} low={m.low} high={m.high} />
                        </Card>
                        <Card title="מה יורד ומה נכנס" aside="30 יום">
                            <EventRows list={m.upcoming} today={m.today} />
                        </Card>
                        <Card title="קבועים החודש" aside={fmt(m.cf.fixedTotal)}>
                            {m.cf.fixed.map((f, i) => (
                                <div key={i} className={s.row}>
                                    <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
                                        <span>{nice(f.name)}</span>
                                        <span className={s.sub} style={{ fontSize: 12 }}>{dm(f.date)}</span>
                                        <OneTimeButton name={f.name} amount={f.amount} />
                                    </span>
                                    <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
                                        <span className={s.sub} style={{ color: f.expected ? undefined : C.in }}>{f.expected ? "צפוי" : "ירד"}</span>
                                        <span className={s.amt}>{f.amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                    </span>
                                </div>
                            ))}
                            <p className={s.sub} style={{ marginTop: 10 }}>חיובי האשראי לא נספרים כאן פעמיים: הקניות שלהם כבר בתזרים. סימון "חד־פעמי" מוציא חיוב מהקבועים ומהתחזית, ואפשר לבטל אותו.</p>
                        </Card>
                    </More>
                </>
            );
        }}
    </Shell>
);

/* ================= נכסים ================= */
export const AssetsScreen: React.FC = () => (
    <Shell>
        {(m, go) => {
            const banks = m.accounts.filter((a) => a.metadata?.is_bank && a.balance !== null && a.balance !== undefined);
            const total = banks.length ? banks.reduce((a, b) => a + (Number(b.balance) || 0), 0) : m.balance;
            const avg = m.history.reduce((a, h) => a + h.net, 0) / Math.max(m.history.length, 1);
            return (
                <>
                    <Hero label="בחשבונות הבנק" value={fmt(total)} color={total < 0 ? C.out : undefined}
                        line={`${banks.length || 1} ${banks.length === 1 ? "חשבון מחובר" : "חשבונות מחוברים"}. ${syncText(m.syncedAt)}`} />
                    {banks.map((b, i) => <Line key={i} dot={C.ink} text={b.nickname || b.vendor} right={fmt(Number(b.balance) || 0)} />)}
                    <Line dot={avg >= 0 ? C.in : C.out} text="בממוצע נשאר לך בצד בחודש" right={sgn(avg)} rightColor={avg >= 0 ? C.in : C.out} />
                    <More label="חודש אחרי חודש">
                        <Card title="כמה נשאר לך בצד כל חודש">
                            <p className={s.sub} style={{ marginBottom: 12 }}>חודש בפלוס הוא כסף שנשאר אצלך. החודש הנוכחי הוא צפי.</p>
                            <MonthBars history={m.history} />
                        </Card>
                        <div className={s.note}>
                            חיסכון והשקעות שלא מחוברים לשקל לא נספרים כאן.{" "}
                            <button type="button" className={s.btn} style={{ marginTop: 8, display: "block" }} onClick={() => go("accounts")}>לנהל חשבונות</button>
                        </div>
                    </More>
                </>
            );
        }}
    </Shell>
);

/* ================= התראות ================= */
const LEVEL: Record<string, string> = { warn: C.amb, error: C.out, info: C.mu };
export const AlertsScreen: React.FC = () => (
    <Shell>
        {(m, go) => (
            <>
                <Hero label={m.alerts.length ? "דברים לבדוק" : "הכל תקין"} value={String(m.alerts.length)} unit=""
                    line={m.alerts.length ? "כל השאר תקין." : "אין חריגות, חיובים חדשים או בעיות סנכרון."} />
                {m.alerts.map((a) => (
                    <div key={a.key} className={s.alert}>
                        <span className={s.alertTitle}><span className={s.dot} style={{ background: LEVEL[a.level] }} />{a.title}</span>
                        <span className={s.sub} style={{ fontSize: 15 }}>{a.body}</span>
                        {a.action && <button type="button" className={s.btn} onClick={() => go(a.action!.view)}>{a.action.label}</button>}
                    </div>
                ))}
                <More label="מה נבדק">
                    <Card>
                        <p className={s.sub}>חריגה מתקציב, חיוב קבוע חדש, עליית מחיר, קפיצה בקטגוריה, כרטיס שלא מחובר, כסף בלי קטגוריה, וסנכרון שלא רץ יותר מיום וחצי.</p>
                        <div className={s.row} style={{ marginTop: 8 }}><span>סנכרון אחרון</span><span className={s.sub}>{syncText(m.syncedAt) || "לא ידוע"}</span></div>
                        <button type="button" className={s.btn} style={{ marginTop: 8 }} onClick={() => go("sync")}>לפתוח את הסנכרון</button>
                    </Card>
                </More>
            </>
        )}
    </Shell>
);
