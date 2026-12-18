export const memoizeLast = <Args extends unknown[], Result>(
  fn: (...args: Args) => Result,
) => {
  let lastArgs: Args | undefined;
  let lastResult: Result;
  return (...args: Args): Result => {
    if (lastArgs && args.length == lastArgs.length
      && args.every((arg, index) => arg === lastArgs?.[index])) {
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
