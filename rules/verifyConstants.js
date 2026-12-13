import {
  ast,
  createMutation,
  defineRule,
  factory,
  registerDiagnostic,
} from "@biomejs/runtime/plugin";

import * as data from "../generated/index.js";

// Minimum length of substrings before checking for matches.
const SUBSTRING_MIN_LENGTH = 5;

const cache = new Map();
function load(list) {
  let info = cache.get(list);
  if (info) return info;

  const { names, encoded } = list;
  // Some names differ only in case (spider queen and Spider Queen), so an
  // exact match must win over the lowercase lookup.
  const exact = new Set(names);
  const lowerNames = names.map((s) => s.toLowerCase());
  const caseMap = new Map(lowerNames.map((s, i) => [s, names[i]]));
  info = { names, lowerNames, exact, caseMap, encoded };
  cache.set(list, info);
  return info;
}

// Names that start or end with the given text. Only reached for names that
// are already wrong, so a scan is cheaper than indexing every substring of
// every name up front.
function partialMatches({ names, lowerNames }, lower) {
  if (lower.length < SUBSTRING_MIN_LENGTH) return [];
  return names.filter((_, i) => {
    const candidate = lowerNames[i];
    return (
      candidate.length > lower.length &&
      (candidate.startsWith(lower) || candidate.endsWith(lower))
    );
  });
}

const lineBreak = (s) => s.slice(s.lastIndexOf("\n"));

const splitWhitespace = (raw) => raw.match(/^(\s*)([\s\S]*?)(\s*)$/).slice(1);

// A layout splits a template into names and renders names back in canonical
// form, so the rule itself never deals with list syntax.
const singleLayout = {
  whitespaceMessage:
    "Enumerated value constant should not have surrounding whitespace.",
  parse(raw) {
    const [, body] = splitWhitespace(raw);
    return { names: [body], render: ([name]) => name };
  },
};

// A list is either on one line ("a, b") or broken across lines, in which case
// the line breaks, indentation and a trailing comma before the closing line
// are kept. Commas inside a name are escaped as "\,".
const listLayout = {
  whitespaceMessage:
    "Enumerated value constants should be separated by a comma and a space or a line break.",
  parse(raw) {
    const [lead, body, trail] = splitWhitespace(raw);
    const list = body.replace(/\s*(?<!(?<!\\)\\),$/, "");
    const trailingComma = list !== body;
    const parts = list.split(/(\s*(?<!(?<!\\)\\),\s*)/);
    const names = parts
      .filter((_, i) => i % 2 === 0)
      .map((s) => s.replaceAll(/(?<!\\)\\,/g, ","));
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
      names,
      render: (names) =>
        opening +
        names
          .map(
            (n, i) =>
              (i === 0 ? "" : separators[i - 1]) + n.replaceAll(",", "\\,"),
          )
          .join("") +
        closing,
    };
  },
};

const byTag = new Map();
for (const [plural, list] of Object.entries(data)) {
  byTag.set(list.tag, { list, layout: singleLayout });
  byTag.set(plural, { list, layout: listLayout });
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

    const info = load(tagInfo.list);
    const { exact, caseMap, encoded } = info;

    const raw = token.text;
    const { names, render } = tagInfo.layout.parse(raw);

    // Biome only allows one fix per diagnostic and every fix here rewrites the
    // same token, so each problem gets its own diagnostic and the last one
    // carries a single fix for the whole template.
    const problems = [];
    const fixed = names.map((name) => {
      if (exact.has(name)) return name;
      const lower = name.toLowerCase();

      const proper = caseMap.get(lower);
      if (proper !== undefined) {
        problems.push(
          `Enumerated value name "${name}" should be capitalized "${proper}".`,
        );
        return proper;
      }

      const decoded = encoded[lower];
      if (decoded !== undefined) {
        problems.push(
          `Enumerated value "${name}" has HTML entities; should be "${decoded}".`,
        );
        return decoded;
      }

      const candidates = partialMatches(info, lower);
      if (candidates.length > 1) {
        problems.push(
          `Ambiguous value name "${name}". Did you mean one of: ${candidates
            .map((c) => `"${c}"`)
            .join(", ")}?`,
        );
        return name;
      }
      if (candidates.length === 1) {
        problems.push(
          `Enumerated value "${name}" should be "${candidates[0]}".`,
        );
        return candidates[0];
      }
      if (name !== "") {
        problems.push(`Unrecognized enumerated value name "${name}".`);
      }
      return name;
    });

    if (raw !== render(names)) {
      problems.push(tagInfo.layout.whitespaceMessage);
    }
    if (problems.length === 0) return;

    const fixedText = render(fixed);
    let fix;
    if (fixedText !== raw) {
      const mutation = createMutation(node);
      mutation.replaceToken(token, factory.token("TEMPLATE_CHUNK", fixedText));
      fix = { mutation, message: `Change to \`${fixedText}\``, kind: "safe" };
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
