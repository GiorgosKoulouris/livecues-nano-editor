/** Every user-facing string. A translation would add a sibling of this file. */
export const en = {
  'lockup.family': 'LiveCues',
  'lockup.product': 'NanoEditor',
  'key.experimental': 'EXP',
  'category.overdrive': 'Overdrive',
  'category.utility': 'Utility',
  'category.wah': 'Wah/Filter',
  'category.compressor': 'Compressor',
  'category.pitch': 'Pitch',
  'category.eq': 'EQ',
  'category.modulation': 'Modulation',
  'category.delayReverb': 'Delay/Reverb',
  'app.name': 'LiveCues NanoEditor',
  'app.tagline': 'An unofficial editor for the Neural DSP Nano Cortex',
  'landing.title': 'LiveCues NanoEditor',
  'editor.title': 'Editor · LiveCues NanoEditor',
  'editor.heading': 'Editor',
  'help.title': 'Help · LiveCues NanoEditor',
  'help.heading': 'Help',
  'connection.error.cancelled':
    'No pedal chosen. If your Nano Cortex was not listed, close Cortex Cloud and try again.',
  'connection.error.inUse':
    'The pedal is already connected elsewhere. Close Cortex Cloud and try again.',
  'connection.error.disconnected':
    'The Bluetooth connection to the pedal was lost (GATT disconnected). Connect again.',
  'connection.error.unsupported':
    'This browser has no Web Bluetooth. Use Chrome or Edge on desktop.',
  'connection.error.unresponsive': 'The pedal stopped answering. Connect again.',
  'connection.error.failed':
    'Could not connect to the pedal. Switch it off and on, then try again.',
} as const;
