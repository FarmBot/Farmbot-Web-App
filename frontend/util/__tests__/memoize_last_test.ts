import { memoizeLast } from "../memoize_last";

describe("memoizeLast()", () => {
  it("matches the complete argument list", () => {
    const select = memoizeLast((...args: number[]) => ({ count: args.length }));
    expect(select(1, 2)).toBe(select(1, 2));
    expect(select(1).count).toEqual(1);
  });

  it("shares a list only when its items match in order", () => {
    const select = memoizeLast((items: number[]) => items.slice());
    const first = select([1, 2]);
    expect(select([1, 2])).toBe(first);
    expect(select([2, 1])).toEqual([2, 1]);
  });
});
