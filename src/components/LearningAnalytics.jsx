// The Learning & Education Center, Stage 5b (Step 118): study analytics, "attention first" (design AN2).
// Step 152: these charts now sit folded at the bottom of Progress (LearningProgress.jsx).
import { Panel } from "./LearningParts";
import { formatMinutes } from "../lib/learning";
import { PASS_MARK } from "../lib/exams";
import {
  RANGES,
  monthLabel,
  monthsBack,
  timeByMonth,
  memoryAndScores,
  monthFigures,
  topSubjects,
} from "../lib/analytics";

const hours = (m) =>
  m >= 600
    ? `${Math.round(m / 60)}h`
    : m >= 60
      ? `${Math.round(m / 6) / 10}h`
      : `${Math.round(m)}m`;
const ICONS = { weak: "!", overdue: "!", course: "◷", idle: "◷", memory: "↓" };

function RangeSwitch({ range, setRange }) {
  return (
    <div className="lc-seg lc-an-range" role="group" aria-label="Range">
      {RANGES.map((n) => (
        <button
          key={n}
          type="button"
          className={range === n ? "is-on" : ""}
          aria-pressed={range === n}
          onClick={() => setRange(n)}
        >
          {n} mo
        </button>
      ))}
    </div>
  );
}

export function AttentionList({ items, onAction, limit }) {
  if (!items.length)
    return (
      <p className="lc-an-none">
        Nothing needs attention — no weak topics, overdue cards, idle subjects
        or slipping courses.
      </p>
    );
  return (
    <ul className="lc-an-att" data-testid="learning-attention">
      {items.slice(0, limit ?? items.length).map((a) => (
        <li
          key={a.id}
          className={`is-${a.level}`}
          data-testid="learning-attention-item"
        >
          <span className="lc-an-ic" aria-hidden="true">
            {ICONS[a.kind]}
          </span>
          <div className="lc-an-tx">
            <b>{a.title}</b>
            <span>{a.why}</span>
          </div>
          <button
            type="button"
            className="lc-btn"
            onClick={() => onAction(a.target)}
            aria-label={`${a.action}: ${a.title}`}
          >
            {a.action}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Stacked monthly bars of study time, by subject. */
export function TimeChart({ data }) {
  const W = 320;
  const H = 160;
  const L0 = 30;
  const top = Math.max(60, ...data.totals);
  const step = top > 1800 ? 600 : top > 600 ? 300 : 60; // gridlines every 10h, 5h or 1h
  const max = Math.ceil(top / step) * step;
  const y = (m) => 12 + (1 - m / max) * (H - 12);
  const n = data.months.length;
  const slot = (W - L0) / n;
  const bw = Math.min(36, slot * 0.62);
  const ticks = [0, max / 2, max];
  return (
    <svg
      className="lc-chart"
      viewBox={`0 0 ${W} ${H + 18}`}
      role="img"
      aria-label="Study time by subject per month"
      data-testid="learning-time-chart"
    >
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={L0}
            x2={W}
            y1={y(t)}
            y2={y(t)}
            className={t ? "lc-grid" : "lc-axis"}
          />
          <text x="0" y={y(t) + 3} className="lc-ax-t">
            {Math.round(t / 60)}h
          </text>
        </g>
      ))}
      {data.months.map((m, i) => {
        const x = L0 + i * slot + (slot - bw) / 2;
        let acc = 0;
        return (
          <g key={m}>
            {data.series.map((s) => {
              const v = s.values[i];
              if (!v) return null;
              const y1 = y(acc + v);
              const h = y(acc) - y1;
              acc += v;
              return (
                <rect
                  key={s.id}
                  x={x}
                  y={y1}
                  width={bw}
                  height={Math.max(0.5, h)}
                  fill={s.color}
                  opacity={s.shade ? 1 - s.shade : 1}
                >
                  <title>{`${s.name} · ${monthLabel(m)}: ${formatMinutes(v)}`}</title>
                </rect>
              );
            })}
            {data.totals[i] > 0 && (
              <text
                x={x + bw / 2}
                y={y(data.totals[i]) - 4}
                textAnchor="middle"
                className="lc-ax-t lc-an-tot"
              >
                {hours(data.totals[i])}
              </text>
            )}
            <text
              x={x + bw / 2}
              y={H + 14}
              textAnchor="middle"
              className="lc-ax-t"
            >
              {monthLabel(m)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Legend({ series }) {
  return (
    <div className="lc-an-leg">
      {series.map((s) => (
        <span key={s.id}>
          <i
            style={{ background: s.color, opacity: s.shade ? 1 - s.shade : 1 }}
          />
          {s.name}
        </span>
      ))}
    </div>
  );
}

/** Monthly flashcard memory as a line, exam scores as diamonds, and the pass mark. */
export function MemoryChart({ data }) {
  const W = 320;
  const H = 140;
  const L0 = 30;
  const vals = [
    ...data.memory.filter((v) => v != null),
    ...data.exams.map((e) => e.score),
    PASS_MARK,
  ];
  const lo = Math.max(0, Math.floor((Math.min(...vals) - 5) / 10) * 10);
  const y = (p) => 8 + ((100 - p) / (100 - lo)) * (H - 16);
  const n = data.months.length;
  const slot = (W - L0) / n;
  const cx = (i) => L0 + slot * (i + 0.5);
  const ex = (e) => L0 + slot * (e.month + (e.day - 0.5) / 31);
  // The line breaks over months with no reviews.
  const runs = [];
  data.memory.forEach((v, i) => {
    if (v == null) return;
    if (i && data.memory[i - 1] != null)
      runs[runs.length - 1].push([cx(i), y(v)]);
    else runs.push([[cx(i), y(v)]]);
  });
  const ticks = [100, Math.round((100 + lo) / 2 / 10) * 10, lo];
  return (
    <svg
      className="lc-chart"
      viewBox={`0 0 ${W} ${H + 18}`}
      role="img"
      aria-label="Flashcard memory and exam scores by month"
      data-testid="learning-memory-chart"
    >
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={L0}
            x2={W}
            y1={y(t)}
            y2={y(t)}
            className={t === lo ? "lc-axis" : "lc-grid"}
          />
          <text x="0" y={y(t) + 3} className="lc-ax-t">
            {t}%
          </text>
        </g>
      ))}
      <line
        x1={L0}
        x2={W}
        y1={y(PASS_MARK)}
        y2={y(PASS_MARK)}
        className="lc-ex-pass"
      />
      <text x={W - 2} y={y(PASS_MARK) - 4} textAnchor="end" className="lc-ax-t">
        pass {PASS_MARK}%
      </text>
      {runs.map((r, k) => (
        <polyline
          key={k}
          points={r.map((p) => p.join(",")).join(" ")}
          className="lc-an-mem"
        />
      ))}
      {data.memory.map((v, i) =>
        v == null ? null : (
          <circle key={i} cx={cx(i)} cy={y(v)} r="3" className="lc-an-memdot">
            <title>{`${monthLabel(data.months[i])}: ${v}% memory (${data.reviews[i]} reviews)`}</title>
          </circle>
        ),
      )}
      {data.exams.map((e) => (
        <rect
          key={e.id}
          x={ex(e) - 4}
          y={y(e.score) - 4}
          width="8"
          height="8"
          transform={`rotate(45 ${ex(e)} ${y(e.score)})`}
          className={e.kind === "app" ? "lc-an-exam" : "lc-an-book"}
        >
          <title>{`${e.name} · ${monthLabel(e.date)} ${e.day}: ${e.score}%`}</title>
        </rect>
      ))}
      {data.months.map((m, i) => (
        <text
          key={m}
          x={cx(i)}
          y={H + 14}
          textAnchor="middle"
          className="lc-ax-t"
        >
          {monthLabel(m)}
        </text>
      ))}
    </svg>
  );
}

function MemoryLegend({ data }) {
  const none = !data.memory.some((v) => v != null) && !data.exams.length;
  return (
    <div className="lc-an-leg">
      {none ? (
        <span>No flashcard reviews or exams in this range yet.</span>
      ) : (
        <>
          <span>
            <i className="lc-an-k-mem" />
            Flashcard memory (share of reviews you got right)
          </span>
          <span>
            <i className="lc-an-k-ex" />
            Exam scores
          </span>
          {data.exams.some((e) => e.kind !== "app") && (
            <span>
              <i className="lc-an-k-book" />
              Book &amp; outside scores
            </span>
          )}
        </>
      )}
    </div>
  );
}

function Figures({ f }) {
  return (
    <div className="lc-an-figs" data-testid="learning-month-figures">
      <div>
        <b>{hours(f.minutes)}</b> studied
        <span>
          {f.change
            ? `${f.change > 0 ? "+" : "−"}${hours(Math.abs(f.change))} on last month`
            : "same as last month"}{" "}
          · {f.days} day{f.days === 1 ? "" : "s"} studied
        </span>
      </div>
      <div>
        <b>{f.memory == null ? "—" : `${f.memory}%`}</b> memory
        <span>
          {f.reviews} review{f.reviews === 1 ? "" : "s"} in 30 days ·{" "}
          {f.learned} card{f.learned === 1 ? "" : "s"} learned
        </span>
      </div>
      <div>
        <b>{f.examAvg == null ? "—" : `${f.examAvg}%`}</b> exam average
        <span>
          {f.exams
            ? `${f.exams} exam${f.exams === 1 ? "" : "s"} this month · best ${f.best}%`
            : "no exams this month"}
        </span>
      </div>
    </div>
  );
}

function TopList({ list, onOpen }) {
  if (!list.length)
    return <p className="lc-an-none">No study logged in this range.</p>;
  return (
    <ul className="lc-an-top" data-testid="learning-top-subjects">
      {list.map((s) => (
        <li key={s.id}>
          {s.id === "other" ? (
            <span>{s.name}</span>
          ) : (
            <button
              type="button"
              className="lc-link"
              onClick={() => onOpen(s.id)}
            >
              {s.name}
            </button>
          )}
          <b>{hours(s.total)}</b>
        </li>
      ))}
    </ul>
  );
}

const rangeText = (now, n) => {
  const m = monthsBack(now, n);
  return `${monthLabel(m[0])} ${m[0].slice(0, 4) === m[n - 1].slice(0, 4) ? "" : `${m[0].slice(0, 4)} `}– ${monthLabel(m[n - 1])} ${m[n - 1].slice(0, 4)}`;
};

/**
 * Step 152: the detailed charts, folded at the bottom of Progress: time by subject and memory & scores
 * over 3, 6 or 12 months, this month's figures and your top subjects.
 */
export function MoreCharts({ l, now, range, setRange, openSubject, narrow, extra }) {
  const time = timeByMonth(l, now, range);
  const mem = memoryAndScores(l, now, range);
  return (
    <div className="lc-prog-more">
      <div className="lc-prog-more-h">
        <span className="lc-fa">{rangeText(now, range)}</span>
        <RangeSwitch range={range} setRange={setRange} />
      </div>
      <div className={narrow ? "" : "lc-an-charts"}>
        <Panel title="Time by subject" right="hours per month" testId="learning-time">
          {time.series.length ? <TimeChart data={time} /> : <p className="lc-an-none">No study logged in this range.</p>}
          {time.series.length > 0 && <Legend series={time.series} />}
        </Panel>
        <Panel title="Memory and scores" right="by month" testId="learning-memory">
          <MemoryChart data={mem} />
          <MemoryLegend data={mem} />
        </Panel>
      </div>
      <div className={narrow ? "" : "lc-an-charts"}>
        <Panel title="This month">
          <Figures f={monthFigures(l, now)} />
        </Panel>
        <Panel title={`Top subjects · ${range} months`}>
          <TopList list={topSubjects(l, now, range)} onOpen={openSubject} />
        </Panel>
      </div>
      {extra}
    </div>
  );
}
