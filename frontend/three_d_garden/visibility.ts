import React from "react";

export const GardenHidden = React.createContext(false);

export const useGardenEscape = (active: boolean, close: () => void) => {
  const hidden = React.useContext(GardenHidden);
  React.useEffect(() => {
    if (hidden || !active) { return; }
    const onEscape = (event: KeyboardEvent) => {
      if (event.key != "Escape") { return; }
      event.preventDefault();
      close();
    };
    window.addEventListener("keydown", onEscape, true);
    return () => window.removeEventListener("keydown", onEscape, true);
  }, [active, close, hidden]);
};
