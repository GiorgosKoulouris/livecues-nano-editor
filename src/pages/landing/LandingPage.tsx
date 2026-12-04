import { t, type StringKey } from '../../strings';
import { classNames } from '../../ui/classNames';
import keys from '../../ui/Key.module.css';
import { Lockup } from '../../ui/Lockup';
import { UpdateNotice } from '../UpdateNotice';
import { Version } from '../Version';
import styles from './Landing.module.css';
import { CREDITS, OTHER_APPS, type NamedLink } from './links';

type LandingPageProps = {
  /** Whether the browser has Web Bluetooth. */
  supported: boolean;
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

export function LandingPage({ supported }: LandingPageProps) {
  return (
    <main className={styles.landing}>
      <title>{t('landing.title')}</title>
      <UpdateNotice corner />
      <header>
        <h1 className={styles.heading}>
          <Lockup />
        </h1>
        <p className={styles.text}>{t('app.tagline')}</p>
      </header>
      {!supported && <p className={styles.text}>{t('landing.unsupported')}</p>}
      <div className={styles.keys}>
        {supported && <KeyLink href={`${base}editor/`} lit label="landing.openEditor" />}
        {/* Lit when it is the only way in, as on the editor's Connect screen. */}
        <KeyLink href={`${base}editor/?demo`} lit={!supported} label="landing.tryDemo" />
      </div>
      <p className={styles.warning}>{t('landing.backup')}</p>
      <p className={styles.text}>{t('landing.experimental')}</p>
      <p className={styles.text}>{t('landing.privacy')}</p>
      <LinkList
        title="landing.credits"
        links={[...CREDITS, { name: 'landing.notices', href: `${base}THIRD_PARTY_NOTICES.md` }]}
      />
      <LinkList title="landing.otherApps" links={OTHER_APPS} />
      <footer className={styles.footer}>
        <span>{t('landing.disclaimer')}</span>
        <Version />
      </footer>
    </main>
  );
}
