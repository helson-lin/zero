import { create } from "zustand";

const postcards = ["balloon", "train", "gramophone", "plane", "moon", "computer"] as const;

function pickPostcard(previous?: string) {
  const choices = postcards.filter((name) => name !== previous);
  return choices[Math.floor(Math.random() * choices.length)] ?? postcards[0];
}

export const useDraftPostcard = create<string>(() => pickPostcard());

export function shuffleDraftPostcard() {
  useDraftPostcard.setState(pickPostcard);
}
