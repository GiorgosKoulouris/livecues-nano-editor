import { Fragment, type ReactNode } from 'react';
import { t, type StringKey } from '../../strings';
import { classNames } from '../../ui/classNames';
import keys from '../../ui/Key.module.css';
import { Lockup } from '../../ui/Lockup';
import { StateChip } from '../../ui/StateChip';
import { experimental } from '../editor/experimental';
import { UpdateNotice } from '../UpdateNotice';
import { Version } from '../Version';
import styles from './Landing.module.css';
import { CREDITS, OTHER_APPS, PROJECT_LINKS, type NamedLink } from './links';
import { useSituation, type Situation } from './situation';

type LandingPageProps = {
  situation: Situation;
};

const base = import.meta.env.BASE_URL;

/** A link with the face of a Key: it goes to another page, so it is not a button. */
function KeyLink({ href, lit, label }: { href: string; lit: boolean; label: StringKey }) {
  return (
    <a href={href} className={classNames(keys.key, lit ? keys.lit : keys.normal, styles.keyLink)}>
      {t(label)}
    </a>
  );
}

/** A caution that stands out from the description around it. */
function Notice({
  word,
  text,
  children,
}: {
  word: StringKey;
  text: StringKey;
  children?: ReactNode;
}) {
  return (
    <div className={styles.notice}>
      <StateChip shape="triangle" tone="amber" word={t(word)} />
      <p className={styles.text}>{t(text)}</p>
      {children}
    </div>
  );
}

const NEEDS = [
  'landing.need.browser',
  'landing.need.bluetooth',
  'landing.need.pedal',
  'landing.need.cloud',
] as const;

/** What connecting takes, with the backup advice beside it. */
function Prerequisites() {
  return (
    <section className={styles.need}>
      <h2 id="need" className="legend">
        {t('landing.need.title')}
      </h2>
      <ul className={styles.needs} aria-labelledby="need">
        {NEEDS.map((need) => (
          <li key={need}>{t(need)}</li>
        ))}
      </ul>
      <p className={styles.warning}>{t('landing.backup')}</p>
    </section>
  );
}

function HelpLink() {
  return <a href={`${base}help/`}>{t('landing.help')}</a>;
}

/** A link to another site: it opens in a new tab, and says so to eyes and screen readers. */
function ExternalLink({ name, href }: NamedLink) {
  return (
    <a className={styles.external} href={href} target="_blank" rel="noreferrer">
      {t(name)}{' '}
      <svg className={styles.away} viewBox="0 0 10 10" aria-hidden="true">
        <path d="M2 8 8 2M3 2h5v5" />
      </svg>
      <span className="visually-hidden">{t('landing.newTab')}</span>
    </a>
  );
}

function ExternalLinks({ links }: { links: NamedLink[] }) {
  return (
    <ul className={styles.links}>
      {links.map((link) => (
        <li key={link.href}>
          <ExternalLink {...link} />
        </li>
      ))}
    </ul>
  );
}

function Credits() {
  const separator = (index: number) => {
    if (index === 0) return null;
    return t(index === CREDITS.length - 1 ? 'landing.credits.and' : 'landing.credits.comma');
  };
  return (
    <p className={styles.text}>
      {t('landing.credits.before')}
      {CREDITS.map((credit, index) => (
        <Fragment key={credit.href}>
          {separator(index)}
          <ExternalLink {...credit} />
        </Fragment>
      ))}
      {t('landing.credits.after')}
    </p>
  );
}

/** The landing page for whoever is looking at it now. */
export function Landing() {
  return <LandingPage situation={useSituation()} />;
}

export function LandingPage({ situation }: LandingPageProps) {
  const ready = situation === 'ready';
  const unsupported = situation === 'unsupported';
  return (
    <div className={styles.landing}>
      <title>{t('landing.title')}</title>
      <UpdateNotice corner />
      <main className={styles.zones}>
        <div className={styles.zone}>
          <header>
            <h1 className={styles.heading}>
              <Lockup />
            </h1>
            <p className={styles.text}>{t('app.tagline')}</p>
          </header>
          <p className={styles.pitch}>{t('landing.pitch')}</p>
        </div>
        <div className={styles.zone}>
          {situation === 'narrow' ? (
            <>
              <Notice word="landing.narrow.word" text="landing.narrow">
                <p className={classNames('readout', styles.address)}>
                  {new URL(base, window.location.origin).href}
                </p>
              </Notice>
              <p className={styles.text}>
                <HelpLink />
              </p>
            </>
          ) : (
            <>
              {unsupported && <Notice word="landing.unsupported.word" text="landing.unsupported" />}
              {/* Side by side, so that the list does not push the keys off the first screen. */}
              <div className={styles.start}>
                {ready && <Prerequisites />}
                <div className={styles.ways}>
                  <div className={styles.keys}>
                    {ready && <KeyLink href={`${base}editor/`} lit label="landing.openEditor" />}
                    {/* Lit when it is the only way in, as on the editor's Connect screen. */}
                    <div className={styles.demo}>
                      <KeyLink
                        href={`${base}editor/?demo`}
                        lit={unsupported}
                        label="landing.tryDemo"
                      />
                      <p className={styles.keyNote}>{t('landing.demo.noPedal')}</p>
                    </div>
                  </div>
                  <HelpLink />
                </div>
              </div>
            </>
          )}
        </div>
        <div className={styles.zone}>
          {experimental.size > 0 && (
            <p className={styles.text}>
              {t('landing.experimental')}{' '}
              <a href={`${base}help/#experimental`}>{t('landing.experimental.help')}</a>
            </p>
          )}
          <p className={styles.text}>{t('landing.privacy')}</p>
          <Credits />
          <p className={styles.text}>
            <a href={`${base}THIRD_PARTY_NOTICES.md`}>{t('landing.notices')}</a>
          </p>
          <section>
            <h2 className="legend">{t('landing.otherApps')}</h2>
            <ExternalLinks links={OTHER_APPS} />
          </section>
        </div>
      </main>
      <footer className={styles.footer}>
        <span>{t('landing.disclaimer')}</span>
        <ExternalLinks links={PROJECT_LINKS} />
        <HelpLink />
        <Version />
      </footer>
    </div>
  );
}
