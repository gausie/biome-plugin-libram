import {
  ast,
  createMutation,
  defineRule,
  factory,
  registerDiagnostic,
} from "@biomejs/runtime/plugin";

import {
  classes,
  effects,
  familiars,
  items,
  locations,
  monsters,
  paths,
  skills,
} from "../generated/index.js";

const data = {
  classes,
  effects,
  familiars,
  items,
  locations,
  monsters,
  paths,
  skills,
};

// Minimum length of substrings before checking for matches.
const SUBSTRING_MIN_LENGTH = 5;

const TAGS = [
  ["class", "classes"],
  ["effect", "effects"],
  ["familiar", "familiars"],
  ["item", "items"],
  ["location", "locations"],
  ["monster", "monsters"],
  ["path", "paths"],
  ["skill", "skills"],
];

// Building the prefix/suffix maps is the expensive part, so only do it for a
// tag once a file actually uses it.
const cache = new Map();
function load(plural) {
  let info = cache.get(plural);
  if (info) return info;

  const { names, encoded } = data[plural];
  // Some names differ only in case (spider queen and Spider Queen), so an
  // exact match must win over the lowercase lookup.
  const exact = new Set(names);
  const caseMap = new Map(names.map((s) => [s.toLowerCase(), s]));
  const prefixSuffix = new Map();
  for (const element of names) {
    const lower = element.toLowerCase();
    for (let i = SUBSTRING_MIN_LENGTH; i < element.length; i++) {
      for (const sub of [lower.slice(element.length - i), lower.slice(0, i)]) {
        let set = prefixSuffix.get(sub);
        if (!set) {
          set = new Set();
          prefixSuffix.set(sub, set);
        }
        set.add(element);
      }
    }
  }
  info = { exact, caseMap, prefixSuffix, encoded };
  cache.set(plural, info);
  return info;
}

const byTag = new Map();
for (const [singular, plural] of TAGS) {
  byTag.set(singular, { plural, isPlural: false });
  byTag.set(plural, { plural, isPlural: true });
}

const escapeComma = (s) => s.replaceAll(",", "\\,");

const lineBreak = (s) => s.slice(s.lastIndexOf("\n"));

// Splits a template into its names and the whitespace around them, and
// renders names back in canonical layout. A plural list is either on one line
// ("a, b") or broken across lines, in which case the line breaks, indentation
// and a trailing comma before the closing line are kept.
function parseLayout(raw, isPlural) {
  const [, lead, body, trail] = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!isPlural) return { segments: [body], render: ([s]) => s };

  const list = body.replace(/\s*(?<!(?<!\\)\\),$/, "");
  const trailingComma = list !== body;
  const parts = list.split(/(\s*(?<!(?<!\\)\\),\s*)/);
  const segments = parts.filter((_, i) => i % 2 === 0);
  const separators = parts
    .filter((_, i) => i % 2 === 1)
    .map((sep) => {
      const after = sep.slice(sep.indexOf(",") + 1);
      return after.includes("\n") ? `,${lineBreak(after)}` : ", ";
    });
  const opening = lead.includes("\n") ? lineBreak(lead) : "";
  const closing = trail.includes("\n")
    ? (trailingComma ? "," : "") + lineBreak(trail)
    : "";

  return {
    segments,
    render: (names) =>
      opening +
      names.map((n, i) => (i === 0 ? n : separators[i - 1] + n)).join("") +
      closing,
  };
}

export const verifyConstants = defineRule({
  query: ast("JS_TEMPLATE_EXPRESSION"),
  run(node) {
    const tag = node.tag;
    if (tag?.kind !== "JS_IDENTIFIER_EXPRESSION") return;
    if (!tag.text.startsWith("$")) return;
    const tagInfo = byTag.get(tag.text.slice(1));
    if (!tagInfo) return;

    // For now just don't check constants if they contain other template literal expressions
    const elements = node.elements;
    if (elements.length !== 1) return;
    const [chunk] = elements;
    if (chunk.kind !== "JS_TEMPLATE_CHUNK_ELEMENT") return;
    const token = chunk.token("templateChunkToken");
    if (!token) return;

    const { isPlural, plural } = tagInfo;
    const { exact, caseMap, prefixSuffix, encoded } = load(plural);

    const raw = token.text;
    const layout = parseLayout(raw, isPlural);
    const { segments } = layout;

    // Biome only allows one fix per diagnostic and every fix here rewrites the
    // same token, so each problem gets its own diagnostic and the last one
    // carries a single fix for the whole template.
    const problems = [];
    const fixed = segments.map((segmentRaw) => {
      const segment = isPlural
        ? segmentRaw.replaceAll(/(?<!\\)\\,/g, ",")
        : segmentRaw;
      const out = (s) => (isPlural ? escapeComma(s) : s);
      if (exact.has(segment)) return segmentRaw;
      const lower = segment.toLowerCase();
      const proper = caseMap.get(lower);

      if (proper !== undefined) {
        if (segment !== proper) {
          problems.push(
            `Enumerated value name "${segment}" should be capitalized "${proper}".`,
          );
          return out(proper);
        }
        return segmentRaw;
      }

      const decoded = encoded[lower];
      if (decoded !== undefined) {
        problems.push(
          `Enumerated value "${segment}" has HTML entities; should be "${decoded}".`,
        );
        return out(decoded);
      }

      const candidates = [...(prefixSuffix.get(lower) ?? [])];
      if (candidates.length > 1) {
        problems.push(
          `Ambiguous value name "${segment}". Did you mean one of: ${candidates
            .map((c) => `"${c}"`)
            .join(", ")}?`,
        );
        return segmentRaw;
      }
      if (candidates.length === 1) {
        problems.push(
          `Enumerated value "${segment}" should be "${candidates[0]}".`,
        );
        return out(candidates[0]);
      }
      if (segment !== "") {
        problems.push(`Unrecognized enumerated value name "${segment}".`);
      }
      return segmentRaw;
    });

    const fixedText = layout.render(fixed);
    if (raw !== layout.render(segments)) {
      problems.push(
        isPlural
          ? "Enumerated value constants should be separated by a comma and a space or a line break."
          : "Enumerated value constant should not have surrounding whitespace.",
      );
    }
    if (problems.length === 0) return;

    let fix;
    if (fixedText !== raw) {
      const mutation = createMutation(node);
      mutation.replaceToken(token, factory.token("TEMPLATE_CHUNK", fixedText));
      fix = {
        mutation,
        message: `Change to \`${fixedText}\``,
        kind: "safe",
      };
    }

    problems.forEach((message, i) => {
      registerDiagnostic(
        chunk,
        "error",
        message,
        i === problems.length - 1 ? fix : undefined,
      );
    });
  },
});
