import { fakeImage } from "../../../../../__test_support__/fake_state/resources";
import { PhotoQueue } from "../photo_queue";

describe("PhotoQueue", () => {
  it("orders by time, breaks ties by id and skips canceled photos", async () => {
    const queue = new PhotoQueue(jest.fn());
    const started: number[] = [];
    const add = (id: number, created_at: string) => {
      const image = fakeImage();
      Object.assign(image.body, { id, created_at });
      return queue.add(image, () => started.push(id));
    };
    add(3, "2024-01-01");
    add(1, "2025-01-01");
    add(2, "2025-01-01");
    const cancel = add(4, "2026-01-01");
    cancel();
    await Promise.resolve();
    expect(started).toEqual([2, 1, 3]);
  });
});
