/**
 * Next.js compiles `instrumentation.ts` for both the Node.js and Edge
 * runtimes. The runtime check must wrap the dynamic import directly so the
 * Edge bundle can drop it at build time. Otherwise the Edge compiler tries to
 * bundle `@/lib/db` (and its `node:dns` import) and fails.
 *
 * All Node-only work lives in `instrumentation.node.ts`.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { warmUp } = await import("./instrumentation.node");
    await warmUp();
  }
}
