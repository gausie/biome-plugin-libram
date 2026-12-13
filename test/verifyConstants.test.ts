import { spawnSync } from "node:child_process";
import { cpSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { beforeAll, expect, test } from "vitest";

const root = join(import.meta.dirname, "..");
// The rule imports ../generated, so it runs from a copy next to a small fixed
// dataset. Snapshots then don't change when the game data does.
const project = join(import.meta.dirname, "project");
const fixture = join(project, "fixtures", "constants.ts");
const biome = join(root, "node_modules", ".bin", "biome");

beforeAll(() => {
  cpSync(join(root, "rules"), join(project, "rules"), { recursive: true });
});

function lint(...args: string[]) {
  return spawnSync(biome, ["lint", "--only=plugin", ...args], {
    cwd: project,
    encoding: "utf-8",
    input: readFileSync(fixture, "utf-8"),
  });
}

test("reports problems", () => {
  const { stdout } = lint("--reporter=github", fixture);
  const lines = stdout
    .split("\n")
    .filter((l) => l.startsWith("::"))
    .map((l) => l.replace(fixture, relative(project, fixture)));
  expect(lines).toMatchSnapshot();
});

test("fixes what it can", async () => {
  const { stdout } = lint(
    "--write",
    `--stdin-file-path=${relative(project, fixture)}`,
  );
  await expect(stdout).toMatchFileSnapshot(
    join(project, "fixtures", "constants.fixed.ts"),
  );
});
