// Public API of the dashboard feature. Other features import from here only.
export { default as DashboardScreen } from './screens/DashboardScreen';
export { default as AnalyticsScreen } from './screens/AnalyticsScreen';
export { getMarginStatus } from './domain/marginDashboard';
export type { MarginStatus } from './domain/marginDashboard';
