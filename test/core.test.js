import assert from "node:assert/strict";
import test from "node:test";

import {
  answerQuestion,
  buildDailyQuiz,
  createSessionId,
  formatWon,
  nextStreak,
  summarizeFunnel,
  summarizeExperiment,
  summarizeRun,
  todayKey,
} from "../src/core.js";

test("buildDailyQuiz creates the same 5-question set for the same date", () => {
  const first = buildDailyQuiz("2026-07-19");
  const second = buildDailyQuiz("2026-07-19");

  assert.deepEqual(first, second);
  assert.equal(first.length, 5);
  assert.deepEqual(
    first.map((question) => question.category),
    ["unit-price", "bundle", "discount-shipping", "subscription", "coupon"],
  );
});

test("summarizeExperiment keeps the latest export per participant and measures repeat use", () => {
  const event = (name, sessionId, dateKey, createdAt) => ({
    name,
    sessionId,
    dateKey,
    createdAt,
  });
  const payloads = [
    {
      participantId: "P01",
      exportedAt: "2026-07-18T00:00:00.000Z",
      events: [event("session_start", "old", "2026-07-18", "2026-07-18T00:00:00.000Z")],
    },
    {
      participantId: "P01",
      exportedAt: "2026-07-19T00:00:00.000Z",
      events: [
        event("session_start", "a", "2026-07-18", "2026-07-18T00:00:00.000Z"),
        event("answer_select", "a", "2026-07-18", "2026-07-18T00:00:01.000Z"),
        event("quiz_complete", "a", "2026-07-18", "2026-07-18T00:00:40.000Z"),
        event("session_start", "b", "2026-07-19", "2026-07-19T00:00:00.000Z"),
        event("answer_select", "b", "2026-07-19", "2026-07-19T00:00:01.000Z"),
        event("quiz_complete", "b", "2026-07-19", "2026-07-19T00:00:50.000Z"),
        event("share_success", "b", "2026-07-19", "2026-07-19T00:00:51.000Z"),
      ],
    },
    {
      participantId: "P02",
      exportedAt: "2026-07-19T00:00:00.000Z",
      events: [event("session_start", "a", "2026-07-19", "2026-07-19T01:00:00.000Z")],
    },
  ];

  assert.deepEqual(summarizeExperiment(payloads), {
    participants: 2,
    sessions: 3,
    firstAnswerSessions: 2,
    firstAnswerRate: 2 / 3,
    completedSessions: 2,
    completedRate: 2 / 3,
    shareSessions: 1,
    shareRate: 1 / 3,
    distinctCompletedDays: 2,
    medianCompletionSeconds: 45,
    repeatParticipants: 1,
    repeatParticipantRate: 1 / 2,
  });
});

test("each generated question is binary, answerable, and explains the calculation", () => {
  const quiz = buildDailyQuiz("2026-07-19");

  for (const question of quiz) {
    assert.equal(question.choices.length, 2);
    assert.ok(question.correctIndex === 0 || question.correctIndex === 1);
    assert.ok(question.explanation.length > 20);
    assert.ok(question.explanation.includes("원"));
    assert.equal(typeof question.values[0].value, "number");
    assert.equal(typeof question.values[1].value, "number");
  }
});

test("generated choices never tie across a wide date scan", () => {
  const start = new Date("2026-01-01T00:00:00+09:00");

  for (let offset = 0; offset < 366; offset += 1) {
    const date = new Date(start.getTime() + offset * 86_400_000);
    const dateKey = todayKey(date);
    const quiz = buildDailyQuiz(dateKey);

    for (const question of quiz) {
      assert.notEqual(
        question.values[0].value,
        question.values[1].value,
        `${dateKey} ${question.category} generated a tie`,
      );
    }
  }
});

test("answerQuestion marks correctness and rejects invalid selected index", () => {
  const [question] = buildDailyQuiz("2026-07-19");

  assert.equal(answerQuestion(question, question.correctIndex).correct, true);
  assert.equal(answerQuestion(question, 1 - question.correctIndex).correct, false);
  assert.throws(() => answerQuestion(question, 2), /selectedIndex/);
});

test("summarizeRun returns score, accuracy, and tier", () => {
  const quiz = buildDailyQuiz("2026-07-19");
  const results = quiz.map((question, index) =>
    answerQuestion(question, index < 4 ? question.correctIndex : 1 - question.correctIndex),
  );

  const summary = summarizeRun(results);

  assert.equal(summary.score, 4);
  assert.equal(summary.total, 5);
  assert.equal(summary.accuracy, 0.8);
  assert.equal(summary.tier.name, "실속 감각러");
});

test("nextStreak continues only for consecutive days", () => {
  assert.equal(nextStreak({}, "2026-07-19"), 1);
  assert.equal(nextStreak({ streak: 2, lastCompletedDate: "2026-07-18" }, "2026-07-19"), 3);
  assert.equal(nextStreak({ streak: 4, lastCompletedDate: "2026-07-19" }, "2026-07-19"), 4);
  assert.equal(nextStreak({ streak: 4, lastCompletedDate: "2026-07-16" }, "2026-07-19"), 1);
});

test("formatWon and todayKey return Korean-display-safe values", () => {
  assert.equal(formatWon(12345), "12,345원");
  assert.equal(todayKey(new Date("2026-07-18T15:30:00Z")), "2026-07-19");
  assert.match(todayKey(new Date("2026-07-19T12:00:00+09:00")), /^\d{4}-\d{2}-\d{2}$/);
});

test("createSessionId is stable in shape and summarizeFunnel uses unique sessions", () => {
  assert.match(createSessionId(new Date("2026-07-19T00:00:00Z"), 0.5), /^s_[a-z0-9]+_[a-z0-9]+$/);

  const events = [
    {
      name: "session_start",
      sessionId: "s1",
      dateKey: "2026-07-19",
      createdAt: "2026-07-19T00:00:00.000Z",
    },
    {
      name: "answer_select",
      sessionId: "s1",
      dateKey: "2026-07-19",
      createdAt: "2026-07-19T00:00:05.000Z",
    },
    {
      name: "quiz_complete",
      sessionId: "s1",
      dateKey: "2026-07-19",
      createdAt: "2026-07-19T00:00:35.000Z",
    },
    {
      name: "quiz_complete",
      sessionId: "s1",
      dateKey: "2026-07-19",
      createdAt: "2026-07-19T00:00:45.000Z",
    },
    {
      name: "share_success",
      sessionId: "s1",
      dateKey: "2026-07-19",
      createdAt: "2026-07-19T00:00:50.000Z",
    },
    {
      name: "session_start",
      sessionId: "s2",
      dateKey: "2026-07-20",
      createdAt: "2026-07-20T00:00:00.000Z",
    },
    {
      name: "answer_select",
      sessionId: "s2",
      dateKey: "2026-07-20",
      createdAt: "2026-07-20T00:00:04.000Z",
    },
    {
      name: "session_start",
      sessionId: "s3",
      dateKey: "2026-07-20",
      properties: { resumedCompleted: true },
      createdAt: "2026-07-20T01:00:00.000Z",
    },
  ];

  assert.deepEqual(summarizeFunnel(events), {
    sessions: 2,
    firstAnswerSessions: 2,
    firstAnswerRate: 1,
    completedSessions: 1,
    completedRate: 0.5,
    shareSessions: 1,
    shareRate: 0.5,
    distinctCompletedDays: 1,
    medianCompletionSeconds: 35,
  });
});
