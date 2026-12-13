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

type Named = { id: number; name: string; ambiguous?: boolean };

// Each list is used by the rule as $<tag> for one name and $<plural> for many.
const sources = [
  { plural: "classes", tag: "class", entity: AscensionClass },
  { plural: "effects", tag: "effect", entity: Effect },
  { plural: "familiars", tag: "familiar", entity: Familiar },
  { plural: "items", tag: "item", entity: Item },
  { plural: "locations", tag: "location", entity: Location, orderBy: "name" },
  { plural: "monsters", tag: "monster", entity: Monster },
  { plural: "paths", tag: "path", entity: Path },
  { plural: "skills", tag: "skill", entity: Skill },
] as const;

await fs.mkdir(OUT, { recursive: true });

for (const source of sources) {
  const { plural, tag, entity } = source;
  const orderBy = "orderBy" in source ? source.orderBy : "id";
  const records: Named[] = await em.findAll(entity, {
    orderBy: { [orderBy]: "ASC" },
  });
  const raw = records.map((r) => (r.ambiguous ? `[${r.id}]${r.name}` : r.name));
  const decoded = raw.map((s) => decodeHTML(s));
  const names = ["none", ...decoded];
  // Only the encoded spellings that occur in the data, so the rule can still
  // fix them without shipping an entity decoder.
  const encoded = Object.fromEntries(
    raw
      .map((s, i) => [s.toLowerCase(), decoded[i]])
      .filter(([, d], i) => d !== raw[i]),
  );
  await fs.writeFile(
    join(OUT, `${plural}.js`),
    `export const tag = ${JSON.stringify(tag)};\n` +
      `export const names = ${JSON.stringify(names)};\n` +
      `export const encoded = ${JSON.stringify(encoded)};\n`,
  );
}

await fs.writeFile(
  join(OUT, "index.js"),
  `${sources
    .map(({ plural }) => `export * as ${plural} from "./${plural}.js";`)
    .join("\n")}\n`,
);
