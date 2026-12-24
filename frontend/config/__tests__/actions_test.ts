import { ready, storeToken } from "../actions";
import * as authActions from "../../auth/actions";
import * as refreshToken from "../../refresh_token";
import { Session } from "../../session";
import { auth } from "../../__test_support__/fake_state/token";
import { fakeState } from "../../__test_support__/fake_state";
let setTokenSpy: jest.SpyInstance;
let didLoginSpy: jest.SpyInstance;
let maybeRefreshTokenSpy: jest.SpyInstance;
let fetchStoredTokenSpy: jest.SpyInstance;
let clearSpy: jest.SpyInstance;
let consoleWarnSpy: jest.SpyInstance;
describe("ready()", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setTokenSpy = jest.spyOn(authActions, "setToken")
      .mockImplementation(auth =>
        ({ type: "REPLACE_TOKEN", payload: auth }) as
          ReturnType<typeof authActions.setToken>);
    didLoginSpy = jest.spyOn(authActions, "didLogin")
      .mockImplementation(() => { });
    maybeRefreshTokenSpy = jest.spyOn(refreshToken, "maybeRefreshToken")
      .mockImplementation(() => Promise.resolve(undefined));
    fetchStoredTokenSpy = jest.spyOn(Session, "fetchStoredToken")
      .mockReturnValue(undefined);
    clearSpy = jest.spyOn(Session, "clear")
      .mockImplementation(() => undefined as never);
    consoleWarnSpy = jest.spyOn(console, "warn").mockImplementation(() => { });
  });

  afterEach(() => {
    fetchStoredTokenSpy.mockRestore();
    clearSpy.mockRestore();
    consoleWarnSpy.mockRestore();
  });

  it("uses new token", async () => {
    jest.useFakeTimers();
    const fakeAuth = { ...auth, user: { ...auth.user, id: 4 } };
    maybeRefreshTokenSpy.mockResolvedValue(fakeAuth);
    const dispatch = jest.fn();
    const state = fakeState();
    await ready()(dispatch, () => state);
    expect(maybeRefreshTokenSpy).toHaveBeenCalledWith(state.auth);
    expect(setTokenSpy).toHaveBeenCalledWith(fakeAuth);
    expect(didLoginSpy).toHaveBeenCalledWith(fakeAuth, dispatch);
    expect(jest.getTimerCount()).toEqual(0);
    expect(consoleWarnSpy).not.toHaveBeenCalled();
    expect(Session.clear).not.toHaveBeenCalled();
  });

  it("uses old token", async () => {
    maybeRefreshTokenSpy.mockRejectedValue(new Error("Offline"));
    const dispatch = jest.fn();
    const state = fakeState();
    await ready()(dispatch, () => state);
    expect(maybeRefreshTokenSpy).toHaveBeenCalledWith(state.auth);
    expect(setTokenSpy).toHaveBeenLastCalledWith(state.auth);
    expect(didLoginSpy).toHaveBeenCalledWith(state.auth, dispatch);
    expect(consoleWarnSpy)
      .toHaveBeenCalledWith(expect.stringContaining("Can't refresh token."));
    expect(Session.clear).not.toHaveBeenCalled();
  });

  it("boots once with stored credentials after ten seconds", async () => {
    jest.useFakeTimers();
    const state = fakeState();
    const pending = Promise.withResolvers<typeof auth>();
    maybeRefreshTokenSpy.mockReturnValue(pending.promise);
    const dispatch = jest.fn();
    const completed = ready()(dispatch, () => state);
    jest.advanceTimersByTime(9999);
    await Promise.resolve();
    expect(didLoginSpy).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    await completed;
    expect(didLoginSpy).toHaveBeenCalledWith(state.auth, dispatch);
    pending.resolve(auth);
    await pending.promise;
    expect(didLoginSpy).toHaveBeenCalledTimes(1);
  });

  it("calls Session.clear() when missing auth", () => {
    const dispatch = jest.fn();
    const state = fakeState();
    delete state.auth;
    const getState = () => state;
    ready()(dispatch, getState);
    expect(setTokenSpy).not.toHaveBeenCalled();
    expect(didLoginSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
    expect(Session.clear).toHaveBeenCalled();
  });
});

describe("storeToken()", () => {
  beforeEach(() => {
    setTokenSpy = jest.spyOn(authActions, "setToken")
      .mockImplementation(auth =>
        ({ type: "REPLACE_TOKEN", payload: auth }) as
          ReturnType<typeof authActions.setToken>);
    didLoginSpy = jest.spyOn(authActions, "didLogin")
      .mockImplementation(() => { });
    consoleWarnSpy = jest.spyOn(console, "warn").mockImplementation(() => { });
  });

  afterEach(() => {
    consoleWarnSpy.mockRestore();
  });

  it("stores token", () => {
    const old = auth;
    old.token.unencoded.jti = "old";
    const dispatch = jest.fn();
    storeToken(old, dispatch)(undefined);
    expect(setTokenSpy).toHaveBeenCalledWith(old);
    expect(didLoginSpy).toHaveBeenCalledWith(old, dispatch);
    expect(consoleWarnSpy)
      .toHaveBeenCalledWith(expect.stringContaining("Can't refresh token."));
  });
});
