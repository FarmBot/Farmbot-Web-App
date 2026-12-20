import React from "react";
import { render } from "@testing-library/react";
import { store } from "../redux/store";
import { AuthState } from "../auth/interfaces";
import { auth } from "../__test_support__/fake_state/token";
import { Session } from "../session";
import { Path } from "../internal_urls";
import * as routes from "../route_config";
import { RootComponent } from "../routes";

describe("<RootComponent />", () => {
  let mockAuth: AuthState | undefined = undefined;

  beforeEach(() => {
    jest.clearAllMocks();
    mockAuth = undefined;
    jest.spyOn(Session, "fetchStoredToken").mockImplementation(() => mockAuth);
    jest.spyOn(Session, "clear").mockImplementation(() => undefined as never);
  });

  it("clears session when not authorized", () => {
    mockAuth = undefined;
    globalConfig.ROLLBAR_CLIENT_TOKEN = "abc";
    window.location.pathname = Path.mock(Path.logs());
    const instance = new RootComponent({ store });
    instance.UNSAFE_componentWillMount();
    expect(Session.clear).toHaveBeenCalled();
  });

  it("preloads new destinations only while mounted", () => {
    mockAuth = auth;
    const pathname = location.pathname;
    const original = Object.getOwnPropertyDescriptor(window, "navigation");
    const navigation = new EventTarget();
    const preload = jest.spyOn(routes, "preloadPanel").mockReturnValue(undefined);
    Object.defineProperty(window, "navigation", {
      value: navigation, configurable: true,
    });
    try {
      const { unmount } = render(<RootComponent store={store} />);
      location.pathname = Path.mock(Path.points(5));
      navigation.dispatchEvent(new Event("currententrychange"));
      expect(preload).toHaveBeenCalledWith(Path.points(5));
      unmount();
      preload.mockClear();
      navigation.dispatchEvent(new Event("currententrychange"));
      expect(preload).not.toHaveBeenCalled();
    } finally {
      location.pathname = pathname;
      preload.mockRestore();
      if (original) {
        Object.defineProperty(window, "navigation", original);
      } else {
        Reflect.deleteProperty(window, "navigation");
      }
    }
  });

  it("authorized", () => {
    mockAuth = auth;
    globalConfig.ROLLBAR_CLIENT_TOKEN = "abc";
    window.location.pathname = Path.mock(Path.logs());
    const { container } = render(<RootComponent store={store} />);
    expect(Session.clear).not.toHaveBeenCalled();
    expect(container.innerHTML).toContain("rollbar");
  });

  it("doesn't add rollbar", () => {
    mockAuth = auth;
    globalConfig.ROLLBAR_CLIENT_TOKEN = "";
    window.location.pathname = Path.mock(Path.logs());
    const { container } = render(<RootComponent store={store} />);
    expect(Session.clear).not.toHaveBeenCalled();
    expect(container.innerHTML).not.toContain("rollbar");
  });
});
