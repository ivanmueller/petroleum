// The companies' own published figures that a Duvernay parcel's value starts from, and the one it is
// set beside (F-552-6; the owner, 2026-12-30: "Start with Teine's"). Typed here from their public
// slides, each with its page and its words, read by eye; a person can type over every one.

export interface Slide {
  company: string;
  /** What the slides are and their day. */
  deck: string;
  page: number;
  href: string;
  /** The slide's own words that were used. */
  words: readonly string[];
}

const TEINE = {
  company: 'Teine Energy',
  deck: 'Slides of May 25, 2026',
  href: 'https://teine.cdn.prismic.io/teine/ahSvWbK9tuLqEIAg_26.05.25TeineEnergyWebsite.pdf',
} as const;

const SECTION_HA = 258.998811;

export const DUVERNAY_FIGURES = {
  well: {
    value: '11.5',
    slide: { ...TEINE, page: 12, words: ['3600m Hz DCET of C$11.5mm'] },
  },
  running: {
    value: '7',
    slide: { ...TEINE, page: 15, words: ['2025 operating costs of ~C$7/boe'] },
  },
  land: {
    sections: 730,
    wells: 700,
    value: String(Math.round((730 * SECTION_HA) / 700)),
    slide: {
      ...TEINE,
      page: 12,
      words: ['730 sections of Duvernay land', '>700 locations at 450m spacing'],
    },
  },
} as const satisfies Record<string, { value: string; slide: Slide; [more: string]: unknown }>;

/** Another company's, for its oil and condensate wells in the Montney and the Duvernay. */
export const BESIDE = {
  company: 'Whitecap',
  well: '10.0',
  paidIn: '0.9',
  slide: {
    company: 'Whitecap Resources',
    deck: 'Slides of January 5, 2026',
    page: 15,
    href: 'https://www.wcap.ca/application/files/2317/6762/4732/WCP_Investor_Day_Presentation_-_01_05_2026.pdf',
    words: [
      'Oil/Cond.: Musreau / Gold Creek / Kaybob',
      'DCE&T Costs ($mm): $10.0',
      'IP90 (boe/d): 800 – 1,550, 50% – 85% liquids',
      'Payout (years): 0.9',
      'Assumes US$60/bbl WTI, $3.00/GJ AECO, and 1.39 USD/CAD.',
    ],
  },
} as const satisfies { company: string; well: string; paidIn: string; slide: Slide };
