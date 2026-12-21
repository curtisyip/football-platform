/**
 * A row of links to the sections of a long page. It stays at the top while scrolling so
 * the organiser can jump between the draw, standings, brackets and teams on a phone.
 */
export function SectionMenu({ sections }: { sections: readonly (readonly [string, string])[] }) {
  return (
    <nav
      aria-label="Sections"
      className="sticky top-0 z-10 -mx-4 border-b bg-background/95 px-4 py-2 backdrop-blur"
    >
      <ul className="flex gap-1 overflow-x-auto">
        {sections.map(([id, label]) => (
          <li key={id}>
            <a
              href={`#${id}`}
              className="inline-flex h-11 items-center rounded-full px-3 text-sm font-medium whitespace-nowrap hover:bg-muted md:h-8"
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
