import { vi } from "vitest";

type Result = { data: unknown; error: unknown };
/** Shared, mutable state for a chainable Supabase client mock. Reset it in beforeEach. */
export const db = {
  user: { id: "user-1", email: "member@example.test" } as { id: string; email?: string } | null,
  role: "member",
  tables: {} as Record<string, Result>,
  rpc: vi.fn(async (..._args: unknown[]): Promise<Result> => ({ data: null, error: null })),
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
  /** Supabase Storage bucket API (createSignedUrls, createSignedUploadUrl, list, remove). */
  storage: {
    createSignedUrls: vi.fn(async (..._args: unknown[]): Promise<Result> => ({ data: [], error: null })),
    createSignedUploadUrl: vi.fn(async (..._args: unknown[]): Promise<Result> => ({ data: null, error: null })),
    list: vi.fn(async (..._args: unknown[]): Promise<Result> => ({ data: [], error: null })),
    remove: vi.fn(async (..._args: unknown[]): Promise<Result> => ({ data: [], error: null })),
  },
  reset() {
    this.user = { id: "user-1", email: "member@example.test" }; this.role = "member"; this.tables = {}; this.rpc.mockReset(); this.rpc.mockResolvedValue({ data: null, error: null }); this.calls = [];
    for (const fn of Object.values(this.storage)) { fn.mockReset(); fn.mockResolvedValue({ data: [], error: null }); }
  },
};

function builder(table: string) {
  const result = () => db.tables[table] ?? (table === "profiles" ? { data: { role: db.role }, error: null } : { data: null, error: null });
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "not", "or", "order", "limit", "insert", "upsert", "update", "delete", "ilike", "neq", "range", "gte"]) {
    chain[method] = (...args: unknown[]) => { db.calls.push({ table, method, args }); return chain; };
  }
  chain.single = async () => result();
  chain.maybeSingle = async () => result();
  chain.then = (resolve: (value: Result) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject);
  return chain;
}

export const mockClient = () => ({
  auth: { getUser: async () => ({ data: { user: db.user } }), signOut: async () => ({ error: null }) },
  from: (table: string) => builder(table),
  rpc: (...args: unknown[]) => db.rpc(...args),
  storage: { from: (bucket: string) => ({
    createSignedUrls: (...args: unknown[]) => db.storage.createSignedUrls(bucket, ...args),
    createSignedUploadUrl: (...args: unknown[]) => db.storage.createSignedUploadUrl(bucket, ...args),
    list: (...args: unknown[]) => db.storage.list(bucket, ...args),
    remove: (...args: unknown[]) => db.storage.remove(bucket, ...args),
  }) },
});

export const serverClientMock = {
  createServerSupabaseClient: async () => mockClient(),
};
