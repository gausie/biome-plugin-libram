// Biome runs plugins in Boa, which can't import JSON, read files or load
// `entities`, so the name lists are baked into JS modules with entities
// already decoded.

import fs from "node:fs/promises";
import { join } from "node:path";
import {
  AscensionClass,
  createClient,
  Effect,
  Familiar,
  Item,
  Location,
  Monster,
  Path,
  Skill,
} from "data-of-loathing";
import { decodeHTML } from "entities";

const OUT = join(import.meta.dirname, "..", "generated");

const client = createClient();
await client.load();
const em = client.query;

type Named = { name: string };
type MaybeAmbiguous = Named & { id: number; ambiguous: boolean };

const named = (records: Named[]) => records.map((r) => r.name);
const namedWithAmbiguous = (records: MaybeAmbiguous[]) =>
  records.map((r) => (r.ambiguous ? `[${r.id}]${r.name}` : r.name));

const lists: Record<string, string[]> = {
  classes: named(await em.findAll(AscensionClass, { orderBy: { id: "ASC" } })),
  effects: namedWithAmbiguous(
    await em.findAll(Effect, { orderBy: { id: "ASC" } }),
  ),
  familiars: named(await em.findAll(Familiar, { orderBy: { id: "ASC" } })),
  items: namedWithAmbiguous(await em.findAll(Item, { orderBy: { id: "ASC" } })),
  locations: named(await em.findAll(Location, { orderBy: { name: "ASC" } })),
  monsters: namedWithAmbiguous(
    await em.findAll(Monster, { orderBy: { id: "ASC" } }),
  ),
  paths: named(await em.findAll(Path, { orderBy: { id: "ASC" } })),
  skills: namedWithAmbiguous(
    await em.findAll(Skill, { orderBy: { id: "ASC" } }),
  ),
};

await fs.mkdir(OUT, { recursive: true });

for (const [plural, raw] of Object.entries(lists)) {
  const names = ["none", ...raw.map((s) => decodeHTML(s))];
  // Only the encoded spellings that occur in the data, so the rule can still
  // fix them without shipping an entity decoder.
  const encoded = Object.fromEntries(
    raw
      .filter((s) => decodeHTML(s) !== s)
      .map((s) => [s.toLowerCase(), decodeHTML(s)]),
  );
  await fs.writeFile(
    join(OUT, `${plural}.js`),
    `export const names = ${JSON.stringify(names)};\n` +
      `export const encoded = ${JSON.stringify(encoded)};\n`,
  );
}

await fs.writeFile(
  join(OUT, "index.js"),
  `${Object.keys(lists)
    .map((plural) => `export * as ${plural} from "./${plural}.js";`)
    .join("\n")}\n`,
);
