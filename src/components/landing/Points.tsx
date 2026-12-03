/** A short list of titled points: the same shape the sections use for what the text says. A server component. */
export function Points({ items, columns = "sm:grid-cols-2" }: { items: { title: string; text: string }[]; columns?: string }) {
  return (
    <ul className={`grid gap-x-10 gap-y-7 ${columns}`}>
      {items.map((p) => (
        <li key={p.title}>
          <p className="font-medium">{p.title}</p>
          <p className="mt-1.5 max-w-[52ch] text-pretty text-sm text-muted-foreground">{p.text}</p>
        </li>
      ))}
    </ul>
  );
}
