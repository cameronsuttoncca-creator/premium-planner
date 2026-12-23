// The Learning & Education Center, Stage 5c (Step 119): AI help by copy and paste.
// Nothing here talks to the internet. The app builds a request (a "prompt") from one note, one topic or one
// exam result; you paste it into claude.ai yourself, then paste Claude's answer back. The answer is read here
// and shown as drafts to review; nothing is saved until you choose to.
//   - Flashcards and exam questions come back as a small JSON block, read by parseReply().
//   - Explanations and study guides come back as plain text, turned into note blocks by textToBlocks().
// Only your own notes are put in a request, never textbook text, and only when you press Copy.
import { subjectOf, topicOf, categoryOf, topicCode } from "./learning";
import {
  noteOf,
  sourceOf,
  addNote,
  saveNote,
  newBlock,
} from "./learningLibrary";
import { addCards, clozeBlanks } from "./flashcards";
import { questionOf, saveQuestion, answerText, responseText } from "./exams";

export const AI_TOOLS = ["cards", "questions", "explain", "guide"];
export const AI_LABELS = {
  cards: "Flashcards",
  questions: "Exam questions",
  explain: "Explain a topic",
  guide: "Study guide",
};
export const AI_HINTS = {
  cards: "Cards to review before adding to the deck",
  questions: "Multiple choice, true/false and short answer",
  explain: "Claude explains it at your level; save it into a note",
  guide: "A one-page summary with key terms, as a new note",
};
export const CLAUDE_URL = "https://claude.ai/new";
export const COUNTS = [5, 10, 15, 20];
export const MAX_CHARS = 60000; // about 10,000 words: plenty for a note or topic, and well inside a chat message

// ---------- What goes into a request ----------

const clean = (s) =>
  String(s ?? "")
    .replace(/\s+\n/g, "\n")
    .trim();

/** A note as plain text, headings and definitions kept. */
export function noteText(n) {
  const out = [];
  for (const b of n.blocks ?? []) {
    const t = clean(b.text);
    if (b.type === "h2" && t) out.push(`## ${t}`);
    else if (b.type === "h3" && t) out.push(`### ${t}`);
    else if (b.type === "def" && (b.term || t))
      out.push(
        `Definition — ${clean(b.term)}: ${t}${b.page ? ` (p. ${b.page})` : ""}`,
      );
    else if (b.type === "key" && t) out.push(`Key point: ${t}`);
    else if (b.type === "quote" && t) out.push(`> ${t}`);
    else if (b.type === "table" && b.rows?.length)
      out.push(
        b.rows.map((r) => r.map((c) => clean(c)).join(" | ")).join("\n"),
      );
    else if (t) out.push(t);
  }
  if (n.layout === "cornell") {
    const cues = (n.cues ?? []).map((c) => clean(c.text)).filter(Boolean);
    if (cues.length)
      out.push(`Cue questions:\n${cues.map((c) => `- ${c}`).join("\n")}`);
    if (clean(n.summary)) out.push(`Summary: ${clean(n.summary)}`);
  }
  return out.join("\n\n");
}

const isMed = (l, subjectId) => {
  const code = categoryOf(l, subjectOf(l, subjectId)?.categoryId)?.code;
  return code === "MED" || code === "SCI";
};

/**
 * What a request is about: { kind, id, title, where, subjectId, topicId, noteId, sourceId, text, med, empty }.
 * `src` is { kind: 'note' | 'topic' | 'result', id }.
 */
export function aiContext(l, src) {
  if (src.kind === "note") {
    const n = noteOf(l, src.id);
    if (!n) return null;
    const s = sourceOf(l, n.sourceId);
    const t = topicOf(l, n.topicId);
    const text = noteText(n);
    return {
      ...src,
      title: n.title,
      where: [
        subjectOf(l, n.subjectId)?.name,
        t ? `${topicCode(l, t)} ${t.name}` : null,
      ]
        .filter(Boolean)
        .join(" › "),
      from: s ? `${s.title}${n.pages ? `, pp. ${n.pages}` : ""}` : "",
      subjectId: n.subjectId,
      topicId: n.topicId,
      noteId: n.id,
      sourceId: n.sourceId,
      text,
      med: isMed(l, n.subjectId),
      empty: !text.trim(),
    };
  }
  if (src.kind === "topic") {
    const t = topicOf(l, src.id);
    if (!t) return null;
    const ids = new Set([
      t.id,
      ...l.topics.filter((x) => x.parentId === t.id).map((x) => x.id),
    ]);
    const parts = [];
    if (clean(t.summary)) parts.push(`Topic summary: ${clean(t.summary)}`);
    const objs = (t.objectives ?? []).map((o) => clean(o.text)).filter(Boolean);
    if (objs.length)
      parts.push(
        `Learning objectives:\n${objs.map((o) => `- ${o}`).join("\n")}`,
      );
    if (clean(t.notes)) parts.push(`Topic notes:\n${clean(t.notes)}`);
    for (const n of (l.notes ?? []).filter((x) => ids.has(x.topicId))) {
      const body = noteText(n);
      if (body.trim()) parts.push(`### Note: ${n.title}\n${body}`);
    }
    const text = parts.join("\n\n");
    return {
      ...src,
      title: `${topicCode(l, t)} ${t.name}`,
      where: `${subjectOf(l, t.subjectId)?.name ?? ""} › ${topicCode(l, t)} ${t.name}`,
      from: "",
      subjectId: t.subjectId,
      topicId: t.id,
      noteId: null,
      sourceId: null,
      text,
      med: isMed(l, t.subjectId),
      empty: !text.trim(),
      topicName: t.name,
    };
  }
  if (src.kind === "result") {
    const r = (l.results ?? []).find((x) => x.id === src.id);
    if (!r) return null;
    const missed = r.items
      .filter((it) => !it.correct)
      .map((it) => [it, questionOf(l, it.questionId)])
      .filter(([, q]) => q);
    const text = missed
      .map(([it, q], i) => {
        const lines = [`Question ${i + 1}: ${q.prompt}`];
        if (q.type === "mcq") lines.push(`Choices: ${q.choices.join(" / ")}`);
        lines.push(
          `My answer: ${responseText(q, it.response)}`,
          `Correct answer: ${answerText(q)}`,
        );
        if (q.explanation) lines.push(`Explanation I have: ${q.explanation}`);
        const t = topicOf(l, q.topicId);
        if (t) lines.push(`Topic: ${t.name}`);
        return lines.join("\n");
      })
      .join("\n\n");
    // The subject most of the missed questions belong to; a saved explanation goes there.
    const count = new Map();
    for (const [, q] of missed)
      count.set(q.subjectId, (count.get(q.subjectId) ?? 0) + 1);
    const subjectId =
      [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    return {
      ...src,
      title: `${r.name} — what I got wrong`,
      short: `${r.name} mistakes`,
      where: `${r.name} · ${missed.length} missed`,
      from: "",
      subjectId,
      topicId: null,
      noteId: null,
      sourceId: null,
      text,
      med: isMed(l, subjectId),
      empty: !missed.length,
    };
  }
  return null;
}

/** Which tools make sense for a context. Exam results only get an explanation. */
export const toolsFor = (ctx) =>
  ctx?.kind === "result" ? ["explain"] : AI_TOOLS;

// ---------- The request ----------

const CARD_FORMAT = `\`\`\`json
{"cards": [
  {"type": "basic", "front": "question", "back": "answer"},
  {"type": "cloze", "text": "A sentence with {{the hidden part}} in double braces."}
],
 "warnings": ["anything in my notes that looks wrong or unclear"]}
\`\`\``;

const QUESTION_FORMAT = `\`\`\`json
{"questions": [
  {"type": "mcq", "level": "easy", "prompt": "…", "choices": ["…", "…", "…", "…"], "answer": 1, "explanation": "…"},
  {"type": "tf", "level": "medium", "prompt": "A statement.", "answer": false, "explanation": "…"},
  {"type": "short", "level": "hard", "prompt": "…", "answer": "a model answer", "explanation": "…"}
],
 "warnings": ["anything in my notes that looks wrong or unclear"]}
\`\`\`
("answer" for multiple choice is the number of the right choice, counting from 0.)`;

/** The text to paste into claude.ai. `opts`: { count, ask } — ask is what to explain. */
export function buildPrompt(ctx, tool, opts = {}) {
  const count = opts.count ?? 10;
  const med = ctx.med
    ? "\nThis is for study only. Be accurate, and say where sources commonly disagree. Do not give medical advice."
    : "";
  const header = [
    `Subject: ${ctx.where}`,
    ctx.from ? `Source: ${ctx.from}` : null,
  ]
    .filter(Boolean)
    .join("\n");
  const body =
    ctx.text.length > MAX_CHARS
      ? `${ctx.text.slice(0, MAX_CHARS)}\n[…cut here to keep the message short]`
      : ctx.text;
  const material =
    ctx.kind === "result"
      ? "The questions I got wrong"
      : ctx.kind === "topic"
        ? "My notes on this topic"
        : "My notes";
  let task;
  if (tool === "cards") {
    task = `You are helping me study. Make about ${count} flashcards from my notes below — a mix of basic question/answer cards and cloze (fill-in-the-blank) cards. Use only facts that are in my notes; keep each card to one fact. If something in my notes looks wrong, don't copy it into a card; mention it in "warnings".

Reply with ONLY a JSON code block in exactly this shape:
${CARD_FORMAT}`;
  } else if (tool === "questions") {
    task = `You are helping me study. Write about ${count} exam questions from my notes below: a mix of multiple choice (4 choices), true/false and short answer, at easy, medium and hard levels, each with a one- or two-sentence explanation. Use only facts that are in my notes. If something in my notes looks wrong, don't use it; mention it in "warnings".

Reply with ONLY a JSON code block in exactly this shape:
${QUESTION_FORMAT}`;
  } else if (tool === "explain") {
    const what = clean(opts.ask);
    task =
      ctx.kind === "result"
        ? `You are helping me study. Below are exam questions I got wrong, with my answer and the correct one. For each, explain briefly why the correct answer is right and where my thinking likely went wrong. Then give me 2–3 tips for remembering these. Write in plain language with short paragraphs and **bold** key terms; use "## " for headings. No tables.`
        : `You are helping me study. Using my notes below as context, explain ${what ? `this: "${what}"` : `the topic "${ctx.topicName ?? ctx.title}"`} at the level of my notes, in plain language. Start with a two-sentence answer, then explain in more depth, then give one example or memory tip. Use "## " for headings, short paragraphs and **bold** key terms. No tables. If my notes look wrong about something, say so.`;
  } else {
    task = `You are helping me study. Turn my notes below into a one-page study guide: a "## Summary" (5–8 sentences), "## Key terms" (one per line as "Term: definition"), "## Key points" (bulleted with "- "), and "## Check yourself" (5 short questions with answers in brackets). Use only facts from my notes; if something looks wrong, add a "## Check these" section. Use **bold** for key terms; no tables.`;
  }
  return `${task}${med}\n\n${header}\n\n${material}:\n${body}`;
}

// ---------- Reading the answer ----------

/** Pull the JSON object out of a reply: a ```json block, any ``` block, or the outermost { … }. */
export function extractJson(text) {
  const s = String(text ?? "");
  const fences = [...s.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map(
    (m) => m[1],
  );
  const tries = [...fences];
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  // Step 194: a plain list, [ { … }, { … } ], without the usual wrapper.
  const [c, d] = [s.indexOf("["), s.lastIndexOf("]")];
  if (c >= 0 && d > c && (a < 0 || c < a)) tries.push(s.slice(c, d + 1));
  if (a >= 0 && b > a) tries.push(s.slice(a, b + 1));
  for (const t of tries) {
    for (const v of [t, t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'")]) {
      try {
        const o = JSON.parse(v);
        if (o && typeof o === "object") return o;
      } catch {
        // try the next one
      }
    }
  }
  return null;
}

const s = (v, max = 4000) =>
  typeof v === "string"
    ? v.trim().slice(0, max)
    : typeof v === "number"
      ? String(v)
      : "";
const LEVEL = { easy: "easy", medium: "med", med: "med", hard: "hard" };

function readCard(c) {
  if (!c || typeof c !== "object") return null;
  const type = String(c.type ?? "").toLowerCase();
  // Anki-style {{c1::word}} or {{c1::word::hint}} becomes {{word}}.
  const text = s(c.text || c.front).replace(
    /\{\{c\d+::(.*?)(?:::[^}]*)?\}\}/g,
    "{{$1}}",
  );
  if (type === "cloze" || (!c.back && clozeBlanks(text).length)) {
    return clozeBlanks(text).length
      ? { type: "cloze", front: text, back: s(c.back || c.extra) }
      : null;
  }
  const front = s(c.front || c.question);
  const back = s(c.back || c.answer);
  return front && back ? { type: "basic", front, back } : null;
}

function readQuestion(q) {
  if (!q || typeof q !== "object") return null;
  const type = {
    mcq: "mcq",
    multiple_choice: "mcq",
    tf: "tf",
    true_false: "tf",
    truefalse: "tf",
    short: "short",
    short_answer: "short",
  }[String(q.type ?? "").toLowerCase()];
  const prompt = s(q.prompt || q.question);
  if (!type || !prompt) return null;
  const out = {
    type,
    level: LEVEL[String(q.level ?? q.difficulty ?? "").toLowerCase()] ?? "med",
    prompt,
    explanation: s(q.explanation),
  };
  if (type === "mcq") {
    const choices = (Array.isArray(q.choices) ? q.choices : [])
      .map((x) => s(x, 600))
      .filter(Boolean)
      .slice(0, 8);
    let a = q.answer;
    // Step 194: the answer's own words first, so "2" among 1, 2, 3, 4 is the choice that says 2.
    const worded =
      typeof a === "string"
        ? choices.findIndex((x) => x.toLowerCase() === a.trim().toLowerCase())
        : -1;
    if (worded >= 0) a = worded;
    else if (typeof a === "string" && /^[A-Ha-h]$/.test(a.trim()))
      a = a.trim().toUpperCase().charCodeAt(0) - 65;
    else if (typeof a === "string" && /^\d+$/.test(a.trim())) a = Number(a);
    if (
      choices.length < 2 ||
      !Number.isInteger(a) ||
      a < 0 ||
      a >= choices.length
    )
      return null;
    return { ...out, choices, answer: a };
  }
  if (type === "tf") {
    const a =
      q.answer === true || String(q.answer).toLowerCase() === "true"
        ? true
        : q.answer === false || String(q.answer).toLowerCase() === "false"
          ? false
          : null;
    return a == null ? null : { ...out, answer: a };
  }
  const a = s(q.answer, 2000);
  return a ? { ...out, answer: a } : null;
}

/**
 * Read Claude's reply. Returns { items, warnings, text, error, skipped }:
 * cards / questions → items; explain / guide → text. error is a plain message when nothing usable was found.
 */
export function parseReply(tool, reply) {
  const raw = String(reply ?? "").trim();
  if (!raw)
    return {
      items: [],
      warnings: [],
      text: "",
      error: "Paste Claude’s answer first.",
      skipped: 0,
    };
  if (tool === "explain" || tool === "guide") {
    const m = raw.match(/^```(?:markdown|md)?\s*([\s\S]*?)```$/i);
    const text = (m ? m[1] : raw).trim();
    return { items: [], warnings: [], text, error: "", skipped: 0 };
  }
  const o = extractJson(raw);
  const list =
    o?.[tool === "cards" ? "cards" : "questions"] ??
    (Array.isArray(o) ? o : null);
  if (!Array.isArray(list)) {
    return {
      items: [],
      warnings: [],
      text: "",
      error:
        "Couldn’t find the list in that answer. Make sure you copied all of Claude’s reply, including the ```json block.",
      skipped: 0,
    };
  }
  const items = list
    .map(tool === "cards" ? readCard : readQuestion)
    .filter(Boolean)
    .slice(0, 60);
  const warnings = (Array.isArray(o.warnings) ? o.warnings : [])
    .map((w) => s(w, 600))
    .filter(Boolean)
    .slice(0, 10);
  return {
    items,
    warnings,
    text: "",
    error: items.length
      ? ""
      : "The answer had no cards or questions the app could read.",
    skipped: list.length - items.length,
  };
}

/** Plain text (## headings, - bullets, > quotes, "Term: definition" under Key terms) as note blocks. */
export function textToBlocks(text) {
  const blocks = [];
  let para = [];
  let section = "";
  const flush = () => {
    if (para.length)
      blocks.push({ ...newBlock("text"), text: para.join("\n") });
    para = [];
  };
  for (const line0 of String(text ?? "").split("\n")) {
    const line = line0.trimEnd();
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    if (h) {
      flush();
      section = h[2].toLowerCase();
      blocks.push({
        ...newBlock(h[1].length === 3 ? "h3" : "h2"),
        text: h[2].replace(/\*\*/g, ""),
      });
      continue;
    }
    const def =
      section.includes("key term") &&
      line.match(/^(?:[-*]\s+)?\**([^:*]{1,80})\**\s*[:—–-]\s+(.+)$/);
    if (def) {
      flush();
      blocks.push({
        ...newBlock("def"),
        term: def[1].trim(),
        text: def[2].trim(),
      });
      continue;
    }
    if (line.startsWith("> ")) {
      flush();
      blocks.push({ ...newBlock("quote"), text: line.slice(2) });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    para.push(line.replace(/^\* /, "- "));
  }
  flush();
  return blocks.length ? blocks : [{ ...newBlock("text"), text: "" }];
}

// ---------- Saving what you keep ----------

/** Add the cards you kept. Returns { learning, count }. */
export function applyCards(l, ctx, cards, now = new Date()) {
  const list = cards.map((c) => ({
    ...c,
    subjectId: ctx.subjectId,
    topicId: ctx.topicId,
    sourceId: ctx.sourceId,
    noteId: ctx.noteId,
    origin: `ai:${ctx.kind}:${ctx.id}`,
    tags: "claude",
  }));
  const res = addCards(l, list, now);
  return { learning: res.learning, count: res.ids.length };
}

/** Add the questions you kept to the bank. Returns { learning, count }. */
export function applyQuestions(l, ctx, qs, now = new Date()) {
  let next = l;
  let count = 0;
  for (const q of qs) {
    const r = saveQuestion(
      next,
      {
        ...q,
        subjectId: ctx.subjectId,
        topicId: ctx.topicId,
        sourceId: ctx.sourceId,
      },
      now,
    );
    if (r.id) {
      next = r.learning;
      count += 1;
    }
  }
  return { learning: next, count };
}

/**
 * Save an explanation or study guide. `where`: 'append' adds it to the end of the note it came from (under a
 * heading); 'new' makes a new note in the subject. Returns { learning, noteId }.
 */
export function applyText(
  l,
  ctx,
  { tool, text, where, ask = "" },
  now = new Date(),
) {
  const label =
    tool === "guide"
      ? "Study guide"
      : `Explained${clean(ask) ? `: ${clean(ask).slice(0, 80)}` : ""}`;
  const blocks = textToBlocks(text);
  const mark = {
    ...newBlock("key"),
    text: `From Claude (${now.toISOString().slice(0, 10)}) — check it against your sources.`,
  };
  if (where === "append" && ctx.noteId && noteOf(l, ctx.noteId)) {
    const n = noteOf(l, ctx.noteId);
    const kept = n.blocks.filter(
      (b) => b.type !== "text" || String(b.text ?? "").trim(),
    ); // drop empty text blocks
    const next = saveNote(
      l,
      n.id,
      {
        blocks: [...kept, { ...newBlock("h2"), text: label }, mark, ...blocks],
      },
      now,
    );
    return { learning: next, noteId: n.id };
  }
  const title =
    tool === "guide"
      ? `Study guide — ${ctx.topicName ?? ctx.title}`
      : clean(ask)
        ? clean(ask).slice(0, 120)
        : `Explained — ${ctx.short ?? ctx.title}`;
  const made = addNote(
    l,
    {
      subjectId: ctx.subjectId,
      topicId: ctx.topicId,
      sourceId: ctx.sourceId,
      title,
    },
    now,
  );
  if (!made.id) return { learning: l, noteId: null };
  return {
    learning: saveNote(
      made.learning,
      made.id,
      { blocks: [mark, ...blocks] },
      now,
    ),
    noteId: made.id,
  };
}
