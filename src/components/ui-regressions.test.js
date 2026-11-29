import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("Tailwind loads the semantic color theme used by portaled menus", async () => {
  const [globals, config] = await Promise.all([
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../../tailwind.config.ts", import.meta.url), "utf8"),
  ]);

  assert.match(globals, /@config\s+"\.\.\/\.\.\/tailwind\.config\.ts"/);
  assert.match(globals, /--popover:/);
  assert.match(config, /popover:\s*\{/);
});

test("car edit actions share their grid column without overflowing", async () => {
  const settings = await readFile(new URL("../app/settings/page.tsx", import.meta.url), "utf8");
  const editActions = settings.slice(settings.indexOf("{editingId ? ("), settings.indexOf(") : (", settings.indexOf("{editingId ? (")));

  assert.doesNotMatch(editActions, /className="w-full"/);
  assert.equal((editActions.match(/className="min-w-0 flex-1"/g) ?? []).length, 2);
});
