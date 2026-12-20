import React from "react";
import { chunk } from "lodash";

interface InventoryListProps<T> {
  items: T[];
  renderItem(item: T): React.ReactNode;
}

// Let the first page size the grid tracks, including those for unloaded rows.
export function InventoryList<T>({ items, renderItem }: InventoryListProps<T>) {
  return <div className="inventory-list">
    {chunk(items, 25).map((rows, i) =>
      <InventoryPage key={i} first={i == 0} count={rows.length}>
        {() => rows.map(renderItem)}
      </InventoryPage>)}
  </div>;
}

interface InventoryPageProps {
  first: boolean;
  count: number;
  children(): React.ReactNode;
}

export function useInventoryPage<T extends HTMLElement>(
  required: boolean, rootSelector: string,
) {
  // eslint-disable-next-line no-null/no-null
  const ref = React.useRef<T>(null);
  const [loaded, setLoaded] =
    React.useState(required || !window.IntersectionObserver);
  // Keyboard navigation can target an offscreen page before it intersects.
  if (required && !loaded) { setLoaded(true); }
  React.useEffect(() => {
    if (loaded) { return; }
    const page = ref.current!;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setLoaded(true); }
    }, { root: page.closest(rootSelector), rootMargin: "800px 0px" });
    observer.observe(page);
    return () => observer.disconnect();
  }, [loaded, rootSelector]);
  return { ref, loaded };
}

const InventoryPage = ({ first, count, children }: InventoryPageProps) => {
  const { ref, loaded } =
    useInventoryPage<HTMLDivElement>(first, ".farm-designer-panels");
  return <div ref={ref} style={{ gridRow: `span ${count}` }}>
    {loaded && children()}
  </div>;
};
