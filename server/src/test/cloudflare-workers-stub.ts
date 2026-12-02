// Test-only stand-in for the `cloudflare:workers` module, which only exists
// inside the Workers runtime. partyserver imports it at load time.
export class DurableObject<Env = unknown> {
  ctx: unknown;
  env: Env;
  constructor(ctx: unknown, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }
}

export const env = {};
