import { test } from "node:test";
import assert from "node:assert/strict";
import {
  lessons,
  createSession,
  respond,
  summarize,
} from "../public/lessons.js";

const baseAnswers = {
  weekend: ["I went to a market.", "It was nice.", "Who did you go with?"],
  "small-talk": ["I drove to work.", "It was fun.", "Who did you go with?"],
  yesterday: ["I studied at home.", "I will go shopping.", "This afternoon."],
  "wrong-order": [
    "I ordered rice.",
    "I would like a refund.",
    "Nothing else, thanks.",
  ],
  "bug-report": [
    "It should save my changes.",
    "The screen goes blank.",
    "Click the button.",
  ],
  requirement: [
    "Does it need to be filled in?",
    "It is optional.",
    "I will submit an empty form.",
  ],
  travel: [
    "My train was late.",
    "Please help me book a ticket.",
    "At the ticket office.",
  ],
  blocked: [
    "I need access.",
    "Please send me the account.",
    "Tomorrow morning.",
  ],
  alternative: [
    "We could go to a library.",
    "Four thirty.",
    "At the main entrance.",
  ],
};
test("two complete, playable roles per week across practice and held-out topics", () => {
  assert.equal(lessons.length, 16);
  for (let w = 1; w <= 8; w++)
    assert.deepEqual(
      lessons.filter((l) => l.week === w).map((l) => l.category),
      ["daily", "work"],
    );
  for (const lesson of lessons) {
    const practiceTopics = new Set(
      [0, 1, 2, 3].map(
        (variant) => createSession(lesson.id, { variant }).topic,
      ),
    );
    for (const assessment of [false, true]) {
      for (const variant of [0, 1, 2, 3]) {
        let s = createSession(lesson.id, { assessment, variant });
        assert.ok(s.prompt && s.mission);
        if (assessment) {
          assert.equal(s.hint, "");
          assert.equal(s.example, "");
          assert.ok(!practiceTopics.has(s.topic));
        }
        let answers = baseAnswers[lesson.id];
        if (s.kind === "schedule") {
          s = respond(s, "What about two?");
          answers = ["Sure!", s.offer];
        }
        if (s.kind === "qa")
          answers = [
            "The test failed.",
            "On my phone.",
            "I will try again tomorrow.",
          ];
        if (s.kind === "booking")
          answers = [
            "What day is it?",
            (variant + Number(assessment)) % 2 ? "Friday" : "Sunday",
            "Two people.",
          ];
        for (const answer of answers) {
          s = respond(s, answer);
        }
        assert.ok(
          s.done,
          "unfinished " +
            [lesson.id, assessment, variant, s.prompt].join(" / "),
        );
        assert.equal(
          summarize(s).items.filter((i) => i.met && i.evidence).length,
          3,
        );
      }
    }
  }
});
test("time negotiation supports alternatives, targeted repair, and corrections", () => {
  const initial = createSession("lunch");
  let s = respond(initial, "Could you repeat that?");
  assert.equal(s.turn, 1);
  s = respond(s, "I am unavailable at two.");
  assert.equal(s.turn, 1);
  s = respond(s, "How about two thirty?");
  assert.equal(s.turn, 2);
  const same = respond(s, "Did you say three fifteen?");
  assert.equal(same.turn, 2);
  assert.match(same.prompt, /3:30/);
  s = respond(s, "No, sorry.");
  assert.equal(s.turn, 2);
  s = respond(s, "I cannot meet then, but I can do quarter past four.");
  assert.equal(s.agreedTime, "4:15");
  s = respond(s, "Ok, 4:50.");
  assert.equal(s.done, false);
  s = respond(s, "See you at four fifteen.");
  assert.equal(s.done, true);
  assert.match(summarize(s).items[2].evidence, /four fifteen/);
  assert.equal(initial.evidence[0], "");
});
test("QA follows the actual device evidence and does not award a vague answer", () => {
  let s = createSession("qa-update");
  s = respond(s, "Hello!");
  assert.equal(s.turn, 1);
  assert.equal(summarize(s).items[0].met, false);
  s = respond(s, "I can't log in on my phone.");
  assert.equal(s.turn, 3);
  assert.doesNotMatch(s.prompt, /which device/);
  s = respond(s, "It is hard.");
  assert.equal(s.done, false);
  s = respond(s, "Can you check the logs?");
  assert.equal(s.done, true);
  assert.equal(summarize(s).items[1].evidence, "I can't log in on my phone.");
  assert.equal(respond(s, "hello"), s);
});
test("a two-time spoken reply uses the time offered after the refusal", () => {
  let s = respond(createSession("lunch"), "I can't do one, but how about two?");
  assert.equal(s.turn, 2);
  assert.match(s.prompt, /at 2/);
  s = respond(s, "Three thirty doesn't work. Could we meet at four fifteen?");
  assert.equal(s.turn, 3);
  assert.equal(s.agreedTime, "4:15");
  s = respond(s, "Yes, at quarter past four.");
  assert.ok(s.done);
});

test("baseline plus three follow-up assessments use four fresh situations", () => {
  for (const id of ["lunch", "qa-update"]) {
    const samples = [0, 1, 2, 3].map((variant) =>
      createSession(id, { assessment: true, variant }),
    );
    assert.equal(new Set(samples.map((s) => s.prompt)).size, 4);
    if (id === "lunch")
      assert.equal(
        new Set(samples.map((s) => respond(s, "Two please.").offer)).size,
        4,
      );
  }
});
