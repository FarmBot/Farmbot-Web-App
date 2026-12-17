import { cloneDeep } from "lodash";
import { createStore, type Action } from "redux";
import { Actions } from "../../constants";
import { fakeState } from "../../__test_support__/fake_state";
import { getMiddleware } from "../middlewares";

describe("development mutation checks", () => {
  const tick = { type: Actions.DEMO_SET_POSITION };
  const other = { type: "OTHER_ACTION" };
  const setup = () => {
    const state = fakeState();
    const read = jest.fn(() => "saved");
    Object.defineProperty(state.resources.index, "probe", {
      get: read, enumerable: true,
    });
    const store = createStore((current: typeof state = state, action: Action) => {
      if (action.type == tick.type) {
        return { ...current, bot: cloneDeep(current.bot) };
      }
      return current;
    }, getMiddleware("development"));
    read.mockClear();
    return { store, read };
  };

  it("leaves the resource index for the next ordinary dispatch", () => {
    const { store, read } = setup();
    store.dispatch(tick);
    store.dispatch(tick);
    expect(read).not.toHaveBeenCalled();
    store.dispatch(other);
    expect(read).toHaveBeenCalled();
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

  it("detects resource edits between full checks", () => {
    const { store } = setup();
    store.dispatch(tick);
    Object.assign(store.getState().resources.index.all, { unexpected: true });
    expect(() => store.dispatch(other)).toThrow(/mutation.*resources.index/);
  });
});
