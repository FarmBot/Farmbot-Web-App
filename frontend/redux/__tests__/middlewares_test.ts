import { cloneDeep } from "lodash";
import { createStore, type Action } from "redux";
import { Actions } from "../../constants";
import { fakeState } from "../../__test_support__/fake_state";
import { resourceReducer } from "../../resources/reducer";
import { getMiddleware } from "../middlewares";
import type { Thunk } from "../interfaces";

describe("thunk middleware", () => {
  const setup = () => {
    const state = fakeState();
    const reducer = (current = state, action: Action) =>
      action.type == "UPDATE" ? { ...current, updated: true } : current;
    return createStore(reducer, getMiddleware("production"));
  };

  it("dispatches plain actions and reads the resulting state", () => {
    const store = setup();
    const update: Thunk = (dispatch, getState) => {
      dispatch({ type: "UPDATE" });
      return getState();
    };
    const result = store.dispatch(update);
    expect(result).toBe(store.getState());
    expect(result).toMatchObject({ updated: true });
  });

  it("returns the promise from a nested thunk", async () => {
    const store = setup();
    const pending = Promise.resolve("done");
    const outer: Thunk = dispatch => dispatch(() => pending);
    const result = store.dispatch(outer);
    expect(result).toBe(pending);
    await expect(result).resolves.toEqual("done");
  });
});

describe("development mutation checks", () => {
  const tick = { type: Actions.DEMO_SET_POSITION };
  const other = { type: "OTHER_ACTION" };
  const setup = () => {
    const state = fakeState();
    const read = jest.fn(() => "saved");
    Object.defineProperty(state.resources.index.all, "probe", {
      get: read, enumerable: true,
    });
    const store = createStore((current: typeof state = state, action: Action) => {
      if (action.type == tick.type) {
        return { ...current, bot: cloneDeep(current.bot) };
      }
      if (action.type == Actions.TOGGLE_HOVERED_POINT) {
        const resources = resourceReducer(current.resources, {
          type: Actions.TOGGLE_HOVERED_POINT, payload: "weed",
        });
        return { ...current, resources };
      }
      return current;
    }, getMiddleware("development"));
    read.mockClear();
    return { store, read };
  };

  it("leaves the resource index for the next ordinary dispatch", () => {
    const { store, read } = setup();
    store.dispatch(tick);
    store.dispatch({ type: Actions.DEMO_SET_QUEUE_LENGTH });
    store.dispatch({ type: Actions.DEMO_SET_JOB_PROGRESS });
    store.dispatch({ type: Actions.DEMO_SET_BUSY });
    store.dispatch({ type: Actions.DEMO_TOGGLE_PIN });
    store.dispatch({ type: Actions.DEMO_WRITE_PIN });
    store.dispatch({ type: Actions.NETWORK_EDGE_CHANGE });
    store.dispatch({ type: Actions.CREATE_TOAST });
    store.dispatch({ type: Actions.REMOVE_TOAST });
    store.dispatch({ type: Actions.SELECT_POINT });
    store.dispatch({ type: Actions.HOVER_PLANT_LIST_ITEM });
    store.dispatch({ type: Actions.TOGGLE_HOVERED_PLANT });
    store.dispatch({ type: Actions.TOGGLE_HOVERED_POINT });
    expect(read).not.toHaveBeenCalled();
    store.dispatch(other);
    expect(read).toHaveBeenCalled();
  });

  it("checks notifications during connectivity updates", () => {
    const { store } = setup();
    store.dispatch({ type: Actions.CREATE_TOAST });
    Object.assign(store.getState().app.toasts, { unexpected: true });
    expect(() => store.dispatch({ type: Actions.NETWORK_EDGE_CHANGE }))
      .toThrow(/mutation.*app.toasts/);
  });

  it("detects mutations to the bot between position updates", () => {
    const { store } = setup();
    store.dispatch(tick);
    const bot = store.getState().bot;
    bot.hardware.location_data.position.x = 12345;
    expect(() => store.dispatch(tick)).toThrow(/mutation.*bot/);
  });

  it("checks the current bot when returning to normal dispatches", () => {
    const { store } = setup();
    store.dispatch(tick);
    store.getState().bot.hardware.informational_settings.uptime = 56789;
    expect(() => store.dispatch(other)).toThrow(/mutation.*bot/);
  });

  it("checks the current designer between hovers", () => {
    const { store } = setup();
    store.dispatch({ type: Actions.TOGGLE_HOVERED_POINT });
    store.getState().resources.consumers.farm_designer.hoveredPoint = "edited";
    expect(() => store.dispatch({ type: Actions.TOGGLE_HOVERED_PLANT }))
      .toThrow(/mutation.*farm_designer/);
  });

  it("detects an index replacement after hovering", () => {
    const { store } = setup();
    store.dispatch({ type: Actions.TOGGLE_HOVERED_POINT });
    const resources = store.getState().resources;
    resources.index = { ...resources.index };
    expect(() => store.dispatch(tick)).toThrow(/mutation.*resources.index/);
  });

  it("detects resource edits between full checks", () => {
    const { store } = setup();
    store.dispatch(tick);
    Object.assign(store.getState().resources.index.all, { unexpected: true });
    store.dispatch({ type: Actions.TOGGLE_HOVERED_POINT });
    expect(() => store.dispatch(other)).toThrow(/mutation.*resources.index/);
  });
});
