/** `work`, or a rejection once `ms` have passed: a request that stalls must not hold the finish (the
 *  task has 15 minutes, and a finish never fails because of the look or the transitions). */
export function within<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
