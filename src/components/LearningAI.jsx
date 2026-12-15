// Step 119: "Ask Claude" by copy and paste. One window in three steps:
//   1 Copy the request (and open claude.ai), 2 paste Claude's answer, 3 review the drafts and save the ones you keep.
// Nothing is sent anywhere by the app; nothing is saved until you press the save button in step 3.
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "./Modal";
import {
  AI_LABELS,
  AI_HINTS,
  CLAUDE_URL,
  COUNTS,
  aiContext,
  toolsFor,
  buildPrompt,
  parseReply,
  textToBlocks,
  applyCards,
  applyQuestions,
  applyText,
} from "../lib/aiHelp";
import { Rich } from "./LearningLibrary";

const STEPS = ["Copy request", "Paste answer", "Review"];
const TYPE_TAGS = {
  basic: "BAS",
  cloze: "CLZ",
  mcq: "MCQ",
  tf: "T/F",
  short: "SHORT",
};
const LEVELS = { easy: "Easy", med: "Medium", hard: "Hard" };

/** The gold "✦ Ask Claude" button. With one tool it opens the window; with several, a short menu first. */
export function AskClaude({ tools, onPick, label = "Ask Claude" }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (!box.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  if (tools.length === 1) {
    return (
      <button
        type="button"
        className="lc-btn lc-ai-btn"
        onClick={() => onPick(tools[0])}
        data-testid="learning-ask-claude"
      >
        ✦ {label}
      </button>
    );
  }
  return (
    <div className="lc-ai-menu-wrap" ref={box}>
      <button
        type="button"
        className="lc-btn lc-ai-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        data-testid="learning-ask-claude"
      >
        ✦ {label} ▾
      </button>
      {open && (
        <div className="lc-ai-menu" role="menu">
          {tools.map((t) => (
            <button
              key={t}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onPick(t);
              }}
            >
              <b>{AI_LABELS[t]}</b>
              <span>{AI_HINTS[t]}</span>
            </button>
          ))}
          <p className="lc-ai-menu-foot">
            Free with your claude.ai account: you copy, paste and check.
          </p>
        </div>
      )}
    </div>
  );
}

function copyText(text, area) {
  const fallback = () => {
    area?.focus();
    area?.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    }
  };
  try {
    if (navigator.clipboard?.writeText)
      return navigator.clipboard.writeText(text).then(() => true, fallback);
  } catch {
    // fall through
  }
  return Promise.resolve(fallback());
}

function StepBar({ step }) {
  return (
    <ol className="lc-ai-steps" aria-label="Steps">
      {STEPS.map((s, i) => (
        <li
          key={s}
          className={i === step ? "is-on" : i < step ? "is-done" : ""}
          aria-current={i === step ? "step" : undefined}
        >
          <span>{i < step ? "✓" : i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}

function CardDraft({ c, on, toggle, set }) {
  return (
    <li
      className={`lc-ai-item ${on ? "" : "is-off"}`}
      data-testid="learning-ai-item"
    >
      <input
        type="checkbox"
        checked={on}
        onChange={toggle}
        aria-label={`Keep: ${c.front}`}
      />
      <span className="lc-tag">{TYPE_TAGS[c.type]}</span>
      <div className="lc-ai-fields">
        <textarea
          rows={c.type === "cloze" ? 2 : 1}
          value={c.front}
          onChange={(e) => set({ front: e.target.value })}
          aria-label={c.type === "cloze" ? "Text with blanks" : "Front"}
        />
        {(c.type === "basic" || c.back) && (
          <textarea
            rows={1}
            value={c.back}
            onChange={(e) => set({ back: e.target.value })}
            aria-label={c.type === "cloze" ? "Extra" : "Back"}
          />
        )}
      </div>
    </li>
  );
}

function QuestionDraft({ q, on, toggle }) {
  const answer =
    q.type === "mcq"
      ? q.choices[q.answer]
      : q.type === "tf"
        ? q.answer
          ? "True"
          : "False"
        : q.answer;
  return (
    <li
      className={`lc-ai-item ${on ? "" : "is-off"}`}
      data-testid="learning-ai-item"
    >
      <input
        type="checkbox"
        checked={on}
        onChange={toggle}
        aria-label={`Keep: ${q.prompt}`}
      />
      <span className="lc-tag">{TYPE_TAGS[q.type]}</span>
      <div className="lc-ai-q">
        <div>
          {q.prompt} <span className="lc-fa lc-xs">· {LEVELS[q.level]}</span>
        </div>
        {q.type === "mcq" && (
          <ol className="lc-ai-choices" type="A">
            {q.choices.map((c, i) => (
              <li key={i} className={i === q.answer ? "is-right" : ""}>
                {c}
              </li>
            ))}
          </ol>
        )}
        {q.type !== "mcq" && (
          <div className="lc-ai-ans">
            Answer: <b>{answer}</b>
          </div>
        )}
        {q.explanation && <div className="lc-fa lc-xs">{q.explanation}</div>}
      </div>
    </li>
  );
}

function Preview({ text }) {
  const blocks = useMemo(() => textToBlocks(text), [text]);
  return (
    <div className="lc-ai-preview" data-testid="learning-ai-preview">
      {blocks.map((b) =>
        b.type === "h2" ? (
          <h3 key={b.id}>{b.text}</h3>
        ) : b.type === "h3" ? (
          <h4 key={b.id}>{b.text}</h4>
        ) : b.type === "def" ? (
          <p key={b.id} className="lc-ai-def">
            <b>{b.term}</b> — <Rich text={b.text} />
          </p>
        ) : b.type === "quote" ? (
          <blockquote key={b.id}>{b.text}</blockquote>
        ) : (
          <p key={b.id}>
            <Rich text={b.text} />
          </p>
        ),
      )}
    </div>
  );
}

/**
 * The window. `src` is { kind: 'note' | 'topic' | 'result', id }. `onSavedNote(id, appended)` runs after an
 * explanation or guide is saved; `openCards` / `openExams` / `openNote` jump to what was made.
 */
export function AiHelpWindow({
  l,
  src,
  tool: firstTool,
  onClose,
  act,
  onSavedNote,
  openCards,
  openExams,
}) {
  const ctx = useMemo(() => aiContext(l, src), [l, src]);
  const tools = toolsFor(ctx);
  const [tool, setTool] = useState(
    tools.includes(firstTool) ? firstTool : tools[0],
  );
  const [step, setStep] = useState(0);
  const [count, setCount] = useState(10);
  const [ask, setAsk] = useState("");
  const [copied, setCopied] = useState(false);
  const [showReq, setShowReq] = useState(false);
  const [reply, setReply] = useState("");
  const [read, setRead] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [keep, setKeep] = useState([]);
  const [where, setWhere] = useState(
    src.kind === "note" && tool === "explain" ? "append" : "new",
  );
  const [done, setDone] = useState(null);
  const area = useRef(null);
  if (!ctx) return null;
  const prompt = buildPrompt(ctx, tool, { count, ask });
  const isText = tool === "explain" || tool === "guide";

  const pickTool = (t) => {
    setTool(t);
    setCopied(false);
    setRead(null);
    setReply("");
    setWhere(src.kind === "note" && t === "explain" ? "append" : "new");
  };
  const copy = () =>
    copyText(prompt, area.current).then((ok) =>
      setCopied(ok ? "yes" : "select"),
    );
  const readReply = () => {
    const r = parseReply(tool, reply);
    setRead(r);
    if (r.error) return;
    setDrafts(r.items);
    setKeep(r.items.map(() => true));
    setStep(2);
  };
  const kept = drafts.filter((_, i) => keep[i]);
  const save = () => {
    if (tool === "cards") {
      const r = applyCards(l, ctx, kept, new Date());
      act((x) =>
        x === l ? r.learning : applyCards(x, ctx, kept, new Date()).learning,
      );
      setDone({
        text: `Added ${r.count} card${r.count === 1 ? "" : "s"}${r.count > kept.length ? ` (cloze blanks make one card each)` : ""}.`,
        open: () => openCards(),
        openLabel: "Open flashcards",
      });
    } else if (tool === "questions") {
      const r = applyQuestions(l, ctx, kept, new Date());
      act((x) =>
        x === l
          ? r.learning
          : applyQuestions(x, ctx, kept, new Date()).learning,
      );
      setDone({
        text: `Added ${r.count} question${r.count === 1 ? "" : "s"} to your question bank.`,
        open: () => openExams("bank"),
        openLabel: "Open question bank",
      });
    } else {
      const r = applyText(
        l,
        ctx,
        { tool, text: read.text, where, ask },
        new Date(),
      );
      act((x) =>
        x === l
          ? r.learning
          : applyText(x, ctx, { tool, text: read.text, where, ask }, new Date())
              .learning,
      );
      onSavedNote(r.noteId, where === "append");
      onClose();
      return;
    }
    setStep(3);
  };

  return (
    <Modal
      title={`✦ Ask Claude — ${AI_LABELS[tool]}`}
      onClose={onClose}
      width={640}
    >
      <div className="lc-ai" data-testid="learning-ai">
        <StepBar step={Math.min(step, 2)} />
        <p className="lc-ai-from">
          <span className="lc-lab">From</span> {ctx.title}
          <span className="lc-fa"> · {ctx.where}</span>
        </p>

        {step === 0 && (
          <div className="lc-ai-body">
            {tools.length > 1 && (
              <div
                className="lc-seg lc-ai-tools"
                role="radiogroup"
                aria-label="What Claude should make"
              >
                {tools.map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={t === tool}
                    className={t === tool ? "is-on" : ""}
                    onClick={() => pickTool(t)}
                  >
                    {AI_LABELS[t]}
                  </button>
                ))}
              </div>
            )}
            {ctx.empty ? (
              <p className="lc-ai-warn">
                {src.kind === "result"
                  ? "You got every question right — nothing to explain."
                  : "There’s nothing written here yet. Add some notes first, then ask Claude."}
              </p>
            ) : (
              <>
                {(tool === "cards" || tool === "questions") && (
                  <label className="field lc-ai-count">
                    <span className="field-label">About how many</span>
                    <select
                      value={count}
                      onChange={(e) => setCount(Number(e.target.value))}
                      aria-label="How many"
                    >
                      {COUNTS.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {tool === "explain" && src.kind !== "result" && (
                  <label className="field">
                    <span className="field-label">
                      What to explain (optional)
                    </span>
                    <input
                      type="text"
                      value={ask}
                      onChange={(e) => setAsk(e.target.value)}
                      placeholder={`Leave blank to explain “${ctx.topicName ?? ctx.title}”`}
                      aria-label="What to explain"
                    />
                  </label>
                )}
                <ol className="lc-ai-how">
                  <li>
                    Press <b>Copy request</b>. It holds{" "}
                    {src.kind === "result"
                      ? "the questions you missed"
                      : "your notes"}{" "}
                    ({ctx.text.length.toLocaleString()} characters) and what to
                    make.
                  </li>
                  <li>
                    Open <b>claude.ai</b>, start a new chat, paste it and send.
                  </li>
                  <li>Copy Claude’s whole answer and come back for step 2.</li>
                </ol>
                <div className="lc-ai-row">
                  <button
                    type="button"
                    className="lc-btn lc-btn-p"
                    onClick={copy}
                  >
                    {copied === "yes" ? "✓ Copied" : "Copy request"}
                  </button>
                  <a
                    className="lc-btn"
                    href={CLAUDE_URL}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open claude.ai ↗
                  </a>
                  <button
                    type="button"
                    className="lc-link lc-ai-see"
                    onClick={() => setShowReq(!showReq)}
                    aria-expanded={showReq}
                  >
                    {showReq ? "Hide the request" : "See the request"}
                  </button>
                </div>
                {copied === "select" && (
                  <p className="lc-fa lc-xs">
                    Your browser blocked copying — the request is selected
                    below; press Ctrl+C (or long-press → Copy).
                  </p>
                )}
                <textarea
                  ref={area}
                  className={`lc-ai-req ${showReq || copied === "select" ? "" : "is-hidden"}`}
                  readOnly
                  value={prompt}
                  rows={8}
                  aria-label="Request for Claude"
                  data-testid="learning-ai-request"
                />
              </>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="button button-ghost"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button-primary"
                disabled={ctx.empty}
                onClick={() => setStep(1)}
              >
                Next: paste answer →
              </button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="lc-ai-body">
            <label className="field">
              <span className="field-label">Claude’s answer</span>
              <textarea
                rows={10}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder={
                  isText
                    ? "Paste Claude’s whole answer here"
                    : "Paste Claude’s whole answer here, including the ```json block"
                }
                aria-label="Claude’s answer"
                autoFocus
              />
            </label>
            {read?.error && (
              <p className="lc-ai-warn" role="alert">
                {read.error}
              </p>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="button button-ghost"
                onClick={() => setStep(0)}
              >
                ← Back
              </button>
              <button
                type="button"
                className="button button-primary"
                disabled={!reply.trim()}
                onClick={readReply}
              >
                Read answer →
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="lc-ai-body">
            {!isText && (
              <p className="lc-ai-sum">
                ✓ Read {drafts.length} {tool === "cards" ? "card" : "question"}
                {drafts.length === 1 ? "" : "s"}
                {read.skipped > 0 &&
                  ` · ${read.skipped} couldn’t be read and were left out`}
                . Untick any you don’t want
                {tool === "cards" ? "; you can fix the wording here" : ""}.
              </p>
            )}
            {read.warnings.length > 0 && (
              <div className="lc-ai-warn" data-testid="learning-ai-warnings">
                <b>Claude flagged:</b>
                <ul>
                  {read.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
            {tool === "cards" && (
              <ul className="lc-ai-list">
                {drafts.map((c, i) => (
                  <CardDraft
                    key={i}
                    c={c}
                    on={keep[i]}
                    toggle={() =>
                      setKeep(keep.map((k, j) => (j === i ? !k : k)))
                    }
                    set={(p) =>
                      setDrafts(
                        drafts.map((d, j) => (j === i ? { ...d, ...p } : d)),
                      )
                    }
                  />
                ))}
              </ul>
            )}
            {tool === "questions" && (
              <ul className="lc-ai-list">
                {drafts.map((q, i) => (
                  <QuestionDraft
                    key={i}
                    q={q}
                    on={keep[i]}
                    toggle={() =>
                      setKeep(keep.map((k, j) => (j === i ? !k : k)))
                    }
                  />
                ))}
              </ul>
            )}
            {isText && (
              <>
                <Preview text={read.text} />
                <div
                  className="lc-seg lc-ai-where"
                  role="radiogroup"
                  aria-label="Save to"
                >
                  {[
                    ...(ctx.noteId ? [["append", "Add to this note"]] : []),
                    ["new", "New note"],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={where === id}
                      className={where === id ? "is-on" : ""}
                      onClick={() => setWhere(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </>
            )}
            <p className="lc-fa lc-xs lc-ai-caution">
              Drafted by Claude from your notes. Check facts against your
              sources{ctx.med ? " — this isn’t medical advice" : ""}.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-ghost"
                onClick={() => setStep(1)}
              >
                ← Back
              </button>
              <button
                type="button"
                className="button button-primary"
                disabled={!isText && !kept.length}
                onClick={save}
              >
                {tool === "cards"
                  ? `Add ${kept.length} card${kept.length === 1 ? "" : "s"}`
                  : tool === "questions"
                    ? `Add ${kept.length} question${kept.length === 1 ? "" : "s"}`
                    : "Save"}
              </button>
            </div>
          </div>
        )}

        {step === 3 && done && (
          <div className="lc-ai-body" data-testid="learning-ai-done">
            <p className="lc-ai-sum">✓ {done.text}</p>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-ghost"
                onClick={onClose}
              >
                Close
              </button>
              <button
                type="button"
                className="button"
                onClick={() => {
                  onClose();
                  done.open();
                }}
              >
                {done.openLabel}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
