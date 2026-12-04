import { t } from '../strings';

/** The version in each page's footer. */
export function Version() {
  return <span data-testid="version">{t('app.version', { version: __APP_VERSION__ })}</span>;
}
