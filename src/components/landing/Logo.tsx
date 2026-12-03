/** The mark: viewfinder corners round a brass dot, on a Noir tile. Same drawing as `src/app/icon.svg`. Decorative: the name beside it labels the link. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 64 64" fill="none" className="shrink-0">
      <rect width="64" height="64" rx="14" fill="#0e0d0d" />
      <path d="M11 25V11h14M39 11h14v14M53 39v14H39M25 53H11V39" stroke="#d9be75" strokeWidth="5" strokeLinecap="square" />
      <circle cx="32" cy="32" r="7.5" fill="#d9be75" />
    </svg>
  );
}
