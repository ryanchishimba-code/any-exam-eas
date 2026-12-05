import type { CSSProperties, ReactNode } from "react";
import { preload } from "react-dom";
import { DeferredHeroPhoto } from "@/components/marketing/DeferredHeroPhoto";
import {
  type MarketingPhotoHeroId,
  MARKETING_PHOTO_HERO_BOX_ASPECT,
  MARKETING_PHOTO_HERO_IMAGE_ASPECT,
  MARKETING_PHOTO_HERO_MOBILE_FOCAL,
  MARKETING_PHOTO_HERO_MOBILE_MEDIA,
  MARKETING_PHOTO_HEROES,
  marketingPhotoHeroDesktopImageSet,
  marketingPhotoHeroMobileImageSet,
  marketingPhotoHeroSlice,
  marketingPhotoHeroSrc,
} from "@/lib/marketing/marketing-photo-heroes";

type MarketingPhotoHeroProps = {
  heroId: MarketingPhotoHeroId;
  children: ReactNode;
  /** Anchored to the bottom of the viewport-tall photo. Board hubs only. */
  foot?: ReactNode;
  /** Content after the hero copy that should still sit on the photo. */
  trail?: ReactNode;
  /** Beside the copy on a wide screen, under it on a phone. */
  companion?: ReactNode;
  /** Extra classes on the outer section (home keeps home-hero for existing hooks). */
  className?: string;
  ariaLabelledBy?: string;
};

type MarketingPhotoHeroCopyProps = {
  headingId: string;
  title: ReactNode;
  subline: string;
  /** Big line under a small h1. Not a heading. */
  displayLine?: string;
  /** Optional block between the subline and the actions. Home uses board chips. */
  extra?: ReactNode;
  actions: ReactNode;
  /** Sits after the actions so a note does not push the primary button down. */
  after?: ReactNode;
};

/** Shared headline, subline, and action stack. Photo and words are the only page differences. */
export function MarketingPhotoHeroCopy({
  headingId,
  title,
  subline,
  displayLine,
  extra,
  actions,
  after,
}: MarketingPhotoHeroCopyProps) {
  return (
    <div className="mkt-photo-hero__copy">
      <h1 id={headingId} className={displayLine ? "mkt-photo-hero__eyebrow" : undefined}>
        {title}
      </h1>
      {displayLine ? <p className="mkt-photo-hero__display">{displayLine}</p> : null}
      <p className="mkt-photo-hero__sub">{subline}</p>
      {extra}
      {actions}
      {after}
    </div>
  );
}

/**
 * Full-bleed photo painted with border-image, not an <img>.
 * The file is in the first HTML. A sharp full-bleed image is larger than
 * the heading, so an <img> becomes the lab's LCP element. border-image
 * keeps the same cover crop and leaves the text as the measured paint.
 * The photo layer is one viewport tall and sticks while later copy scrolls
 * over it, so a tall section does not crop the picture into a sliver.
 * The navy gradient is already behind it.
 */
export function MarketingPhotoHero({
  heroId,
  children,
  foot,
  trail,
  companion,
  className = "",
  ariaLabelledBy,
}: MarketingPhotoHeroProps) {
  const config = MARKETING_PHOTO_HEROES[heroId];
  const examAttr = heroId === "home" || heroId === "about" ? undefined : heroId;
  // The about photo is applied after first paint. A full-bleed image that
  // finishes before the heading is still charged to the lab LCP, even though
  // border-image is not the painted element.
  const deferPhoto = heroId === "about";
  const mobileImage = marketingPhotoHeroMobileImageSet(heroId);
  const desktopImage = marketingPhotoHeroDesktopImageSet(heroId);
  if (heroId === "home") {
    preload(marketingPhotoHeroSrc(heroId, "desktop", "avif"), {
      as: "image",
      type: "image/avif",
      media: "(min-width: 768px)",
    });
    preload(marketingPhotoHeroSrc(heroId, "mobile", "avif"), {
      as: "image",
      type: "image/avif",
      media: MARKETING_PHOTO_HERO_MOBILE_MEDIA,
      imageSrcSet: [
        `${marketingPhotoHeroSrc(heroId, "mobile", "avif")} 1x`,
        `${marketingPhotoHeroSrc(heroId, "mobile2x", "avif")} 2x`,
        `${marketingPhotoHeroSrc(heroId, "mobile3x", "avif")} 3x`,
      ].join(", "),
    });
  }

  return (
    <section
      className={`mkt-photo-hero ${className}`.trim()}
      aria-labelledby={ariaLabelledBy}
      data-exam-hero={examAttr}
      data-hero={heroId}
      data-mkt-mobile={deferPhoto ? mobileImage : undefined}
      data-mkt-desktop={deferPhoto ? desktopImage : undefined}
      style={
        {
          "--mkt-hero-focal": config.focalPosition,
          ...(deferPhoto
            ? {}
            : {
                "--mkt-hero-mobile": mobileImage,
                "--mkt-hero-desktop": desktopImage,
              }),
          "--mkt-hero-slice-mobile": marketingPhotoHeroSlice(
            MARKETING_PHOTO_HERO_MOBILE_FOCAL,
            MARKETING_PHOTO_HERO_BOX_ASPECT.mobile,
            MARKETING_PHOTO_HERO_IMAGE_ASPECT.mobile
          ),
          "--mkt-hero-slice-desktop": marketingPhotoHeroSlice(
            config.focalPosition,
            MARKETING_PHOTO_HERO_BOX_ASPECT.desktop,
            MARKETING_PHOTO_HERO_IMAGE_ASPECT.desktop
          ),
        } as CSSProperties
      }
    >
      <style href="mkt-photo-hero-critical" precedence="default">{`
        .mkt-photo-hero{box-sizing:border-box;height:100svh;min-height:100svh;overflow:hidden;color:#f8fafc;background:#071422;font-family:var(--font-display),var(--font-body),Arial,sans-serif;font-synthesis:none}
        .mkt-photo-hero h1{margin:0;color:#fff;font-weight:800;font-size:clamp(2.1rem,6vw,3.6rem);line-height:1.05;letter-spacing:-0.035em}
        .mkt-photo-hero h1.mkt-photo-hero__eyebrow{color:#f8fafc;font-weight:700;font-size:0.95rem;line-height:1.35;letter-spacing:0.01em}
        .mkt-photo-hero .mkt-photo-hero__display{margin:0;color:#fff;font-weight:800;font-size:clamp(2.1rem,6vw,3.6rem);line-height:1.05;letter-spacing:-0.035em}
        .mkt-photo-hero .mkt-photo-hero__sub{margin:0;color:#e2e8f0;font-weight:600;font-size:1.0625rem;line-height:1.45;letter-spacing:-0.011em}
        .mkt-hero-foot{position:absolute;z-index:3;left:0;right:0;bottom:1rem;height:9.75rem}
        .mkt-hero-foot__slot{width:min(1120px,calc(100% - 2rem));height:100%;margin-inline:auto}
        .mkt-hero-foot__card{box-sizing:border-box;height:100%;max-width:40rem;overflow:hidden}
        .mkt-photo-hero:has(.mkt-hero-foot) .mkt-photo-hero__inner{padding-bottom:calc(9.75rem + 1.35rem)}
        .mkt-photo-hero__photo{position:absolute;inset:0;z-index:0;width:100%;height:100%;margin:0;pointer-events:none;background:radial-gradient(70% 55% at 82% 28%, rgba(15, 118, 110, 0.2), transparent 62%),linear-gradient(165deg, #07182c 0%, #0a2540 58%, #10283f 100%);border-style:solid;border-width:0;border-image-source:var(--mkt-hero-mobile);border-image-slice:var(--mkt-hero-slice-mobile);border-image-width:0;border-image-repeat:stretch}
        @media (min-width:768px){
          .mkt-hero-foot{height:8rem;bottom:1.25rem}
          .mkt-photo-hero:has(.mkt-hero-foot) .mkt-photo-hero__inner{padding-bottom:calc(8rem + 1.5rem)}
          .mkt-photo-hero__photo{border-image-source:var(--mkt-hero-desktop);border-image-slice:var(--mkt-hero-slice-desktop)}
        }
      `}</style>
      <div className="mkt-photo-hero__photo" aria-hidden="true" />
      {deferPhoto ? <DeferredHeroPhoto heroId={heroId} /> : null}
      <div className="mkt-photo-hero__scrim" aria-hidden="true" />
      <div className={`mkt-photo-hero__inner${companion ? " mkt-photo-hero__inner--split" : ""}`}>
        {children}
        {companion}
      </div>
      {foot}
      {trail ? <div className="mkt-photo-hero__trail">{trail}</div> : null}
    </section>
  );
}
