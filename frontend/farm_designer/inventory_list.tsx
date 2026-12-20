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
  required: boolean, rootSelector: string, unload = false,
) {
  // eslint-disable-next-line no-null/no-null
  const ref = React.useRef<T>(null);
  const [loaded, setLoaded] =
    React.useState(required || !window.IntersectionObserver);
  // Keyboard navigation can target an offscreen page before it intersects.
  if (required && !loaded) { setLoaded(true); }
  const observe = unload ? !required && !!window.IntersectionObserver : !loaded;
  React.useEffect(() => {
    if (!observe) { return; }
    const page = ref.current!;
    const observer = new IntersectionObserver(entries => {
      const visible = entries[entries.length - 1].isIntersecting;
      if (visible || unload) { setLoaded(visible); }
    }, { root: page.closest(rootSelector), rootMargin: "800px 0px" });
    observer.observe(page);
    return () => observer.disconnect();
  }, [observe, rootSelector, unload]);
  return { ref, loaded };
}

const InventoryPage = ({ first, count, children }: InventoryPageProps) => {
  // Keep just the sizing page and nearby rows mounted as the user scrolls.
  const { ref, loaded } = useInventoryPage<HTMLDivElement>(
    first, ".farm-designer-panels", true);
  const [focused, setFocused] = React.useState(false);
  // Removing a focused row (e.g. approving a weed) may not fire blur.
  React.useEffect(() => {
    if (focused && !ref.current!.contains(document.activeElement)) {
      setFocused(false);
    }
  }, [children, focused, ref]);
  return <div ref={ref} style={{ gridRow: `span ${count}` }}
    onFocus={() => setFocused(true)}
    onBlur={e => setFocused(e.currentTarget.contains(e.relatedTarget))}>
    {(loaded || focused) && children()}
  </div>;
};
