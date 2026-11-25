# Design lint

Two component usage rules for React JSX and TSX. The package has no runtime dependencies.
Keep token and arbitrary-value checks in `@shadcn/lint` and keep native-control rules in each
app's existing primitive boundary. Run the source rules in the app's normal lint command.

## Install

Use Node 22.13 or newer. Install the pinned [GitHub release](https://github.com/greglum/design-lint/releases/tag/v0.1.0):

```sh
npm install --save-dev https://github.com/greglum/design-lint/releases/download/v0.1.0/greglum-design-lint-0.1.0.tgz
```

Commit the app's lockfile. For local development, run `npm pack` from this repo and install the
resulting file instead.

Create an app-owned `design-usage.mjs`. Key the contracts by the exact import specifier and export,
joined by `#`. Use `#default` for a default export. Add keys for any alternate import paths your
app supports.

```js
import { createDesignLint } from '@greglum/design-lint'

const button = '@/ui/button#Button'

export default createDesignLint({
  labels: { [button]: { max: 35 } },
  actions: {
    [button]: { variantProp: 'variant', primaryVariant: 'primary', defaultVariant: 'primary' },
  },
  regions: {
    '@/ui/dialog#DialogFooter': {
      slot: 'children',
      actions: [button],
      max: 1,
      alternative: 'the secondary variant',
    },
  },
})
```

Add this fragment to the app's Oxlint config. Limit rule activation to product source in apps
with deliberate violations in test or demo fixtures.

```json
{
  "jsPlugins": [{ "name": "design-usage", "specifier": "./design-usage.mjs" }],
  "rules": {
    "design-usage/max-label-length": "error",
    "design-usage/max-primary-actions": "error"
  }
}
```

For ESLint, register the same adapter in flat config:

```js
import usage from './design-usage.mjs'

export default [{
  files: ['**/*.jsx'],
  languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
  plugins: { 'design-usage': usage },
  rules: {
    'design-usage/max-label-length': 'error',
    'design-usage/max-primary-actions': 'error',
  },
}]
```

Use your TypeScript parser for TSX. The test suite runs the same JSX fixture with ESLint 10.15.0 and Oxlint 1.87.0.

## What each rule reads

- **Label length** counts grapheme clusters in literal JSX text and literal string children, after
  collapsing spaces. Entity-encoded JSX text goes to the rendered audit because parser decoding
  differs. Runtime labels, component wrappers, and accessible names need their own
  fixture assertions. Keep labels meaningful and avoid truncating them to meet a count.
- **Primary actions** counts explicit or implicit primary variants within a configured JSX slot.
  It traverses fragments and native wrappers. Each nested configured component owns its own slot.
  It leaves conditional expressions, unknown spreads, lists, and wrapper composition to the
  rendered check. Use a reasoned lint suppression when static markup deliberately shows only one
  action at a time via CSS.
- **Rendered audits** import `collectRenderedUsage` from `@greglum/design-lint/rendered` and
  pass a document or container. Provide `labels: [{ selector, max }]` and
  `regions: [{ name, selector, primary, max }]`. Include the region element under the container.
  The helper reports measured counts and violations. Run it in a modern browser on settled
  fixture states. It reads visible label text, honors nested region boundaries, and relies on
  the consumer's selectors to identify primary actions. It measures the supplied state only.

## Use with shadcn lint

Install [`@shadcn/lint`](https://github.com/shadcn-ui/lint/blob/main/SETUP.md) separately if
your app uses Tailwind v4. Register both plugins in the same linter config. Keep theme paths,
token exceptions, and restyling contracts in the app. Upstream maintains Tailwind class
resolution, color detection, arbitrary values, and variant suggestions. This package adds
component usage limits and works with components styled by any system. Keep native control
restrictions in the consuming app, where the replacement components and exceptions are known.

## Development

Run `npm ci` and `npm test`. Use `npm pack --dry-run` to inspect the release contents. The package
contains the two entry points, this README, and the MIT license.

Sources for the approach include [shadcn's lint rule list](https://github.com/shadcn-ui/lint/blob/main/docs/rules.md),
[Atlassian's primary action guidance](https://atlassian.design/components/button/usage),
[VA.gov's button group guidance](https://design.va.gov/components/button/button-group/#button-labels),
and the [Oxlint](https://oxc.rs/docs/guide/usage/linter/js-plugins.html) and
[ESLint](https://eslint.org/docs/latest/extend/plugins) plugin docs.
