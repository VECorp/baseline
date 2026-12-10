// next/server's after() in integration tests: callbacks wait here until a test
// runs them, so a test can check what they do (like the emails they send).

type Task = (() => unknown) | Promise<unknown>

const pending: Task[] = []

export function scheduleAfter(task: Task) {
  pending.push(task)
}

/** Runs every after() callback scheduled so far, in order. */
export async function runAfterCallbacks() {
  while (pending.length) {
    const task = pending.shift()!
    await (typeof task === "function" ? task() : task)
  }
}

export function clearAfterCallbacks() {
  pending.length = 0
}
