import { NAV } from "./SiteNav";

/**
 * The footer: the name, the same section links, and one line of what the project is (a portfolio piece, README 1a) and
 * where everything stays (RULES 2). A credits link joins it when a page needs one (ASSETS.md: the gallery picture, if
 * it is ever used, must link the credits). A server component.
 */
export function SiteFooter() {
  return (
    <footer className="mx-auto w-full max-w-[1220px] px-5 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="flex flex-col gap-6 border-t border-[var(--lp-line)] pt-8 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="font-semibold tracking-tight">Big Studio</p>
          <p className="mt-2 max-w-[44ch] text-sm text-[var(--lp-muted)]">A portfolio project. Everything you do here stays on your device.</p>
        </div>
        <nav aria-label="Footer">
          <ul className="-my-1.5 flex flex-wrap gap-x-4 text-sm text-[var(--lp-muted)]">
            {[...NAV, { id: "credits", label: "Credits" }].map((n) => (
              <li key={n.id}>
                <a href={`#${n.id}`} className="inline-block rounded px-1 py-2 outline-none transition-colors duration-150 hover:text-[var(--lp-text)] focus-visible:ring-2 focus-visible:ring-ring">
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
