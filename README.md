# PlateCost

<p align="center">
  <img src="assets/images/icon.png" alt="PlateCost app icon" width="120" />
</p>

PlateCost is an offline-first Expo and React Native app for food businesses. It helps owners calculate dish costs, compare margins across sales channels, and evaluate selling prices.

Business data is stored locally in SQLite. The current app requires no account or backend.

## Contents

- [Features](#features)
- [Technology](#technology)
- [Getting started](#getting-started)
- [Project structure](#project-structure)
- [Data and costing](#data-and-costing)
- [Backup and restore](#backup-and-restore)
- [Localization](#localization)
- [Testing](#testing)
- [Development notes](#development-notes)
- [License](#license)

## Features

### Costing and pricing

- Calculate food, labor, overhead, and packaging costs per dish.
- View dish price, profit, margin, and status by sales channel.
- Explore target-margin prices and live what-if price changes.
- Review the effect of ingredient and packaging price changes.
- Estimate monthly break-even sales using expenses and planned dish sales.

### Business setup

- Track ingredient prices, usable yield, unit conversions, favourites, and price history.
- Configure packaging and assign it to dishes across selected sales channels.
- Create recipes and sub-recipes while preventing circular recipe links.
- Set up dine-in, takeaway, delivery, online, and custom sales channels with their fees.
- Configure currency, language, units, waste, tax, target margin, and rounding.
- Get started with onboarding, starter ingredients, and a first dish.

### Data and exports

- Back up and restore validated JSON data.
- Export recipe cost sheets as PDF.
- Use core features offline without an account or network service.

## Technology

| Area | Technology |
| --- | --- |
| App platform | Expo SDK 58, React Native 0.88, React 19 |
| Navigation | Expo Router |
| Language | TypeScript with strict mode |
| Styling | NativeWind and Tailwind CSS |
| Local database | Expo SQLite and Drizzle ORM |
| Cost calculations | Decimal.js |
| Localization | i18next and Expo Localization |
| Lists | FlashList |
| Tests | Vitest |

## Getting started

### Requirements

- Node.js and npm
- An Android or iOS simulator, or an Expo-compatible device

No backend database or external API configuration is required.

### Install and run

```bash
npm install
npm start
```

To start a specific target:

```bash
npm run android
npm run ios
npm run web
```

Install Expo native modules with Expo's version-aware installer:

```bash
npx expo install <package>
```

### Available scripts

| Command | Description |
| --- | --- |
| `npm start` | Start the Expo development server |
| `npm run android` | Start the Android development target |
| `npm run ios` | Start the iOS development target |
| `npm run web` | Start the web target |
| `npm run lint` | Run Expo ESLint |
| `npm test` | Run the Vitest suite once |

## Project structure

```text
app/                         Expo Router route files
src/
  core/
    cache/                   Database revision and cache invalidation
    costing/                 Costing, currency, unit, cycle, and break-even logic
    db/                      SQLite client, schema, and migrations
  features/
    backup/                  JSON backup, restore, and PDF exports
    breakeven/               Monthly expense and break-even features
    channels/                Sales channel functionality
    dashboard/               Margin dashboard and analytics
    expenses/                Monthly expense repository
    impact/                  Price-change impact calculations and screen
    ingredients/             Ingredient screens, components, and repository
    onboarding/              First-run setup and starter templates
    packaging/               Packaging screens, components, and repository
    pricing/                 What-if price screen
    recipes/                 Recipe and sub-recipe management
    settings/                Application settings and sales channels
  shared/
    i18n/                    English and Filipino translations
    lib/                     Shared hooks and utilities
    theme/                   Theme colors and gradients
    ui/                      Reusable UI components
```

### Architecture guidelines

- Keep route files under `app/` thin; screens and business logic belong in `src/`.
- Organize feature screens and repositories under `src/features/<feature>/`.
- Expose shared feature behavior through its `index.ts` public API.
- Keep pure financial formulas in `src/core/costing/` or feature `domain/` folders.
- Use repositories for database reads and writes; screens and hooks should not query Drizzle directly.
- Store money in integer minor units and use `decimal.js` for derived calculations.
- Convert quantities to base units such as grams, milliliters, or pieces.

## Data and costing

The app creates a local SQLite database named `platecost.db`. Its schema includes:

- Ingredients and unit conversions
- Ingredient purchase-price history
- Recipes, sub-recipes, and recipe items
- Packaging items and channel-specific recipe packaging
- Sales channels and channel prices
- Global settings
- Expenses and monthly sales plans
- Onboarding and backup metadata

Forward-only database migrations run before the app becomes interactive. They are located in `src/core/db/migrations/`.

Costing covers ingredient cost per usable base unit, waste-adjusted ingredient and sub-recipe costs, labor and overhead per portion, channel-specific packaging, optional tax, channel fees, profit and margin, suggested prices, and monthly break-even plate counts. These calculations live in core costing modules rather than UI components.

## Backup and restore

JSON backups contain database records and application settings, including currency, unit system, tax settings, channels, packaging, recipes, expenses, and sales plans.

- Export uses the device share sheet.
- Restore can merge compatible records.
- Existing records and current settings take precedence in conflicts.
- Validation rejects malformed or unsupported files.
- Backup files contain business data and remain under the user's control.
- Recipe images are not included in JSON backups.

PDF cost sheets can be generated for individual recipes and include food and packaging cost information.

## Localization

The bundled app languages are English and Filipino/Tagalog. Locale-specific currency and number formatting, unit settings, and RTL-ready layout conventions are also supported.

Add user-facing text to the i18n files rather than hard-coding it in screens.

## Testing

Run the test suite:

```bash
npm test
```

Tests cover costing, units, money, packaging, channels, suggested prices, cycles, migrations, margin analytics, monthly break-even calculations, backup formats, and localization.

Recommended checks before submitting changes:

```bash
npm run lint
npx tsc --noEmit
npm test
```

## Development notes

- Expo Router is configured in `app.json`; native `ios/` and `android/` directories are not needed for normal managed-workflow development.
- NativeWind styles are compiled from `src/` and `app/`.
- Install Expo modules with `npx expo install`.
- The app targets Android and also supports web.
- `patch-package` applies package patches during `postinstall`.

## License

See [LICENSE](LICENSE).
