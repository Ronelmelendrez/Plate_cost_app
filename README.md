# PlateCost

PlateCost is an offline-first Expo/React Native app for food businesses. It helps owners calculate true dish costs, compare margins across sales channels, and evaluate selling prices using ingredients, yield, waste, labor, overhead, packaging, taxes, and platform fees.

The app stores all business data locally in SQLite and has no account or backend in the current implementation.

## Key Features

- **Margin dashboard:** View dish price, food cost, packaging cost, profit, margin, and Low/Close/Good status for a selected sales channel.
- **Analytics:** Review average, lowest, and highest margins plus the number of dishes below the target margin.
- **Monthly snapshot:** Add expenses and dish sales plans to estimate monthly break-even sales.
- **Ingredient library:** Track purchase quantities and prices, usable yield, favourites, unit conversions, and price history.
- **Packaging library:** Configure pack prices and pieces per pack, then assign packaging to dishes for all channels or selected channels.
- **Recipe builder:** Add ingredients or sub-recipes, prevent circular recipe links, and calculate food cost and packaging cost separately.
- **What-if pricing:** Adjust a channel price live and calculate a target margin-based suggested price.
- **Price-change impact:** Review dishes affected by ingredient or packaging price changes.
- **Sales channels:** Configure Dine-in, Takeaway, Delivery app, Online order, or custom channels with commission and payment fees.
- **Onboarding:** Set up starter ingredients and build a first dish.
- **Global settings:** Change locale, app language, currency, unit system, cup size, tablespoon size, waste, target margin, tax, and rounding behavior.
- **Backup and restore:** Export and merge validated JSON backups, and export recipe cost sheets as PDF.
- **Offline by design:** No network service or account is required for core use.

## Technology

- Expo SDK 58
- React Native 0.88
- React 19
- Expo Router with file-based routes
- TypeScript with strict mode
- NativeWind and Tailwind CSS
- Expo SQLite with Drizzle ORM
- Decimal.js for exact decimal costing
- i18next and Expo Localization
- FlashList for large lists
- Vitest for domain and repository tests

## Requirements

- Node.js
- npm
- An Android/iOS simulator or Expo-compatible device

No backend database or external API configuration is required.

## Getting Started

Install dependencies:

```bash
npm install
```

Start the Expo development server:

```bash
npm start
```

Platform-specific launch commands:

```bash
npm run android
npm run ios
npm run web
```

The project also supports the standard Expo commands:

```bash
npx expo start
npx expo install <package>
npx expo lint
npx tsc --noEmit
```

Use `npx expo install <package>` rather than plain package installation for Expo native modules so Expo can resolve SDK-compatible versions.

## Available Scripts

| Command | Description |
| --- | --- |
| `npm start` | Start the Expo development server |
| `npm run android` | Start the Android development target |
| `npm run ios` | Start the iOS development target |
| `npm run web` | Start the web target |
| `npm run lint` | Run Expo ESLint |
| `npm test` | Run the Vitest suite once |

## Architecture

The codebase follows feature-based organization:

```text
app/                         Thin Expo Router route files
src/
  core/
    cache/                   Database revision and cache invalidation
    costing/                 Pure costing, currency, unit, cycle, and break-even logic
    db/                      SQLite client, schema, and migrations
  features/
    backup/                  JSON backup, restore, reminders, and PDF sheets
    breakeven/               Monthly expense and break-even calculations
    channels/                Channel-related exports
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
    lib/                     Shared React hooks and utilities
    theme/                   Theme colors and gradients
    ui/                      Reusable UI primitives
```

### Architectural Rules

- Route files under `app/` should re-export screens and avoid business logic.
- Feature screens and repositories live under `src/features/<feature>/`.
- Features expose shared behavior through their `index.ts` public API.
- Pure financial formulas live under `src/core/costing/` or feature `domain/` folders.
- Screens and hooks do not execute raw SQL or Drizzle queries directly.
- Repositories perform database reads and writes.
- Money is stored in integer minor units and derived calculations use `decimal.js`.
- Quantities are converted to base units such as grams, milliliters, or pieces.

## Local Data

The app creates a local SQLite database named `platecost.db`.

The schema includes:

- Ingredients and unit conversions
- Ingredient purchase-price history
- Recipes, sub-recipes, and recipe items
- Packaging items and channel-specific recipe packaging
- Sales channels and channel prices
- Global settings
- Expenses and monthly sales plans
- Onboarding and backup metadata

Database migrations are forward-only and run before the app becomes interactive. The migration system is implemented in `src/core/db/migrations/`.

## Costing Model

Key calculations include:

- Ingredient cost per usable base unit
- Waste-adjusted ingredient and sub-recipe costs
- Labor and overhead cost per portion
- Channel-specific packaging cost
- Net price after optional tax
- Channel commission and payment fees
- Profit and margin per dish
- Target-margin suggested prices
- Monthly break-even plate count

Money, unit, waste, tax, and rounding behavior are handled through the core costing modules rather than inside UI components.

## Backup and Restore

JSON backups contain database records and application settings such as currency, unit system, tax settings, channels, packaging, recipes, expenses, and sales plans.

Backup behavior:

- Export uses the share sheet.
- Restore can merge compatible backup records.
- Existing records and current settings win conflicts.
- Backup validation rejects malformed or unsupported files.
- Backup files contain business data and are controlled entirely by the user.
- Recipe images are omitted from JSON backups.

PDF cost sheets are generated for individual recipes and include food and packaging cost information.

## Localization

The current bundled app languages are:

- English
- Filipino/Tagalog

The app also stores locale-specific currency, number formatting, unit settings, and RTL-ready layout conventions. Text should be added to the i18n files rather than hard-coded in screens.

## Testing

Run all tests:

```bash
npm test
```

The suite covers costing, units, money, packaging, channels, suggested prices, cycles, migrations, margin analytics, monthly break-even calculations, backup formats, and localization.

Recommended checks before submitting changes:

```bash
npm run lint
npx tsc --noEmit
npm test
```

## Development Notes

- Expo Router is configured in `app.json`; native `ios/` and `android/` directories are not needed for normal managed-workflow development.
- NativeWind styles are compiled from `src/` and `app/`.
- Expo modules should be installed with `npx expo install`.
- The app targets Android and also includes web support.
- Current package patches are applied through `patch-package` during `postinstall`.

## License

The repository includes the license text in [LICENSE](LICENSE).
