import {
  answerQuestion,
  buildDailyQuiz,
  createSessionId,
  nextStreak,
  summarizeFunnel,
  summarizeRun,
  todayKey,
} from "./core.js";

const STORAGE_KEY = "ansoka.progress.v1";
const EVENT_KEY = "ansoka.events.v1";
const PARTICIPANT_KEY = "ansoka.participant.v1";
const DEBUG = new URLSearchParams(window.location.search).get("debug") === "1";

const state = {
  dateKey: todayKey(),
  participantId: resolveParticipantId(),
  sessionId: createSessionId(),
  quiz: [],
  currentIndex: 0,
  answers: [],
  locked: false,
  progress: loadJson(STORAGE_KEY, {}),
};

const $ = (selector) => document.querySelector(selector);

const elements = {
  app: $("#app"),
  progressText: $("#progressText"),
  progressBar: $("#progressBar"),
  tag: $("#tag"),
  prompt: $("#prompt"),
  choices: $("#choices"),
  feedback: $("#feedback"),
  nextButton: $("#nextButton"),
  result: $("#result"),
  resultScore: $("#resultScore"),
  resultTier: $("#resultTier"),
  resultMessage: $("#resultMessage"),
  streak: $("#streak"),
  shareButton: $("#shareButton"),
  restartButton: $("#restartButton"),
  debug: $("#debugPanel"),
  debugBody: $("#debugBody"),
  exportButton: $("#exportButton"),
};

init();

function init() {
  state.quiz = buildDailyQuiz(state.dateKey);
  logEvent("session_start", {
    resumedAnswers: Array.isArray(state.progress[state.dateKey]?.answers)
      ? state.progress[state.dateKey].answers.length
      : 0,
    resumedCompleted: Boolean(state.progress[state.dateKey]?.completed),
  });

  const saved = state.progress[state.dateKey];
  if (saved?.completed && Array.isArray(saved.answers)) {
    state.answers = saved.answers;
    showResult({ resumed: true });
  } else if (Array.isArray(saved?.answers) && saved.answers.length > 0) {
    state.answers = saved.answers;
    state.currentIndex = Math.min(saved.answers.length, state.quiz.length - 1);
    renderQuestion();
  } else {
    renderQuestion();
  }

  elements.nextButton.addEventListener("click", goNext);
  elements.shareButton.addEventListener("click", shareResult);
  elements.restartButton.addEventListener("click", resetToday);
  elements.exportButton.addEventListener("click", exportDebug);
  elements.debug.hidden = !DEBUG;
}

function renderQuestion() {
  const question = state.quiz[state.currentIndex];
  state.locked = false;

  elements.result.hidden = true;
  elements.app.hidden = false;
  elements.feedback.hidden = true;
  elements.nextButton.hidden = true;
  elements.tag.textContent = question.tag;
  elements.prompt.textContent = question.prompt;
  elements.progressText.textContent = `${state.currentIndex + 1} / ${state.quiz.length}`;
  elements.progressBar.style.width = `${((state.currentIndex + 1) / state.quiz.length) * 100}%`;
  elements.choices.innerHTML = "";

  question.choices.forEach((choice, index) => {
    const button = document.createElement("button");
    button.className = "choice";
    button.type = "button";
    button.textContent = choice;
    button.addEventListener("click", () => selectAnswer(index));
    elements.choices.append(button);
  });

  renderDebug();
}

function selectAnswer(selectedIndex) {
  if (state.locked) {
    return;
  }

  state.locked = true;
  const question = state.quiz[state.currentIndex];
  const result = answerQuestion(question, selectedIndex);
  state.answers[state.currentIndex] = result;

  [...elements.choices.children].forEach((button, index) => {
    button.disabled = true;
    if (index === result.correctIndex) {
      button.classList.add("correct");
    }
    if (index === selectedIndex && !result.correct) {
      button.classList.add("wrong");
    }
  });

  elements.feedback.hidden = false;
  elements.feedback.className = `feedback ${result.correct ? "is-correct" : "is-wrong"}`;
  elements.feedback.innerHTML = `
    <strong>${result.correct ? "정답. 안 속았습니다." : "오답. 이게 함정입니다."}</strong>
    <span>${result.explanation}</span>
  `;
  elements.nextButton.hidden = false;
  elements.nextButton.textContent =
    state.currentIndex === state.quiz.length - 1 ? "결과 보기" : "다음 문제";

  saveProgress(false);
  logEvent("answer_select", {
    questionId: question.id,
    category: question.category,
    selectedIndex,
    correct: result.correct,
    questionIndex: state.currentIndex,
  });
  renderDebug();
}

function goNext() {
  if (state.currentIndex >= state.quiz.length - 1) {
    showResult({ resumed: false });
    return;
  }

  state.currentIndex += 1;
  renderQuestion();
}

function showResult({ resumed } = { resumed: false }) {
  const alreadyCompleted = Boolean(state.progress[state.dateKey]?.completed);
  const summary = summarizeRun(state.answers);
  const streak = nextStreak(state.progress.__meta, state.dateKey);

  if (!alreadyCompleted) {
    state.progress.__meta = {
      lastCompletedDate: state.dateKey,
      streak,
      lastScore: summary.score,
    };
    saveProgress(true);
  }

  elements.app.hidden = true;
  elements.result.hidden = false;
  elements.progressText.textContent = `${state.quiz.length} / ${state.quiz.length}`;
  elements.progressBar.style.width = "100%";
  elements.resultScore.textContent = `${summary.score}/${summary.total}`;
  elements.resultTier.textContent = summary.tier.name;
  elements.resultMessage.textContent = summary.tier.message;
  elements.streak.textContent = `${streak}일 연속 참여`;

  if (!alreadyCompleted && !resumed) {
    logEvent("quiz_complete", {
      score: summary.score,
      tier: summary.tier.name,
      streak,
    });
  }
  renderDebug();
}

async function shareResult() {
  const summary = summarizeRun(state.answers);
  const text = `안속아 오늘 점수 ${summary.score}/${summary.total} · ${summary.tier.name}. 너도 가격 함정 맞혀봐.`;
  const url = window.location.href.split("?")[0];

  try {
    if (navigator.share) {
      await navigator.share({ title: "안속아", text, url });
      logEvent("share_success", { method: "web_share" });
      return;
    }

    await copyToClipboard(`${text}\n${url}`);
    elements.shareButton.textContent = "링크 복사됨";
    setTimeout(() => {
      elements.shareButton.textContent = "결과 공유";
    }, 1400);
    logEvent("share_success", { method: "clipboard" });
  } catch (error) {
    logEvent("share_cancel_or_fail", { message: error.message });
  } finally {
    renderDebug();
  }
}

function resetToday() {
  delete state.progress[state.dateKey];
  state.answers = [];
  state.currentIndex = 0;
  saveJson(STORAGE_KEY, state.progress);
  logEvent("today_reset", { dateKey: state.dateKey });
  renderQuestion();
}

async function copyToClipboard(value) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.append(textarea);
  textarea.select();

  try {
    const copied = document.execCommand("copy");
    if (!copied) {
      throw new Error("Legacy copy command failed");
    }
  } finally {
    textarea.remove();
  }
}

function saveProgress(completed) {
  state.progress[state.dateKey] = {
    completed,
    answers: state.answers,
    updatedAt: new Date().toISOString(),
  };
  saveJson(STORAGE_KEY, state.progress);
}

function logEvent(name, properties = {}) {
  const events = loadJson(EVENT_KEY, []);
  events.push({
    name,
    participantId: state.participantId,
    sessionId: state.sessionId,
    dateKey: state.dateKey,
    properties,
    createdAt: new Date().toISOString(),
  });
  saveJson(EVENT_KEY, events.slice(-300));
}

function renderDebug() {
  if (!DEBUG) {
    return;
  }

  const events = loadJson(EVENT_KEY, []);
  const metrics = summarizeFunnel(events);

  elements.debugBody.textContent = JSON.stringify(
    {
      dateKey: state.dateKey,
      participantId: state.participantId,
      sessionId: state.sessionId,
      currentIndex: state.currentIndex,
      answers: state.answers.length,
      metrics,
      progress: state.progress,
      recentEvents: events.slice(-12),
    },
    null,
    2,
  );
}

function exportDebug() {
  const payload = {
    schemaVersion: 1,
    participantId: state.participantId,
    exportedAt: new Date().toISOString(),
    progress: loadJson(STORAGE_KEY, {}),
    events: loadJson(EVENT_KEY, []),
    metrics: summarizeFunnel(loadJson(EVENT_KEY, [])),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `ansoka-${sanitizeId(state.participantId)}-${state.dateKey}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  logEvent("debug_export", { dateKey: state.dateKey });
  renderDebug();
}

function resolveParticipantId() {
  const requested = new URLSearchParams(window.location.search).get("pid")?.trim();
  const stored = window.localStorage.getItem(PARTICIPANT_KEY)?.trim();
  const participantId = requested || stored || createSessionId().replace(/^s_/, "p_");
  window.localStorage.setItem(PARTICIPANT_KEY, participantId);
  return participantId;
}

function sanitizeId(value) {
  return value.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 48) || "anonymous";
}

function loadJson(key, fallback) {
  try {
    const value = window.localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  window.localStorage.setItem(key, JSON.stringify(value));
}
