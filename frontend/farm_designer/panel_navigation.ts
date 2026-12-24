import { Path } from "../internal_urls";

let closing: { key?: string } | undefined;

// End map editing immediately, even while the outgoing editor still needs its URL.
export const isClosingPanel = () => !!closing && closing.key == history.state?.key;

export const panelSlide = (panel: Element) => panel.getAnimations()
  .find(a => (a as CSSTransition).transitionProperty == "transform");

export const navigateToMap = (
  navigate: (path: string) => void | Promise<void>,
) => {
  const panel = document.querySelector(".farm-designer-panels");
  if (!panel) {
    void navigate(Path.designer());
    return;
  }
  const request = { key: history.state?.key };
  closing = request;
  const finish = () => {
    if (closing != request) { return; }
    closing = undefined;
    if (panel.isConnected && panel.hasAttribute("inert") &&
      request.key == history.state?.key) {
      void navigate(Path.designer());
    }
  };
  // Wait for the panel-close action to start the transition.
  requestAnimationFrame(() => {
    const slide = panelSlide(panel);
    if (slide) {
      void slide.finished.then(finish, finish);
    } else {
      finish();
    }
  });
};
