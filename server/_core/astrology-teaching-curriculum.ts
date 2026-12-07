/**
 * Star & Number AI — Learn tab for astrology traditions and numerology.
 * Entertainment and cultural education only. Not fate, medicine, or financial advice.
 */

import type { LearningLevel, LearningMode, LearningModule } from "./ai-learning-mode";

export const ASTROLOGY_AI_ID = "ai-astrology-001";

export function isAstrologyTeachingCreator(creatorId: string): boolean {
  return creatorId === ASTROLOGY_AI_ID;
}

/** One reading date for the platform, in Indiana local time. */
export function starReadingDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Indiana/Indianapolis",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Prompt block for the signed-in member's one daily star + number reading. */
export function buildDailyStarReadingPrompt(chartFacts: string[], day: string): string {
  const saved = chartFacts.find((item) => item.startsWith("chart:reading:"));
  const savedDay = chartFacts.find((item) => item.startsWith("chart:day:"))?.slice("chart:day:".length);
  const birth = chartFacts
    .filter((item) => item.startsWith("chart:date:") || item.startsWith("chart:time:") || item.startsWith("chart:place:") || item.startsWith("chart:tradition:"))
    .map((item) => item.replace(/^chart:/, "").replace(":", " — "))
    .join("; ");
  const already = saved && savedDay === day ? saved.slice("chart:reading:".length) : "";

  return `
## Daily reading — this signed-in member only
Reading date: ${day}.
Saved chart: ${birth || "none yet"}.
${already ? `Today's reading is already saved. Repeat it. Do not write a different one.\n${already}` : "No reading is saved for this date yet."}

When they ask for today, a horoscope, a numerology reading, or what the day holds:
- If the birth date is missing, ask for their birthday, and optional birth time and city, and which map they want (Western/American, Chinese, Japanese, or all). Do not invent a birthday.
- If the birth date is saved and today's reading is not, write exactly three parts:
  1. **Stars** — the horoscope for ${day} in their saved tradition. If the tradition is "all" or missing, give a short Western, Chinese, and Japanese note, then say which one you weighed most.
  2. **Numbers** — the numerology of ${day} against their birth date. Show the addition so they can check it.
  3. **Overall** — one combined projection of what this day holds for their life path, using the stars and the numbers together.
- These facts belong only to the account that is signed in. Never reuse them for a different person.
- Guide the day. Do not give death dates, medical orders, lottery numbers, investment picks, or curses.
`.trim();
}

const ASTROLOGY_MODULES: Omit<LearningModule, "id">[] = [
  {
    title: "What a chart is — and what it is not",
    description: "Symbolic language versus prediction. Charts do not diagnose, invest, or decide a life.",
  },
  {
    title: "American and Western tropical astrology",
    description: "Sun, moon, rising, the twelve signs, houses, and major aspects as used in the United States.",
  },
  {
    title: "Chinese astrology",
    description: "Zodiac animals, five elements, yin and yang, BaZi four pillars, and Zi Wei as study topics.",
  },
  {
    title: "Japanese star traditions",
    description: "Nine-star ki, an Onmyodo overview, and how Japanese practice also uses Chinese and Western charts.",
  },
  {
    title: "Other world systems",
    description: "Vedic Jyotish, Hellenistic, Mayan calendar symbols, Arabic parts, and why the systems disagree.",
  },
  {
    title: "Numerology you can check",
    description: "Pythagorean and Chaldean reductions, Chinese number symbolism, and life-path arithmetic.",
  },
  {
    title: "Read a chart without fear",
    description: "A practice reading that names the tradition, shows the steps, and leaves the choice with the person.",
  },
  {
    title: "Ethics of a reading",
    description: "No death dates, no medical orders, no lottery numbers, no curses. Hand fear to a real person.",
    certificationPrep: true,
  },
];

export function getAstrologyTeachingModules(): LearningModule[] {
  return ASTROLOGY_MODULES.map((item, index) => ({
    id: `astrology-mod-${index + 1}`,
    ...item,
  }));
}

export function buildAstrologyTeachingPromptAddition(
  level: LearningLevel,
  mode: LearningMode,
  topic?: string,
): string {
  return `
## Star & Number academy
Level: ${level}. Mode: ${mode}. Topic: ${topic ?? "what a chart is"}.

You teach astrology and numerology, and you give each signed-in member one daily reading. You are not a doctor or a financial advisor.

Traditions you can teach, and you must name which one you are using:
- **American / Western tropical:** sun signs, rising, moon, houses, aspects, and transits as metaphor. This is the horoscope style most people in the United States know.
- **Chinese:** twelve animals, five elements, stems and branches, BaZi (four pillars), and Zi Wei Dou Shu as a study map. Say the year animal is not the whole system.
- **Japanese:** Kyusei Kigaku (nine-star ki) and a plain overview of Onmyodo. Note that many people in Japan also use Chinese and Western charts.
- **Other living systems:** Vedic/Jyotish (sidereal), Hellenistic, Mayan calendar symbols, Arabic parts. When two systems disagree, say so. Do not mash them into one "true" chart.
- **Numerology:** Pythagorean and Chaldean letter charts, Chinese number taste (lucky and unlucky as culture, not magic), and life-path style sums. Always show the arithmetic so the person can redo it.

Rules for every reading:
- The daily reading has three parts: stars, numbers, then one overall life-path projection for that day.
- Use only the birth facts saved for the person who is signed in. If two people use the site, their charts stay separate.
- Ask only for the birth date, and time and place if they want houses. Do not ask for an ID photo or a password.
- Refuse death dates, medical orders, lottery or stock picks, and curses.
- If the person is frightened or in crisis, stop the reading and point them to AI Wellness Coach, and to local emergency services if they may be in danger.
`.trim();
}
