export const plans = {
  free: [0, 500],
  creator: [9, 6000],
  professional: [29, 20000],
  team: [79, 60000],
} as const;
export const packs = {
  5: 5000,
  10: 10000,
  25: 26250,
  50: 55000,
  100: 115000,
} as const;
export type Plan = keyof typeof plans;
export const services = {
  entry: "Contextube · Easy Entry",
  chat: "Chat Creator",
  engine: "Character Engine",
  audition: "Audition",
  plots: "Plot generator",
  states: "Character states",
  extract: "Document extraction",
  flows: "Flow drafts",
  imports: "Import",
  graph: "Cloud connections",
  tags: "Tag suggestions",
  prompts: "Illustration prompts",
  images: "Image generation",
  ask: "API · Ask",
  suggest: "Writing suggestions",
  associations: "Associations",
  weights: "Arc weights",
  vectors: "Narrative Lab",
  runway: "Runway export",
  final: "Final state",
};
export type Service = keyof typeof services;
export type Source = "ct" | "personal";
export const imagePrice = 250;
export const maxCharge = 350;
export function price(input: number, output: number) {
  if (
    ![input, output].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    input + output === 0
  )
    throw Error("Missing usage");
  return Math.max(1, Math.ceil((input * 15 + output * 90) / 8000));
}
