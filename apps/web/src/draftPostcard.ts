import { create } from "zustand";

export const DRAFT_POSTCARDS = [
  "balloon",
  "train",
  "gramophone",
  "plane",
  "moon",
  "computer",
] as const;

export type DraftPostcardId = (typeof DRAFT_POSTCARDS)[number];

export const DRAFT_POSTCARD_YEARS: Record<DraftPostcardId, string> = {
  balloon: "1783",
  train: "1825",
  gramophone: "1877",
  plane: "1903",
  moon: "1969",
  computer: "1984",
};

function pickPostcard(previous?: DraftPostcardId): DraftPostcardId {
  const choices = DRAFT_POSTCARDS.filter((name) => name !== previous);
  return choices[Math.floor(Math.random() * choices.length)] ?? DRAFT_POSTCARDS[0];
}

export const useDraftPostcard = create<DraftPostcardId>(() => pickPostcard());

export function shuffleDraftPostcard() {
  useDraftPostcard.setState(pickPostcard);
}

export function stepDraftPostcard(delta: 1 | -1) {
  useDraftPostcard.setState((current) => {
    const index = DRAFT_POSTCARDS.indexOf(current);
    const nextIndex = (index + delta + DRAFT_POSTCARDS.length) % DRAFT_POSTCARDS.length;
    return DRAFT_POSTCARDS[nextIndex] ?? DRAFT_POSTCARDS[0];
  });
}
