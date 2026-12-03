import { Logo } from "./Logo";
import { OpenStudio } from "./OpenStudio";

/**
 * The floating nav: the name, a link to each section (plain anchors, no script), and the quiet "Open the studio".
 * It sticks to the top as a frosted pill. From 768 px up the section links show; below that the name and the button
 * remain (the page is short enough to scroll). A server component.
 */
export const NAV: { id: string; label: string }[] = [
  { id: "product", label: "Product" },
  { id: "light", label: "Light" },
  { id: "camera", label: "Camera" },
  { id: "video", label: "Video" },
  { id: "look-around", label: "Look around" },
  { id: "privacy", label: "Privacy" },
  { id: "limits", label: "Limits" },
  { id: "faq", label: "FAQ" },
];

export function SiteNav() {
  return (
    <header className="sticky top-0 z-40 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-5">
      <nav
        aria-label="Sections"
        className="lp-nav mx-auto flex max-w-[1220px] flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[1.75rem] border border-[var(--lp-line)] bg-[color-mix(in_oklab,var(--lp-bg)_78%,transparent)] py-1.5 pr-1.5 pl-5 backdrop-blur-xl"
      >
        <a href="#top" className="-my-1.5 flex shrink-0 items-center gap-2 rounded py-1.5 text-sm font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo />
          Big Studio
        </a>
        <ul className="ml-auto hidden items-center gap-0.5 md:flex">
          {NAV.map((n) => (
            <li key={n.id}>
              <a
                href={`#${n.id}`}
                className="rounded-full px-3 py-1.5 text-sm text-[var(--lp-muted)] outline-none transition-colors duration-150 hover:text-[var(--lp-text)] focus-visible:ring-2 focus-visible:ring-ring"
              >
                {n.label}
              </a>
            </li>
          ))}
        </ul>
        <span className="ml-auto md:ml-2">
          <OpenStudio variant="text" />
        </span>
      </nav>
    </header>
  );
}
