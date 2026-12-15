import { describe, it, expect } from "vitest";
import { startingLearning, saveTopic } from "./learning";
import { addNote, saveNote, noteOf } from "./learningLibrary";
import { saveQuestion, startAttempt, patchItem, finishAttempt } from "./exams";
import {
  aiContext,
  toolsFor,
  buildPrompt,
  parseReply,
  extractJson,
  textToBlocks,
  applyCards,
  applyQuestions,
  applyText,
  noteText,
  MAX_CHARS,
} from "./aiHelp";

const NOW = new Date("2026-12-15T10:00:00");

function setup() {
  let l = startingLearning();
  const anat = l.subjects.find((s) => s.name === "Anatomy");
  const myth = l.subjects.find((s) => s.name === "Greek Mythology");
  let r = saveTopic(l, { subjectId: anat.id, name: "Test bones" }, NOW);
  l = r.learning;
  const bones = r.id;
  r = saveTopic(
    l,
    { subjectId: anat.id, name: "Test skull", parentId: bones },
    NOW,
  );
  l = r.learning;
  const skull = r.id;
  const made = addNote(
    l,
    { subjectId: anat.id, topicId: skull, title: "Test skull note" },
    NOW,
  );
  l = saveNote(
    made.learning,
    made.id,
    {
      blocks: [
        { type: "h2", text: "Test heading" },
        { type: "text", text: "Test ==highlight== text." },
        { type: "def", term: "Test term", text: "test meaning", page: "12" },
        {
          type: "table",
          rows: [
            ["A", "B"],
            ["1", "2"],
          ],
        },
      ],
    },
    NOW,
  );
  return { l, anat, myth, bones, skull, noteId: made.id };
}

describe("AI help (Step 119)", () => {
  it("turns a note into plain text, including Cornell cues and summary", () => {
    const { l, noteId } = setup();
    const t = noteText(noteOf(l, noteId));
    expect(t).toContain("## Test heading");
    expect(t).toContain("Definition — Test term: test meaning (p. 12)");
    expect(t).toContain("A | B\n1 | 2");
    const c = noteText({
      layout: "cornell",
      blocks: [],
      cues: [{ text: "Test cue?" }],
      summary: "Test sum.",
    });
    expect(c).toBe("Cue questions:\n- Test cue?\n\nSummary: Test sum.");
  });

  it("builds context for a note, a topic (with its subtopics) and an exam result", () => {
    const { l, anat, bones, noteId } = setup();
    const n = aiContext(l, { kind: "note", id: noteId });
    expect(n).toMatchObject({
      subjectId: anat.id,
      noteId,
      med: true,
      empty: false,
    });
    const t = aiContext(l, { kind: "topic", id: bones });
    expect(t.text).toContain("### Note: Test skull note"); // subtopic notes are included
    expect(t.noteId).toBeNull();
    expect(toolsFor(t)).toHaveLength(4);

    let x = saveQuestion(
      l,
      {
        subjectId: anat.id,
        topicId: bones,
        type: "tf",
        prompt: "Test TF?",
        answer: true,
        explanation: "Because test.",
      },
      NOW,
    );
    let m = startAttempt(
      x.learning,
      {
        name: "Test exam",
        questions: [x.learning.questions[0]],
        shuffle: false,
      },
      NOW,
    );
    m = patchItem(m, 0, { response: false });
    const done = finishAttempt(m, NOW);
    const r = aiContext(done.learning, { kind: "result", id: done.resultId });
    expect(r.text).toContain("My answer: False");
    expect(r.text).toContain("Correct answer: True");
    expect(r.subjectId).toBe(anat.id);
    expect(toolsFor(r)).toEqual(["explain"]);
    expect(aiContext(l, { kind: "note", id: "nope" })).toBeNull();
  });

  it("writes a request for each tool, with a caution for medicine and science only", () => {
    const { l, myth, noteId } = setup();
    const ctx = aiContext(l, { kind: "note", id: noteId });
    const cards = buildPrompt(ctx, "cards", { count: 5 });
    expect(cards).toContain("about 5 flashcards");
    expect(cards).toContain("ONLY a JSON code block");
    expect(cards).toContain("Do not give medical advice");
    expect(cards).toContain("Test term: test meaning");
    expect(buildPrompt(ctx, "questions")).toContain('"choices"');
    expect(buildPrompt(ctx, "explain", { ask: "why test" })).toContain(
      'this: "why test"',
    );
    expect(buildPrompt(ctx, "guide")).toContain("## Key terms");
    const made = addNote(l, { subjectId: myth.id, title: "Myth" }, NOW);
    const mctx = aiContext(
      saveNote(
        made.learning,
        made.id,
        { blocks: [{ type: "text", text: "Test myth." }] },
        NOW,
      ),
      { kind: "note", id: made.id },
    );
    expect(buildPrompt(mctx, "cards")).not.toContain("medical advice");
    const long = buildPrompt(
      { ...ctx, text: "x".repeat(MAX_CHARS + 50) },
      "guide",
    );
    expect(long).toContain("[…cut here");
  });

  it("reads cards from a reply, with or without the code fence, Anki cloze and smart quotes", () => {
    const reply = `Here you go:\n\`\`\`json\n{"cards":[{"type":"basic","front":"Test Q","back":"Test A"},{"type":"cloze","text":"Test {{c1::word::hint}} here"},{"type":"basic","front":"no back"}],"warnings":["Test warning"]}\n\`\`\``;
    const r = parseReply("cards", reply);
    expect(r.items).toEqual([
      { type: "basic", front: "Test Q", back: "Test A" },
      { type: "cloze", front: "Test {{word}} here", back: "" },
    ]);
    expect(r.warnings).toEqual(["Test warning"]);
    expect(r.skipped).toBe(1);
    expect(
      parseReply("cards", "{“cards”: [{“front”: “Q”, “back”: “A”}]}").items,
    ).toHaveLength(1);
    expect(parseReply("cards", "Sorry, no.").error).toMatch(/Couldn’t find/);
    expect(parseReply("cards", "").error).toMatch(/Paste/);
    expect(extractJson("text { not json")).toBeNull();
  });

  it("reads questions: answer as index, letter or text; true/false as text; levels", () => {
    const r = parseReply(
      "questions",
      JSON.stringify({
        questions: [
          {
            type: "mcq",
            level: "medium",
            prompt: "P1",
            choices: ["a", "b", "c"],
            answer: "B",
          },
          { type: "mcq", prompt: "P2", choices: ["a", "b"], answer: "a" },
          {
            type: "multiple_choice",
            prompt: "P3",
            choices: ["a", "b"],
            answer: 1,
          },
          { type: "tf", level: "hard", prompt: "P4", answer: "false" },
          { type: "short", prompt: "P5", answer: "model", explanation: "E" },
          { type: "mcq", prompt: "bad", choices: ["a"], answer: 0 },
          { type: "essay", prompt: "bad" },
        ],
      }),
    );
    expect(r.items.map((q) => [q.type, q.answer, q.level])).toEqual([
      ["mcq", 1, "med"],
      ["mcq", 0, "med"],
      ["mcq", 1, "med"],
      ["tf", false, "hard"],
      ["short", "model", "med"],
    ]);
    expect(r.skipped).toBe(2);
  });

  it("turns text into note blocks, with Key terms as definitions", () => {
    const b = textToBlocks(
      "## Summary\nLine one\nline two\n\n## Key terms\n**Femur**: test thigh bone\n- Tibia — test shin\n\n> Test quote\n### Small",
    );
    expect(b.map((x) => x.type)).toEqual([
      "h2",
      "text",
      "h2",
      "def",
      "def",
      "quote",
      "h3",
    ]);
    expect(b[1].text).toBe("Line one\nline two");
    expect(b[3]).toMatchObject({ term: "Femur", text: "test thigh bone" });
    expect(b[4]).toMatchObject({ term: "Tibia", text: "test shin" });
    expect(textToBlocks("")).toHaveLength(1);
    expect(parseReply("guide", "```markdown\n## Hi\n```").text).toBe("## Hi");
  });

  it("saves kept cards and questions to the right subject and topic", () => {
    const { l, anat, skull, noteId } = setup();
    const ctx = aiContext(l, { kind: "note", id: noteId });
    const c = applyCards(
      l,
      ctx,
      [
        { type: "basic", front: "Q", back: "A" },
        { type: "cloze", front: "One {{two}} {{three}}", back: "" },
      ],
      NOW,
    );
    expect(c.count).toBe(3); // a cloze makes one card per blank
    const card = c.learning.cards.at(-1);
    expect(card).toMatchObject({ subjectId: anat.id, topicId: skull, noteId });
    const q = applyQuestions(
      l,
      ctx,
      [
        {
          type: "tf",
          level: "easy",
          prompt: "P",
          answer: true,
          explanation: "",
        },
        { type: "mcq", prompt: "", choices: [], answer: 0 },
      ],
      NOW,
    );
    expect(q.count).toBe(1);
    expect(q.learning.questions.at(-1)).toMatchObject({
      subjectId: anat.id,
      topicId: skull,
    });
  });

  it("saves text into the same note or a new note, marked as from Claude", () => {
    const { l, anat, noteId } = setup();
    const ctx = aiContext(l, { kind: "note", id: noteId });
    const a = applyText(
      l,
      ctx,
      {
        tool: "explain",
        text: "Test explanation.",
        where: "append",
        ask: "why",
      },
      NOW,
    );
    const n = noteOf(a.learning, noteId);
    expect(a.noteId).toBe(noteId);
    expect(n.blocks.slice(-3).map((b) => [b.type, b.text])).toEqual([
      ["h2", "Explained: why"],
      ["key", "From Claude (2026-12-15) — check it against your sources."],
      ["text", "Test explanation."],
    ]);
    const g = applyText(
      l,
      ctx,
      { tool: "guide", text: "## Summary\nTest.", where: "new" },
      NOW,
    );
    const made = noteOf(g.learning, g.noteId);
    expect(made.title).toBe("Study guide — Test skull note");
    expect(made.subjectId).toBe(anat.id);
    expect(g.learning.notes).toHaveLength(l.notes.length + 1);
  });
});
