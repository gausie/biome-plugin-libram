import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, test } from "vitest";

const root = join(import.meta.dirname, "..");
const fixture = join(import.meta.dirname, "fixtures", "constants.ts");
const biome = join(root, "node_modules", ".bin", "biome");

function lint(...args: string[]) {
  return spawnSync(biome, ["lint", "--only=plugin", ...args], {
    cwd: root,
    encoding: "utf-8",
    input: readFileSync(fixture, "utf-8"),
  });
}

test("reports problems", () => {
  const { stdout } = lint("--reporter=github", fixture);
  const lines = stdout
    .split("\n")
    .filter((l) => l.startsWith("::"))
    .map((l) => l.replace(fixture, relative(root, fixture)));
  expect(lines).toMatchSnapshot();
});

test("fixes what it can", async () => {
  const { stdout } = lint(
    "--write",
    `--stdin-file-path=${relative(root, fixture)}`,
  );
  await expect(stdout).toMatchFileSnapshot(
    join(import.meta.dirname, "fixtures", "constants.fixed.ts"),
  );
});
