export function classify(input: { url: string; method: string; hasAuth: boolean; origin: string }): "never" | "api-read" | "static" | "shell";
