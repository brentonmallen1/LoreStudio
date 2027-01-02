import path from "node:path";

/**
 * Where the browser tests' own copy of LoreStudio runs. Its ports are neither the development
 * ones (8000, 8001, 5173, 5174) nor `just screenshots`' (8797, 5297), so all three can be up.
 */
export const API_PORT = 8791;
export const WEB_PORT = 5291;
/** The seeded account, which has the sample novel. */
export const ADMIN = { username: "admin", password: "browser-tests-only" };

/** Everything a run writes, ignored by git. `data` in it is emptied when a run starts. */
export const RUN = path.join(import.meta.dirname, ".run");
const DATA = path.join(RUN, "data");

/**
 * The API's settings. A repo-root `.env` fills in whatever is left out here, so every setting
 * that names a place to write or a server to call is given.
 */
const API_ENV = {
  ENV: "dev",
  LOG_LEVEL: "WARNING",
  DATABASE_URL: `sqlite:///${DATA}/lorestudio.db`,
  AUTO_MIGRATE: "true",
  SNAPSHOTS_PATH: `${DATA}/snapshots`,
  UPLOADS_PATH: `${DATA}/uploads`,
  BACKUPS_PATH: `${DATA}/backups`,
  BACKUPS_COPY_PATH: "",
  SECRET_KEY: "browser-tests-only-browser-tests-only",
  ADMIN_USERNAME: ADMIN.username,
  ADMIN_PASSWORD: ADMIN.password,
  SEED_DEMO: "true",
  SEED_EXTRA_DEMOS: "false",
  // Nothing listens on the discard port: no test may reach a model.
  LLM_PROVIDER: "ollama",
  OLLAMA_BASE_URL: "http://127.0.0.1:9",
  OPENAI_BASE_URL: "http://127.0.0.1:9",
};

/** What Playwright starts and stops around the tests: the API, and a fresh build of the app. */
export const SERVERS = [
  {
    name: "api",
    // DYLD_LIBRARY_PATH is WeasyPrint's Pango on macOS, as in `just backend`. It is set in the
    // command because macOS strips it from the environment a shell is given.
    command:
      `rm -rf "${DATA}" && mkdir -p "${DATA}" && ` +
      "DYLD_LIBRARY_PATH=/opt/homebrew/lib uv run --no-sync python -m uvicorn app.main:app " +
      `--host 127.0.0.1 --port ${API_PORT} --log-level warning`,
    cwd: path.join(import.meta.dirname, "../../backend"),
    env: API_ENV,
    url: `http://127.0.0.1:${API_PORT}/api/health`,
    timeout: 120_000,
    reuseExistingServer: false,
  },
  {
    name: "web",
    // `vite preview` sends /api to PORT, through vite.config.ts.
    command:
      `npx vite build --logLevel error --outDir "${RUN}/web" && ` +
      `npx vite preview --outDir "${RUN}/web" --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
    cwd: path.join(import.meta.dirname, ".."),
    env: { PORT: String(API_PORT) },
    url: `http://127.0.0.1:${WEB_PORT}/`,
    timeout: 180_000,
    reuseExistingServer: false,
  },
];
