import { create } from "zustand";

const postcards = ["balloon", "train", "gramophone", "plane", "moon", "computer"] as const;

export type DraftPostcardId = (typeof postcards)[number];

export const DRAFT_POSTCARD_YEARS: Record<DraftPostcardId, string> = {
  balloon: "1783",
  train: "1825",
  gramophone: "1877",
  plane: "1903",
  moon: "1969",
  computer: "1984",
};

function pickPostcard(previous?: DraftPostcardId): DraftPostcardId {
  const choices = postcards.filter((name) => name !== previous);
  return choices[Math.floor(Math.random() * choices.length)] ?? postcards[0];
}

export const useDraftPostcard = create<DraftPostcardId>(() => pickPostcard());

export function shuffleDraftPostcard() {
  useDraftPostcard.setState(pickPostcard);
}
