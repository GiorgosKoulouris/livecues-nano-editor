import { useEffect } from 'react';
import { t, type StringKey } from '../../strings';
import { experimental } from '../editor/experimental';
import { HomeLink } from '../HomeLink';
import { UpdateNotice } from '../UpdateNotice';
import { Version } from '../Version';
import { HELP_ANCHORS, type HelpAnchor } from './anchors';
import styles from './Help.module.css';

/** A paragraph, or the items of a list. */
type Block = StringKey | readonly StringKey[];

type Section = { title: StringKey; blocks: readonly Block[] };

const SECTIONS: Record<HelpAnchor, Section> = {
  'getting-started': {
    title: 'help.start.title',
    blocks: [
      'help.start.need',
      ['help.start.cloud', 'help.start.connect', 'help.start.choose'],
      'help.start.demo',
    ],
  },
  'signal-chain': {
    title: 'help.chain.title',
    blocks: [
      'help.chain.order',
      'help.chain.live',
      [
        'help.chain.gate',
        'help.chain.capture',
        'help.chain.amp',
        'help.chain.cab',
        'help.chain.fx',
      ],
      'help.chain.off',
      'help.chain.library',
      'help.chain.pedal',
    ],
  },
  knobs: {
    title: 'help.knobs.title',
    blocks: [
      [
        'help.knobs.drag',
        'help.knobs.wheel',
        'help.knobs.reset',
        'help.knobs.type',
        'help.knobs.arrows',
        'help.knobs.pages',
        'help.knobs.ends',
      ],
    ],
  },
  presets: {
    title: 'help.presets.title',
    blocks: [
      'help.presets.list',
      'help.presets.unsaved',
      ['help.presets.save', 'help.presets.rename', 'help.presets.name'],
      [
        'help.presets.copy',
        'help.presets.move',
        'help.presets.swap',
        'help.presets.delete',
        'help.presets.footswitch',
      ],
      'help.presets.program',
    ],
  },
  'files-and-snapshots': {
    title: 'help.files.title',
    blocks: [
      'help.files.export',
      'help.files.offBlocks',
      'help.files.import',
      'help.files.warnings',
      'help.files.snapshots',
      'help.files.none',
      'help.files.restore',
    ],
  },
  'tuner-and-tempo': {
    title: 'help.tuner.title',
    blocks: [
      'help.tuner.tuner',
      'help.tuner.tempo',
      'help.tuner.scope',
      'help.tuner.clock',
      'help.tuner.metronome',
      'help.tuner.old',
    ],
  },
  experimental: {
    title: 'help.experimental.title',
    blocks: ['help.experimental.what', 'help.experimental.backup', 'help.experimental.on'],
  },
  troubleshooting: {
    title: 'help.trouble.title',
    blocks: [
      'help.trouble.connect',
      'help.trouble.drops',
      'help.trouble.firmware',
      'help.trouble.log',
      'help.trouble.report',
    ],
  },
  credits: {
    title: 'help.credits.title',
    blocks: ['help.credits.sources'],
  },
};

const siteUrl = (path: string) => `${import.meta.env.BASE_URL}${path}`;

/** What the page shows: the Experimental Actions section only while there are any. */
function shownSections(): { anchor: HelpAnchor; title: StringKey; blocks: readonly Block[] }[] {
  const actions = [...experimental].map((action): StringKey => `help.experimental.${action}`);
  return HELP_ANCHORS.filter((anchor) => anchor !== 'experimental' || actions.length > 0).map(
    (anchor) => {
      const { title, blocks } = SECTIONS[anchor];
      return { anchor, title, blocks: anchor === 'experimental' ? [...blocks, actions] : blocks };
    },
  );
}

const SOURCES = [
  {
    href: 'https://github.com/DrD85/nano-cortex-editor',
    name: 'DrD85/nano-cortex-editor',
    notice: 'help.credits.drd85',
  },
  {
    href: 'https://github.com/AJs-Creations/nano-cortex-editor',
    name: 'AJs-Creations/nano-cortex-editor',
    notice: 'help.credits.ajs',
  },
  {
    href: 'https://github.com/AJs-Creations/nano-cortex-editor-mac',
    name: 'AJs-Creations/nano-cortex-editor-mac',
    notice: 'help.credits.ajs',
  },
  {
    href: 'https://github.com/choldy/nano-cortex-web-editor',
    name: 'choldy/nano-cortex-web-editor',
    notice: 'help.credits.choldy',
  },
] as const;

function Credits() {
  return (
    <>
      <ul>
        {SOURCES.map(({ href, name, notice }) => (
          <li key={href}>
            <a href={href}>{name}</a>: {t(notice)}
          </li>
        ))}
      </ul>
      <p>
        <a href={siteUrl('THIRD_PARTY_NOTICES.md')}>{t('help.credits.notices')}</a>
      </p>
      <p>
        {t('help.credits.fonts')} <a href={siteUrl('fonts/OFL.txt')}>{t('help.credits.ofl')}</a>
      </p>
      <p>{t('help.credits.own')}</p>
    </>
  );
}

export function HelpPage() {
  // The sections are not there yet when the browser looks for the address's anchor.
  useEffect(() => {
    document.getElementById(location.hash.slice(1))?.scrollIntoView?.();
  }, []);

  const sections = shownSections();
  return (
    <div className={styles.help}>
      <title>{t('help.title')}</title>
      <UpdateNotice corner />
      <header className={styles.header}>
        <HomeLink />
        <h1>{t('help.heading')}</h1>
      </header>
      <nav aria-label={t('help.index')}>
        <ol>
          {sections.map(({ anchor, title }) => (
            <li key={anchor}>
              <a href={`#${anchor}`}>{t(title)}</a>
            </li>
          ))}
        </ol>
      </nav>
      <main>
        {sections.map(({ anchor, title, blocks }) => (
          <section key={anchor} id={anchor} aria-labelledby={`${anchor}-title`}>
            <h2 id={`${anchor}-title`}>{t(title)}</h2>
            {blocks.map((block) =>
              typeof block === 'string' ? (
                <p key={block}>{t(block)}</p>
              ) : (
                <ul key={block[0]}>
                  {block.map((item) => (
                    <li key={item}>{t(item)}</li>
                  ))}
                </ul>
              ),
            )}
            {anchor === 'credits' && <Credits />}
          </section>
        ))}
      </main>
      <footer className={styles.footer}>
        <span>{t('help.disclaimer')}</span>
        <Version />
      </footer>
    </div>
  );
}
