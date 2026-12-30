const website = {
  light: '/brand/pseudodoc-logo.svg',
  dark: '/brand/pseudodoc-logo-on-dark.svg',
  symbol: '/brand/pseudodoc-symbol.svg',
};

type Props = {
  tone?: 'light' | 'dark';
  compactBelow?: number;
  assets?: typeof website;
  darkRail?: boolean;
};

export function BrandLockup({ tone = 'light', compactBelow, assets = website, darkRail }: Props) {
  return (
    <picture className="brand-lockup">
      {compactBelow && <source media={`(max-width: ${compactBelow}px)`} srcSet={assets.symbol} />}
      {darkRail && <source media="(min-width: 1200px) and (min-height: 640px)" srcSet={assets.dark} />}
      <img src={assets[tone]} alt="" />
    </picture>
  );
}
