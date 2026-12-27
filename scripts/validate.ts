import { readFileSync } from "fs";
import { z } from "zod";

const ItemSchema = z.object({
  id: z.string().min(1),
  quote: z.string().min(1),
  author: z.string().min(1),
  choices: z.tuple([z.string(), z.string(), z.string(), z.string()]),
  correctIndex: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  year_or_period: z.string().min(1),
  source_title: z.string().min(1),
  source_link: z.string().url(),
  tags: z.array(z.string()),
  // The shipped game/datasets already use difficulty 1–7 and spiciness up to 4.
  difficulty: z.number().int().min(1).max(7),
  spiciness: z.number().int().min(0).max(4),
  hint_short: z.string().min(1),
  hint_more: z.string().min(1),
  ambiguity_note: z.string().min(1),
  language_orig: z.string().min(1),
  sensitive: z.boolean().optional(),
  context: z.string().min(1),
});

const DATASETS = ["quotes", "entertainmentQuotes", "trashQuotes"];
const data = DATASETS.flatMap((name) => JSON.parse(readFileSync(`src/data/${name}.json`, "utf8")));
const parsed = z.array(ItemSchema).safeParse(data);

let ok = true;
const errors: string[] = [];

if (!parsed.success) {
  console.error("Schema validation failed:");
  console.error(parsed.error.format());
  process.exit(1);
}

const items = parsed.data;

// Un hint non deve contenere parole (4+ lettere) della risposta o della citazione.
// Le schede non ancora riviste stanno in hint-da-rivedere.json: l'elenco può solo accorciarsi.
const STOPWORDS = new Set([
  "alla", "alle", "allo", "anche", "aver", "come", "dalla", "dalle", "degli", "dell", "della", "delle", "dello", "dopo",
  "film", "nell", "nella", "nelle", "prima", "quella", "quello", "questa", "questo", "sono",
]);
const words = (text: string) =>
  new Set((text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !STOPWORDS.has(w)));
const hintLeaks = (it: (typeof items)[number]) => {
  const secret = words(`${it.author} ${it.quote}`);
  return [...words(`${it.hint_short} ${it.hint_more}`)].filter((w) => secret.has(w));
};
const toReview = new Set<string>(JSON.parse(readFileSync("scripts/hint-da-rivedere.json", "utf8")));

// Invarianti extra
const ids = new Set<string>();
const authorsSeen = new Set<string>();

items.forEach((it) => {
  if (ids.has(it.id)) {
    ok = false; errors.push(`ID duplicato: ${it.id}`);
  } else ids.add(it.id);

  if (new Set(it.choices).size !== 4) {
    ok = false; errors.push(`Scelte duplicate nell'item ${it.id}`);
  }
  if (it.choices[it.correctIndex] !== it.author) {
    ok = false; errors.push(`Autore non coincide con la scelta corretta in ${it.id}`);
  }
  if (it.sensitive && it.spiciness === 0) {
    ok = false; errors.push(`Item ${it.id} è sensitive ma spiciness=0`);
  }
  const leaks = hintLeaks(it);
  if (leaks.length > 0 && !toReview.has(it.id)) {
    ok = false; errors.push(`L'hint di ${it.id} contiene parole della risposta o della citazione: ${leaks.join(", ")}`);
  }
  if (leaks.length === 0 && toReview.has(it.id)) {
    ok = false; errors.push(`L'hint di ${it.id} è a posto: toglilo da scripts/hint-da-rivedere.json`);
  }
  // Nota: Autori corretti unici non obbligatorio -> solo warning
  if (authorsSeen.has(it.author)) {
    console.warn(`Warning: autore corretto già presente: ${it.author}`);
  } else {
    authorsSeen.add(it.author);
  }
});

toReview.forEach((id) => {
  if (!ids.has(id)) {
    ok = false; errors.push(`scripts/hint-da-rivedere.json cita un ID inesistente: ${id}`);
  }
});

if (!ok) {
  console.error("\nERRORI:");
  errors.forEach((e) => console.error("- " + e));
  process.exit(1);
} else {
  console.log(`OK: ${items.length} item validi. Hint ancora da rivedere: ${toReview.size}.`);
}


