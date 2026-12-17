const mockOn = jest.fn();

const mockConsistency = { value: true };
import * as device from "../../device";
import { configureStore, store } from "../../redux/store";
import { Actions } from "../../constants";
import {
  startTracking, outstandingRequests, stopTracking, cleanUUID, MAX_WAIT,
} from "../data_consistency";

const unprocessedUuid = "~UU.ID~";
const niceUuid = cleanUUID(unprocessedUuid);
let getDeviceSpy: jest.SpyInstance;
let getStateSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
  outstandingRequests.all.clear();
  mockConsistency.value = true;
  getDeviceSpy = jest.spyOn(device, "getDevice")
    .mockImplementation(() => ({ on: mockOn }) as never);
  getStateSpy = jest.spyOn(store, "getState")
    .mockImplementation(() => ({ bot: { consistent: mockConsistency.value } }) as never);
});

afterEach(() => {
  getDeviceSpy.mockRestore();
  getStateSpy.mockRestore();
});

describe("startTracking", () => {
  it("dispatches actions / event handlers: stop after timeout", () => {
    jest.useFakeTimers();
    const b4 = outstandingRequests.all.size;
    startTracking(unprocessedUuid);
    expect(device.getDevice().on).toHaveBeenCalledWith(niceUuid, expect.any(Function));
    expect(outstandingRequests.all.size).toBe(b4 + 1);
    jest.advanceTimersByTime(MAX_WAIT + 10);
    expect(outstandingRequests.all.size).toBe(b4);
  });

  it("dispatches actions / event handlers: stop after bot.on", () => {
    const b4 = outstandingRequests.all.size;
    startTracking(unprocessedUuid);
    expect(device.getDevice().on).toHaveBeenCalledWith(niceUuid, expect.any(Function));
    expect(outstandingRequests.all.size).toBe(b4 + 1);
    mockOn.mock.calls[0][1]();
    expect(outstandingRequests.all.size).toBe(b4);
  });
});

describe("stopTracking", () => {
  it("marks the bot consistent after the final bulk request", () => {
    jest.useFakeTimers();
    const app = configureStore();
    app.dispatch({ type: Actions.SET_CONSISTENCY, payload: true });
    startTracking("batch-1");
    startTracking("batch-2");
    stopTracking("batch-1");
    expect(app.getState().bot.consistent).toBe(false);
    stopTracking("batch-2");
    expect(app.getState().bot.consistent).toBe(true);
    jest.useRealTimers();
  });

  it("dispatches actions / event handlers", () => {
    startTracking(unprocessedUuid);
    const b4 = outstandingRequests.all.size;
    mockConsistency.value = false;
    stopTracking(unprocessedUuid);
    expect(outstandingRequests.all.size).toBe(b4 - 1);
  });
});
