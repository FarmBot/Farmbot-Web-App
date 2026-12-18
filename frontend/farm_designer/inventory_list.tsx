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

const InventoryPage = ({ first, count, children }: InventoryPageProps) => {
  // eslint-disable-next-line no-null/no-null
  const ref = React.useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = React.useState(first || !window.IntersectionObserver);
  React.useEffect(() => {
    if (loaded) { return; }
    const page = ref.current!;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setLoaded(true); }
    }, { root: page.closest(".farm-designer-panels"), rootMargin: "800px 0px" });
    observer.observe(page);
    return () => observer.disconnect();
  }, [loaded]);
  return <div ref={ref} style={{ gridRow: `span ${count}` }}>
    {loaded && children()}
  </div>;
};
