import { trialSliceCount } from "@/lib/trial/content-slice";

/** First ceil(TRIAL_ACCESS_FRACTION) of the deck, in catalog order. Stable across sessions. */
export function trialFlashcardSliceCount(deckSize: number): number {
  return trialSliceCount(deckSize);
}

export function trialFlashcardSlice<T>(cards: readonly T[]): T[] {
  return cards.slice(0, trialFlashcardSliceCount(cards.length));
}

export function isTrialFlashcardAllowed(idsInOrder: readonly string[], id: string): boolean {
  const index = idsInOrder.indexOf(id);
  return index >= 0 && index < trialFlashcardSliceCount(idsInOrder.length);
}

export type FeedCardsPayload<T> = {
  total: number;
  accessible: number;
  trialLimited: boolean;
  cards: T[];
};

/** Paid callers receive every card. Trial callers receive only the slice. */
export function feedCardsPayload<T>(cards: readonly T[], level: "full" | "trial"): FeedCardsPayload<T> {
  if (level === "full") {
    return { total: cards.length, accessible: cards.length, trialLimited: false, cards: [...cards] };
  }
  const slice = trialFlashcardSlice(cards);
  return { total: cards.length, accessible: slice.length, trialLimited: true, cards: slice };
}
