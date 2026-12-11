/**
 * React's shell-time marker (`react-dom/server`, `shellTimeRuntimeScript`): an
 * inline `<script>` that React puts in the prerendered shell (Cache Components
 * builds it without a request, so there is no nonce to stamp). It only records
 * when the shell painted; the reveal code sets the same value itself.
 *
 * The text is a constant owned by React, not by the app or a user, so the CSP
 * allows exactly this text by hash instead of `'unsafe-inline'` (ADR 0011).
 * The unit test `csp-react-shell.test.ts` recomputes the hash and checks the
 * text still exists in the installed `react-dom`, so a React upgrade that
 * changes it fails CI instead of bringing the console error back.
 */
export const REACT_SHELL_TIME_SCRIPT =
  'requestAnimationFrame(function(){$RT=performance.now()});'

/** `'sha256-…'` of `REACT_SHELL_TIME_SCRIPT`, as a CSP source expression. */
export const REACT_SHELL_TIME_SCRIPT_CSP_HASH =
  "'sha256-7mu4H06fwDCjmnxxr/xNHyuQC6pLTHr4M2E4jXw5WZs='"
