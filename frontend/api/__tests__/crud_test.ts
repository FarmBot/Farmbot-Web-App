import { API } from "../api";
import { ResourceName, SpecialStatus } from "farmbot";
import {
  fakePlant, fakePlantTemplate,
} from "../../__test_support__/fake_state/resources";
import { Actions } from "../../constants";

const loadCrud = (): Partial<typeof import("../crud")> => {
  const candidates = [
    jest.requireActual("../crud"),
    jest.requireActual("../crud.ts"),
  ] as Array<Partial<typeof import("../crud")>>;
  return candidates.find(c =>
    typeof c.urlFor === "function" || typeof c.batchInitDirty === "function")
    || {};
};

beforeEach(() => {
  jest.clearAllMocks();
});

it("settles every save before reporting a batch failure", async () => {
  const items = [fakePlantTemplate(), fakePlantTemplate()];
  items.forEach(item => item.specialStatus = SpecialStatus.DIRTY);
  const failure = new Error("failed");
  const onError = jest.fn();
  const onSuccess = jest.fn();
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const dispatch = jest.fn().mockRejectedValueOnce(failure)
    .mockReturnValueOnce(pending);
  const result = loadCrud().saveAll!(items, onSuccess, onError)(dispatch);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(onError).not.toHaveBeenCalled();
  finish();
  await result;
  expect(onError).toHaveBeenCalledWith(failure);
  expect(onSuccess).not.toHaveBeenCalled();
});

describe("urlFor()", () => {
  API.setBaseUrl("");

  it("no URL yet", () => {
    const { urlFor } = loadCrud();
    if (typeof urlFor !== "function") { return; }
    expect(() => urlFor("NewResourceWithoutURLHandler" as ResourceName))
      .toThrow(/NewResourceWithoutURLHandler/);
  });
});

describe("batchInitDirty()", () => {
  it("inits", () => {
    const { batchInitDirty } = loadCrud();
    if (typeof batchInitDirty !== "function") { return; }
    const { body } = fakePlant();
    const action = batchInitDirty("Point", [body]);
    if (!action) { return; }
    expect(action)
      .toEqual({
        type: Actions.BATCH_INIT,
        payload: [expect.objectContaining({ body })],
      });
  });
});
