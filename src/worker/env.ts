export interface Env {
  DB: D1Database;
  UPLOADS: R2Bucket;
  IMAGES: ImagesBinding;
  ASSETS: Fetcher;
  UPLOAD_RATE_LIMITER: RateLimit;

  // Public configuration (wrangler.jsonc vars)
  TURNSTILE_SITE_KEY: string;
  TEAM_DOMAIN: string;
  POLICY_AUD: string;
  IMAGES_DELIVERY_BASE: string;
  IMAGE_DELIVERY_MODE?: string;
  UPLOAD_DAILY_LIMIT?: string;
  BOOTSTRAP_ADMIN_EMAILS?: string;
  ENVIRONMENT?: string;

  // Secrets and local-only development switches (never put these in wrangler.jsonc)
  TURNSTILE_SECRET?: string;
  IP_HASH_SALT?: string;
  DEV_AUTH_BYPASS?: string;
  DEV_TURNSTILE_BYPASS?: string;
}

export type WorkerExecutionContext = ExecutionContext;
