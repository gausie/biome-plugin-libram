# biome-plugin-libram

Biome lint rules for [Libram](https://github.com/loathers/libram). A port of
[eslint-plugin-libram](https://github.com/loathers/eslint-plugin-libram).

Needs Biome 2.6 or later. Biome's JavaScript plugins are a developer preview, so
expect breakage between Biome releases.

## Usage

```
npm install --save-dev biome-plugin-libram
```

```json
{
  "plugins": ["biome-plugin-libram/presets/recommended"]
}
```

or enable rules individually:

```json
{
  "plugins": ["biome-plugin-libram/verifyConstants"]
}
```

Suppress with `// biome-ignore lint/plugin/verifyConstants: reason`.

## Rules

### verifyConstants

Checks the names in `$item`, `$items`, `$effect`, `$effects` and the other
enumerated-type tagged templates against data from
[data-of-loathing](https://github.com/loathers/data-of-loathing). The rule:

- fixes capitalization: `$item\`Seal Tooth\`` becomes `$item\`seal tooth\``
- decodes HTML entities in names
- completes a unique prefix or suffix: `$skill\`Saucestor\`` becomes `$skill\`Saucestorm\``
- lists the candidates when a prefix or suffix is ambiguous
- reports unrecognized names
- normalizes plural separators to `, ` (escape commas within a name as `\,`)

Templates containing `${}` expressions are skipped.

#### Differences from the ESLint rule

- There are no options. Biome plugins can't take any yet.
- Ambiguous names list their candidates in the message instead of offering one
  suggestion per candidate, because a Biome diagnostic carries at most one fix.
- All fixes in a template are applied together by a single fix.
- HTML entities are only recognized in the spellings that appear in the data,
  since the plugin runtime can't load an entity decoder.
- The name data is fixed at publish time. Upgrade the package to pick up new
  items.

## Development

```
npm install
npm run generate   # fetch names from data-of-loathing into generated/
npm test
```
