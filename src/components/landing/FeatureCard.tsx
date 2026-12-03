import type { ReactNode } from "react";
import { CardIcon, type CardIconName } from "./CardIcon";
import { Reveal } from "./Reveal";

/**
 * A feature card in the manner of a product-page bento: a small icon and a title, a short muted description in which the
 * key phrase is picked out brighter (`<Em>`), and, on the larger cards, a line drawing of the thing described, cropped by
 * the card's edge. The drawing is decorative (`aria-hidden`); the words carry the meaning. `span` places the card in the
 * section's grid. A server component; only the reveal and the icon are client code.
 */
export function FeatureCard({
  icon,
  title,
  art,
  span,
  i = 0,
  children,
}: {
  icon: CardIconName;
  title: string;
  art?: ReactNode;
  span?: string;
  i?: number;
  children: ReactNode;
}) {
  return (
    <Reveal i={i} className={span}>
      <article className="lp-card lp-feature">
        <div className="px-6 pt-6">
          <h3 className="flex items-center gap-2.5 text-base font-medium">
            <CardIcon name={icon} />
            {title}
          </h3>
          <p className="mt-3 max-w-[46ch] text-pretty text-[0.9375rem] leading-relaxed text-[var(--lp-muted)]">{children}</p>
        </div>
        {art ? (
          <div aria-hidden className="lp-art relative mt-6 min-h-[210px] flex-1">
            {art}
          </div>
        ) : (
          <div className="pb-6" />
        )}
      </article>
    </Reveal>
  );
}

/** The key phrase of a description: the page's text colour, normal weight, so it reads a step brighter than the rest. */
export function Em({ children }: { children: ReactNode }) {
  return <b className="font-normal text-[var(--lp-text)]">{children}</b>;
}
