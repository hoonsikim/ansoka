const CATEGORIES = [
  "unit-price",
  "bundle",
  "discount-shipping",
  "subscription",
  "coupon",
];

const TIER_RULES = [
  { min: 5, name: "안속아 고수", message: "가격 함정을 거의 즉시 걸러냈습니다." },
  { min: 4, name: "실속 감각러", message: "대부분의 생활 계산을 안전하게 통과했습니다." },
  { min: 3, name: "주의 깊은 소비자", message: "큰 함정은 피했지만 한 번 더 계산하면 좋습니다." },
  { min: 1, name: "할인 의심 입문", message: "할인 문구보다 최종 가격을 먼저 봐야 합니다." },
  { min: 0, name: "오늘은 당했다", message: "싸 보이는 선택이 꼭 싼 선택은 아닙니다." },
];

export function todayKey(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const year = byType.year;
  const month = byType.month;
  const day = byType.day;
  return `${year}-${month}-${day}`;
}

export function buildDailyQuiz(dateKey = todayKey()) {
  const seed = hashString(`ansoka:${dateKey}`);
  const rng = mulberry32(seed);

  return CATEGORIES.map((category, index) => {
    const questionSeed = Math.floor(rng() * 1_000_000) + index;
    return buildQuestion(category, questionSeed);
  });
}

export function answerQuestion(question, selectedIndex) {
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 1) {
    throw new RangeError("selectedIndex must be 0 or 1");
  }

  return {
    questionId: question.id,
    selectedIndex,
    correct: selectedIndex === question.correctIndex,
    correctIndex: question.correctIndex,
    explanation: question.explanation,
  };
}

export function summarizeRun(results) {
  const score = results.filter((result) => result.correct).length;
  const tier = TIER_RULES.find((rule) => score >= rule.min);

  return {
    total: CATEGORIES.length,
    score,
    accuracy: score / CATEGORIES.length,
    tier,
  };
}

export function createSessionId(now = new Date(), random = Math.random()) {
  const timestamp = now.getTime().toString(36);
  const suffix = Math.floor(random * 0x100000000)
    .toString(36)
    .padStart(6, "0");
  return `s_${timestamp}_${suffix}`;
}

export function summarizeFunnel(events) {
  const sessions = new Map();
  const completedDays = new Set();
  const completionDurations = [];

  for (const event of events) {
    const sessionId = event.sessionId ?? event.properties?.sessionId;
    if (!sessionId) {
      continue;
    }

    const existing = sessions.get(sessionId) ?? {
      sessionId,
      dateKey: event.dateKey ?? event.properties?.dateKey,
      startedAt: undefined,
      eligible: true,
      firstAnswered: false,
      completed: false,
      shared: false,
    };

    if (event.dateKey ?? event.properties?.dateKey) {
      existing.dateKey = event.dateKey ?? event.properties?.dateKey;
    }

    if (event.name === "session_start") {
      existing.startedAt = event.createdAt;
      existing.eligible = !Boolean(event.properties?.resumedCompleted);
    }
    if (event.name === "answer_select") {
      existing.firstAnswered = true;
    }
    if (event.name === "quiz_complete") {
      if (!existing.completed) {
        existing.completed = true;
        if (existing.dateKey) {
          completedDays.add(existing.dateKey);
        }
        const seconds = secondsBetween(existing.startedAt, event.createdAt);
        if (Number.isFinite(seconds)) {
          completionDurations.push(seconds);
        }
      }
    }
    if (event.name === "share_success") {
      existing.shared = true;
    }

    sessions.set(sessionId, existing);
  }

  const sessionList = [...sessions.values()].filter((session) => session.eligible);
  const sessionCount = sessionList.length;
  const firstAnswerSessions = sessionList.filter((session) => session.firstAnswered).length;
  const completedSessions = sessionList.filter((session) => session.completed).length;
  const shareSessions = sessionList.filter((session) => session.shared).length;

  return {
    sessions: sessionCount,
    firstAnswerSessions,
    firstAnswerRate: safeRate(firstAnswerSessions, sessionCount),
    completedSessions,
    completedRate: safeRate(completedSessions, sessionCount),
    shareSessions,
    shareRate: safeRate(shareSessions, sessionCount),
    distinctCompletedDays: completedDays.size,
    medianCompletionSeconds: median(completionDurations),
  };
}

export function summarizeExperiment(payloads) {
  const latestByParticipant = new Map();

  payloads.forEach((payload, index) => {
    const participantId = String(payload?.participantId || `anonymous-${index + 1}`);
    const existing = latestByParticipant.get(participantId);
    const exportedAt = new Date(payload?.exportedAt ?? 0).getTime();
    const existingExportedAt = new Date(existing?.exportedAt ?? 0).getTime();

    if (!existing || exportedAt >= existingExportedAt) {
      latestByParticipant.set(participantId, { ...payload, participantId });
    }
  });

  const events = [];
  let repeatParticipants = 0;

  for (const [participantId, payload] of latestByParticipant) {
    const completedDays = new Set();

    for (const event of Array.isArray(payload.events) ? payload.events : []) {
      const sessionId = event.sessionId ?? event.properties?.sessionId;
      if (!sessionId) {
        continue;
      }

      const dateKey = event.dateKey ?? event.properties?.dateKey;
      events.push({
        ...event,
        participantId,
        sessionId: `${participantId}:${sessionId}`,
        dateKey,
      });

      if (event.name === "quiz_complete" && dateKey) {
        completedDays.add(dateKey);
      }
    }

    if (completedDays.size >= 2) {
      repeatParticipants += 1;
    }
  }

  const participants = latestByParticipant.size;

  return {
    participants,
    ...summarizeFunnel(events),
    repeatParticipants,
    repeatParticipantRate: safeRate(repeatParticipants, participants),
  };
}

export function nextStreak(previousProgress, completedDateKey) {
  const previousStreak = Number(previousProgress?.streak ?? 0);
  const lastCompletedDate = previousProgress?.lastCompletedDate;

  if (!lastCompletedDate) {
    return 1;
  }

  const gap = dateGapInDays(lastCompletedDate, completedDateKey);
  if (gap === 0) {
    return Math.max(1, previousStreak);
  }
  if (gap === 1) {
    return previousStreak + 1;
  }
  return 1;
}

function safeRate(numerator, denominator) {
  return denominator === 0 ? 0 : numerator / denominator;
}

function median(values) {
  if (values.length === 0) {
    return null;
  }

  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[middle];
  }
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

function secondsBetween(start, end) {
  if (!start || !end) {
    return Number.NaN;
  }

  return (new Date(end).getTime() - new Date(start).getTime()) / 1000;
}

export function formatWon(amount) {
  return `${Math.round(amount).toLocaleString("ko-KR")}원`;
}

function buildQuestion(category, seed) {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const question = buildQuestionOnce(category, seed + attempt * 9973);
    if (question.values[0].value !== question.values[1].value) {
      return question;
    }
  }

  throw new Error(`Unable to generate non-tie question: ${category}`);
}

function buildQuestionOnce(category, seed) {
  const rng = mulberry32(seed);

  switch (category) {
    case "unit-price":
      return buildUnitPriceQuestion(rng, seed);
    case "bundle":
      return buildBundleQuestion(rng, seed);
    case "discount-shipping":
      return buildDiscountShippingQuestion(rng, seed);
    case "subscription":
      return buildSubscriptionQuestion(rng, seed);
    case "coupon":
      return buildCouponQuestion(rng, seed);
    default:
      throw new Error(`Unknown category: ${category}`);
  }
}

function buildUnitPriceQuestion(rng, seed) {
  const baseUnits = pick(rng, [80, 100, 120, 150]);
  const largerUnits = baseUnits + pick(rng, [60, 80, 100]);
  const baseUnitPrice = pick(rng, [120, 140, 160, 180]);
  const largerUnitPrice = baseUnitPrice - pick(rng, [-12, 8, 18, 28]);

  const aPrice = baseUnits * baseUnitPrice;
  const bPrice = largerUnits * largerUnitPrice;
  const choices = [
    {
      label: `A: ${baseUnits}g ${formatWon(aPrice)}`,
      value: baseUnitPrice,
      detail: `100g 기준 ${formatWon(baseUnitPrice * 100)}`,
    },
    {
      label: `B: ${largerUnits}g ${formatWon(bPrice)}`,
      value: largerUnitPrice,
      detail: `100g 기준 ${formatWon(largerUnitPrice * 100)}`,
    },
  ];

  return makeBinaryQuestion({
    id: `unit-price-${seed}`,
    category: "unit-price",
    tag: "단위가격",
    prompt: "둘 중 실제로 더 싼 선택은?",
    choices,
    lowerIsBetter: true,
    explanation: `표시 가격보다 g당 가격이 기준입니다. A는 ${choices[0].detail}, B는 ${choices[1].detail}입니다.`,
  });
}

function buildBundleQuestion(rng, seed) {
  const singlePrice = pick(rng, [2_400, 2_800, 3_200, 3_600]);
  const bundleCount = pick(rng, [3, 4, 5]);
  const bundleDiscount = pick(rng, [0.04, 0.08, 0.12, -0.02]);
  const bundlePrice = Math.round((singlePrice * bundleCount * (1 - bundleDiscount)) / 100) * 100;
  const neededCount = bundleCount - pick(rng, [1, 2]);
  const singleTotal = singlePrice * neededCount;

  const choices = [
    {
      label: `A: 필요한 ${neededCount}개만 ${formatWon(singleTotal)}`,
      value: singleTotal,
      detail: `실제 지출 ${formatWon(singleTotal)}`,
    },
    {
      label: `B: ${bundleCount}개 묶음 ${formatWon(bundlePrice)}`,
      value: bundlePrice,
      detail: `실제 지출 ${formatWon(bundlePrice)}`,
    },
  ];

  return makeBinaryQuestion({
    id: `bundle-${seed}`,
    category: "bundle",
    tag: "묶음상품",
    prompt: "오늘 필요한 양만 산다면 더 싼 쪽은?",
    choices,
    lowerIsBetter: true,
    explanation: `묶음 할인이 있어도 안 쓸 물건 값은 비용입니다. A는 ${choices[0].detail}, B는 ${choices[1].detail}입니다.`,
  });
}

function buildDiscountShippingQuestion(rng, seed) {
  const basePrice = pick(rng, [18_000, 22_000, 27_000, 34_000]);
  const rate = pick(rng, [0.15, 0.2, 0.25, 0.3]);
  const shipping = pick(rng, [2_500, 3_000, 3_500, 4_000]);
  const flatDiscount = pick(rng, [2_000, 3_000, 4_000, 5_000]);
  const rateTotal = Math.round(basePrice * (1 - rate) + shipping);
  const flatTotal = basePrice - flatDiscount;

  const choices = [
    {
      label: `A: ${Math.round(rate * 100)}% 할인 + 배송비 ${formatWon(shipping)}`,
      value: rateTotal,
      detail: `최종 ${formatWon(rateTotal)}`,
    },
    {
      label: `B: 즉시할인 ${formatWon(flatDiscount)} + 무료배송`,
      value: flatTotal,
      detail: `최종 ${formatWon(flatTotal)}`,
    },
  ];

  return makeBinaryQuestion({
    id: `discount-shipping-${seed}`,
    category: "discount-shipping",
    tag: "배송비 함정",
    prompt: "최종 결제금액이 더 낮은 쪽은?",
    choices,
    lowerIsBetter: true,
    explanation: `할인율보다 최종 결제금액이 기준입니다. A는 ${choices[0].detail}, B는 ${choices[1].detail}입니다.`,
  });
}

function buildSubscriptionQuestion(rng, seed) {
  const monthly = pick(rng, [4_900, 5_900, 6_900, 7_900]);
  const yearlyDiscount = pick(rng, [0.08, 0.12, 0.18, 0.25]);
  const monthsUsed = pick(rng, [7, 8, 9, 10]);
  const yearly = Math.round((monthly * 12 * (1 - yearlyDiscount)) / 100) * 100;
  const monthlyTotal = monthly * monthsUsed;

  const choices = [
    {
      label: `A: 월 ${formatWon(monthly)} × ${monthsUsed}개월`,
      value: monthlyTotal,
      detail: `총 ${formatWon(monthlyTotal)}`,
    },
    {
      label: `B: 연간권 ${formatWon(yearly)}`,
      value: yearly,
      detail: `총 ${formatWon(yearly)}`,
    },
  ];

  return makeBinaryQuestion({
    id: `subscription-${seed}`,
    category: "subscription",
    tag: "구독 착시",
    prompt: `${monthsUsed}개월만 쓸 때 더 싼 쪽은?`,
    choices,
    lowerIsBetter: true,
    explanation: `연간권은 오래 쓸 때만 이득입니다. A는 ${choices[0].detail}, B는 ${choices[1].detail}입니다.`,
  });
}

function buildCouponQuestion(rng, seed) {
  const itemPrice = pick(rng, [26_000, 31_000, 44_000, 58_000]);
  const percentCoupon = pick(rng, [0.08, 0.1, 0.12, 0.15]);
  const percentCap = pick(rng, [2_000, 3_000, 4_000, 5_000]);
  const fixedCoupon = pick(rng, [2_500, 3_500, 4_500, 6_000]);
  const percentDiscount = Math.min(Math.round(itemPrice * percentCoupon), percentCap);
  const percentTotal = itemPrice - percentDiscount;
  const fixedTotal = itemPrice - fixedCoupon;

  const choices = [
    {
      label: `A: ${Math.round(percentCoupon * 100)}% 쿠폰, 최대 ${formatWon(percentCap)}`,
      value: percentTotal,
      detail: `할인 ${formatWon(percentDiscount)}, 최종 ${formatWon(percentTotal)}`,
    },
    {
      label: `B: 정액 쿠폰 ${formatWon(fixedCoupon)}`,
      value: fixedTotal,
      detail: `할인 ${formatWon(fixedCoupon)}, 최종 ${formatWon(fixedTotal)}`,
    },
  ];

  return makeBinaryQuestion({
    id: `coupon-${seed}`,
    category: "coupon",
    tag: "쿠폰 상한",
    prompt: `${formatWon(itemPrice)} 상품에 더 유리한 쿠폰은?`,
    choices,
    lowerIsBetter: true,
    explanation: `% 쿠폰은 상한이 있으면 힘이 줄어듭니다. A는 ${choices[0].detail}, B는 ${choices[1].detail}입니다.`,
  });
}

function makeBinaryQuestion({ id, category, tag, prompt, choices, lowerIsBetter, explanation }) {
  const correctIndex =
    choices[0].value === choices[1].value
      ? 0
      : lowerIsBetter
        ? Number(choices[1].value < choices[0].value)
        : Number(choices[1].value > choices[0].value);

  return {
    id,
    category,
    tag,
    prompt,
    choices: choices.map(({ label }) => label),
    correctIndex,
    explanation,
    values: choices.map(({ value, detail }) => ({ value, detail })),
  };
}

function pick(rng, values) {
  return values[Math.floor(rng() * values.length)];
}

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  return function next() {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dateGapInDays(fromDateKey, toDateKey) {
  const from = new Date(`${fromDateKey}T00:00:00+09:00`);
  const to = new Date(`${toDateKey}T00:00:00+09:00`);
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}
