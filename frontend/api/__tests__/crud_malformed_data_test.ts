import axios from "axios";
import { SpecialStatus } from "farmbot";
import { API } from "../index";
import { waitFor } from "@testing-library/react";
import { refresh, updateViaAjax } from "../crud";
import { Actions } from "../../constants";
import {
  buildResourceIndex, fakeDevice,
} from "../../__test_support__/resource_index_builder";
import { fakePeripheral } from "../../__test_support__/fake_state/resources";
import * as tracking from "../../connectivity/data_consistency";

beforeEach(() => API.setBaseUrl("http://localhost:3000"));

describe("refresh()", () => {
  it("rejects malformed API data", async () => {
    jest.spyOn(axios, "get").mockResolvedValue({ data: "" });
    const device = fakeDevice();
    const dispatch = jest.fn();
    const consoleErrorSpy = jest.spyOn(console, "error")
      .mockImplementation(jest.fn());
    refresh(device)(dispatch);
    await waitFor(() => expect(dispatch).toHaveBeenCalledTimes(2));
    expect(dispatch.mock.calls[0][0]).toMatchObject({
      type: Actions.REFRESH_RESOURCE_START, payload: device.uuid,
    });
    expect(dispatch.mock.calls[1][0]).toMatchObject({
      type: Actions.REFRESH_RESOURCE_NO,
      payload: { err: { message: "Unable to refresh" }, uuid: device.uuid },
    });
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining("Device"));
  });
});

describe("updateViaAjax()", () => {
  it("rejects malformed API data", async () => {
    jest.spyOn(axios, "put").mockResolvedValue({ data: "" });
    jest.spyOn(tracking, "startTracking").mockImplementation(jest.fn());
    const payload = {
      uuid: "",
      statusBeforeError: SpecialStatus.DIRTY,
      dispatch: jest.fn(),
      index: buildResourceIndex([fakePeripheral()]).index
    };
    payload.uuid = Object.keys(payload.index.all)[0];
    const consoleErrorSpy = jest.spyOn(console, "error")
      .mockImplementation(jest.fn());
    await expect(updateViaAjax(payload)).rejects
      .toThrow("Just saved a malformed TR.");
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    expect((consoleErrorSpy as jest.Mock).mock.calls[0][0]).toContain("\"kind\":");
  });
});
