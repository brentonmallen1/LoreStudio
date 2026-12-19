/** Writing goals (backend services/writing_days.py): today's words, thirty days, the pace. */
export interface WritingDay {
  day: string;
  words: number;
}

export interface WritingOut {
  /** The writer's local date the figures are for (YYYY-MM-DD). */
  today: string;
  /** Net words today in this story, and across all the writer's stories. */
  today_words: number;
  today_everywhere: number;
  /** The last thirty days, oldest first; a day with no writing is 0. */
  days: WritingDay[];
  current: number;
  word_target: number | null;
  deadline: string | null;
  words_left: number | null;
  /** Days to the deadline, today included; 0 or less once it has passed. */
  days_left: number | null;
  per_day: number | null;
  /** What the words-a-day figure assumes, said where it is shown. */
  per_day_rule: string;
}
