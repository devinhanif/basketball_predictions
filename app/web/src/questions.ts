// Every main screen and major section is titled by the question it answers, in the reader's words. One typed list, reused by the screens,
// the document title and the tests (and by later work). A question must be answerable by what its screen shows: the one-line `answer` says
// what that is. Never a question whose honest answer the screen does not give ("Who should I bet?" is banned: see questions.test.ts).
// The five tabs keep their short labels (jobs.ts); these are headings, not tab names.

export interface Question {
  id: string;
  /** A route name (the screen's h1) or "game:<section>" / "card:<section>" / "leg:<section>" / "learn:<section>" (an h2 inside a screen). */
  where: string;
  question: string;
  /** One line: what the screen gives in answer. */
  answer: string;
}

export const QUESTIONS = [
  { id: "tonight", where: "today", question: "What's on tonight?", answer: "The night's games with tip times, and one line saying what the night holds." },
  { id: "teams", where: "teams", question: "Who does our model favor tonight?", answer: "Each game's win chance from our game model, which is not checked against results (said under the bars), beside the market's where it exists." },
  { id: "props", where: "props", question: "What could each player do tonight?", answer: "One line per player with our checked chance where we have one, and the usual range." },
  { id: "slip", where: "slip", question: "Do these legs hold together?", answer: "The chance that all the legs happen together, and how the legs move with each other." },
  { id: "explore", where: "combo", question: "What if something changes?", answer: "How lines move if the game takes a shape or a teammate sits." },
  { id: "game-result", where: "game:result", question: "How did it end?", answer: "The final score, hidden until asked for." },
  { id: "game-lines", where: "game:lines", question: "What could each player do in this game?", answer: "Each player's line and chance for this game, one team at a time." },
  { id: "game-teams", where: "game:teams", question: "How do these teams play?", answer: "Five facts about how each team has played so far, with the games behind them." },
  { id: "game-markets", where: "game:markets", question: "What do the sportsbooks say?", answer: "The books' prices and what they imply, market lens only." },
  { id: "card", where: "card:props", question: "What could he do tonight?", answer: "Each of his props tonight with its chance, and how the chance changes if the game goes a certain way." },
  { id: "finder", where: "finder", question: "What fits what I believe?", answer: "Up to five parlays built from lines with a checked chance, around a belief you state." },
  { id: "whatif", where: "leg:whatif", question: "What if something changes?", answer: "The chance at other lines, other minutes, or a teammate sitting." },
  { id: "shapes", where: "shapes", question: "How can a game go?", answer: "Eight shapes games have taken, described after they were played." },
] as const satisfies readonly Question[];

export type QuestionId = (typeof QUESTIONS)[number]["id"];

/** The question text for an id (a typo is a compile error). */
export function Q(id: QuestionId): string {
  const q = QUESTIONS.find((x) => x.id === id);
  if (q === undefined) throw new Error(`no question ${id}`);
  return q.question;
}

/** The question a route's page answers (its h1), or null for a route that has no question heading. Used for the document title. */
export function questionForRoute(routeName: string): string | null {
  return QUESTIONS.find((x) => x.where === routeName)?.question ?? null;
}
