export const colors = {
  teal: '#0F766E',
  forest: '#0B2F2E',
  marigold: '#F5A623',
  onMarigold: '#241500',
  sand: '#FAF6EE',
  surface: '#FFFFFF',
  gets: '#0A6B45',
  owes: '#B42328',
  line: '#E7E0D2',
  muted: '#4A5B5A',
  owesTint: '#FDECEC',
  warnTint: '#FFF4DC',
  lightTeal: '#7DD3C8',
  /** Soft teal behind the active tab icon and the treasurer tag. */
  tealTint: '#D6EEEA',
  /** Secondary text on teal (4.5:1 or better). */
  onTeal: '#E3F4F1',
  /** The unused part of a bar on teal. */
  tealDeep: '#0A524D',
  /** The darker end of the header wash; white and onTeal text only gain contrast against it. */
  tealWash: '#0B5F59',
  /** Overspend on the teal panel: a warm coral that reads as "too far" next to marigold. */
  overOnTeal: '#FF8A7A',
  /** The still-due stretch of the road on the teal panel: a lighter teal beside the marigold paid stretch. */
  dueOnTeal: '#4F9C94',
  /** The tour balance on the teal panel: a mint for "you get" and a pale coral for "you owe", each 3:1 or better as large bold text. */
  getsOnTeal: '#9CEFC4',
  owesOnTeal: '#FFB4A8',
  /** Placeholders and the fifth chart colour; 4.5:1 on white and on sand. */
  grey: '#62706F',
  lightGrey: '#B9C1C0',
  /** Pressed-state ripple: Forest at about 12%. */
  ripple: '#0B2F2E1F',
} as const;

export const radius = { button: 14, chip: 20, card: 18, panel: 24 } as const;
export const space = { xs: 4, sm: 8, md: 14, lg: 18, xl: 24 } as const;
export const fontSize = { small: 12, label: 13, callout: 14, body: 15, large: 20, headline: 24, amount: 40 } as const;
/** Bottom room: lists clear the floating button; the snackbar clears the tab bar (safe area added on top). */
export const inset = { listBottom: 96, aboveTabs: 76 } as const;
export const minTap = 48;
export const ICON_STROKE = 1.9;

export const fontFamily = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
  bengali: 'NotoSansBengali_400Regular',
  bengaliBold: 'NotoSansBengali_700Bold',
} as const;

export const text = {
  title: { fontFamily: fontFamily.extrabold, fontSize: 19, letterSpacing: -0.4, color: colors.forest },
  say: { fontFamily: fontFamily.extrabold, fontSize: 24, letterSpacing: -0.8, color: colors.forest },
  body: { fontFamily: fontFamily.semibold, fontSize: 15, color: colors.forest },
  small: { fontFamily: fontFamily.medium, fontSize: 12, color: colors.muted },
} as const;

export const tabular = { fontVariant: ['tabular-nums' as const] };

/** Avatar colours from the approved mockup; white initials read on all of them. */
export const avatarPalette = [colors.teal, colors.forest, '#7A5606', '#5B6470', '#7A4B8F'] as const;

/** Category colours, cycled for extra categories. The legend text is the primary cue. */
export const categoryPalette = [colors.teal, colors.forest, colors.marigold, colors.lightTeal, colors.grey, colors.lightGrey] as const;
