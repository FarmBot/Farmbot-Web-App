const sameArgs = (a: unknown[], b: unknown[]) =>
  a.length == b.length && a.every((arg, i) => arg === b[i]);

export const memoizeLast = <Args extends unknown[], Result>(
  fn: (...args: Args) => Result,
  equal: (a: Args, b: Args) => boolean = sameArgs,
) => {
  let lastArgs: Args | undefined;
  let lastResult: Result;
  return (...args: Args): Result => {
    if (lastArgs && equal(args, lastArgs)) {
      lastArgs = args;
      return lastResult;
    }
    const result = fn(...args);
    lastArgs = args;
    // Preserve list identity when a selector returns the same items in order.
    const previous = lastResult;
    if (Array.isArray(result) && Array.isArray(previous)
      && result.length == previous.length
      && result.every((item, i) => item === previous[i])) {
      return previous;
    }
    lastResult = result;
    return result;
  };
};
