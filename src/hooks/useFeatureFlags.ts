/**
 * useFeatureFlags — centralised feature-flag hook.
 *
 * Flags are driven by VITE_FEATURE_* environment variables so they are
 * controlled from the Vercel dashboard (Settings → Environment Variables)
 * without touching source code.
 *
 * HOW TO USE
 * ----------
 * Local dev  — add to .env.local (never commit the file):
 *   VITE_FEATURE_LEADERBOARD=true
 *
 * Production — set in Vercel dashboard → Project → Settings → Environment Variables:
 *   Key:   VITE_FEATURE_LEADERBOARD
 *   Value: true
 *   Then trigger a redeploy. To disable, delete the var (or set to false) and redeploy.
 *
 * Adding a new flag
 * -----------------
 * 1. Add VITE_FEATURE_<NAME>=true to Vercel env vars.
 * 2. Add a new property below: myFeature: flag('VITE_FEATURE_MY_FEATURE')
 */

function flag(key: string): boolean {
  return (import.meta.env[key] as string | undefined) === 'true';
}

export function useFeatureFlags() {
  return {
    /** Leaderboard page (/leaderboard), nav link, profile opt-out — controlled by VITE_FEATURE_LEADERBOARD */
    leaderboard: flag('VITE_FEATURE_LEADERBOARD'),
    /** Post-exam leaderboard tab on the Result page — VITE_FEATURE_POSTEXAM_LEADERBOARD.
        Separate from the page flag so the page can ship without the after-exam board. */
    postExamLeaderboard: flag('VITE_FEATURE_POSTEXAM_LEADERBOARD'),
    /** Support / UPI donation page (/support) — controlled by VITE_FEATURE_SUPPORT */
    support: flag('VITE_FEATURE_SUPPORT'),
    /** CAPF AC exam in the exam selector — controlled by VITE_FEATURE_CAPF_AC */
    capfAc: flag('VITE_FEATURE_CAPF_AC'),
  };
}
