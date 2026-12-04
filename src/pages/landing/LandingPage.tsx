import type { ReactNode } from 'react';
import { t, type StringKey } from '../../strings';
import { classNames } from '../../ui/classNames';
import keys from '../../ui/Key.module.css';
import { Lockup } from '../../ui/Lockup';
import { StateChip } from '../../ui/StateChip';
import { UpdateNotice } from '../UpdateNotice';
import { Version } from '../Version';
import styles from './Landing.module.css';
import { CREDITS, OTHER_APPS, type NamedLink } from './links';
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

function LinkList({ title, links }: { title: StringKey; links: NamedLink[] }) {
  return (
    <section>
      <h2 className="legend">{t(title)}</h2>
      <ul className={styles.links}>
        {links.map(({ name, href }) => (
          <li key={name}>
            <a href={href} target="_blank" rel="noreferrer">
              {t(name)}
            </a>
          </li>
        ))}
      </ul>
    </section>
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
    <main className={styles.landing}>
      <title>{t('landing.title')}</title>
      <UpdateNotice corner />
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
        <p className={styles.text}>
          {t('landing.experimental')}{' '}
          <a href={`${base}help/#experimental`}>{t('landing.experimental.help')}</a>
        </p>
        <p className={styles.text}>{t('landing.privacy')}</p>
        <LinkList
          title="landing.credits"
          links={[...CREDITS, { name: 'landing.notices', href: `${base}THIRD_PARTY_NOTICES.md` }]}
        />
        <LinkList title="landing.otherApps" links={OTHER_APPS} />
        <footer className={styles.footer}>
          <span>{t('landing.disclaimer')}</span>
          <HelpLink />
          <Version />
        </footer>
      </div>
    </main>
  );
}
