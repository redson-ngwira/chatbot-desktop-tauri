//! Synchronous time and retry helpers.
//!
//! Despite the historical crate name, this crate deliberately has **no
//! async-runtime dependency**: every helper here is plain synchronous
//! code over `std`. [`sleep_for`] blocks the calling thread; callers who
//! need non-blocking waits should apply the computed delay on their own
//! runtime using [`delay_for_attempt`], or use [`run_with_retry`] with an
//! injected sleep function (which is also how tests stay deterministic).

use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// Milliseconds since the Unix epoch, saturating at `u64::MAX`.
///
/// A system clock set before the epoch yields `0` rather than panicking.
pub fn now_ms() -> u64 {
    match SystemTime::now().duration_since(UNIX_EPOCH) {
        Ok(d) => u64::try_from(d.as_millis()).unwrap_or(u64::MAX),
        Err(_) => 0,
    }
}

/// Exponential-backoff retry configuration.
///
/// `max_attempts` counts *total* tries (the initial attempt plus
/// retries), so `max_attempts: 3` means up to two retries. Attempt
/// indices used throughout this crate are 0-based: the first failure is
/// attempt `0` and waits `base_delay_ms`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RetryPolicy {
    pub max_attempts: u32,
    pub base_delay_ms: u64,
    pub max_delay_ms: u64,
    pub multiplier: f64,
}

impl Default for RetryPolicy {
    fn default() -> Self {
        Self {
            max_attempts: 3,
            base_delay_ms: 100,
            max_delay_ms: 5_000,
            multiplier: 2.0,
        }
    }
}

impl RetryPolicy {
    /// Build a policy from its parts.
    pub fn new(max_attempts: u32, base_delay_ms: u64, max_delay_ms: u64, multiplier: f64) -> Self {
        Self {
            max_attempts,
            base_delay_ms,
            max_delay_ms,
            multiplier,
        }
    }

    /// [`delay_for_attempt`] with `self` as the policy.
    pub fn delay_for_attempt(&self, attempt: u32) -> u64 {
        delay_for_attempt(self, attempt)
    }

    /// [`should_retry`] with `self` as the policy.
    pub fn should_retry(&self, attempt: u32, retryable: bool) -> bool {
        should_retry(self, attempt, retryable)
    }

    /// [`sleep_for`] with `self` as the policy.
    pub fn sleep_for(&self, attempt: u32) {
        sleep_for(self, attempt)
    }
}

/// Delay before retrying after the 0-based `attempt` failed:
/// `base_delay_ms * multiplier^attempt`, capped at `max_delay_ms`
/// (attempt `0` therefore waits `base_delay_ms`, itself capped).
///
/// Arithmetic saturates instead of overflowing. A non-finite or
/// non-positive `multiplier` is treated as `1.0` (constant delay), and
/// the fractional part of the scaled delay is truncated toward zero.
pub fn delay_for_attempt(policy: &RetryPolicy, attempt: u32) -> u64 {
    if policy.base_delay_ms == 0 || policy.max_delay_ms == 0 {
        return 0;
    }
    let multiplier = if policy.multiplier.is_finite() && policy.multiplier > 0.0 {
        policy.multiplier
    } else {
        1.0
    };
    let exponent = i32::try_from(attempt.min(u32::try_from(i32::MAX).unwrap())).unwrap_or(i32::MAX);
    let scaled = policy.base_delay_ms as f64 * multiplier.powi(exponent);
    if !scaled.is_finite() {
        return policy.max_delay_ms;
    }
    scaled.min(policy.max_delay_ms as f64) as u64
}

/// Block the current thread for [`delay_for_attempt`]`(policy, attempt)`.
pub fn sleep_for(policy: &RetryPolicy, attempt: u32) {
    let delay = delay_for_attempt(policy, attempt);
    if delay > 0 {
        std::thread::sleep(Duration::from_millis(delay));
    }
}

/// Whether the failure of 0-based `attempt` may be retried: only when
/// the error is `retryable` *and* another attempt remains
/// (`attempt + 1 < max_attempts`). A `max_attempts` of `0` or `1` means
/// nothing is ever retried.
pub fn should_retry(policy: &RetryPolicy, attempt: u32, retryable: bool) -> bool {
    retryable && attempt.saturating_add(1) < policy.max_attempts
}

/// Run `op` until it succeeds, the error is not retryable, or the
/// attempts in `policy` are exhausted, sleeping
/// [`delay_for_attempt`](policy, attempt) between tries via the injected
/// `sleep` callback. No sleep happens after the final failed attempt or
/// before returning a non-retryable error.
///
/// `policy.max_attempts == 0` is treated as a single attempt (the
/// operation runs once and its result is returned) — there is no error
/// value to return without calling `op` at least once.
///
/// The last error seen is returned when attempts are exhausted.
pub fn run_with_retry<T, E>(
    policy: &RetryPolicy,
    mut op: impl FnMut() -> Result<T, E>,
    is_retryable: &dyn Fn(&E) -> bool,
    sleep: &dyn Fn(u64),
) -> Result<T, E> {
    let total = policy.max_attempts.max(1);
    let mut attempt: u32 = 0;
    loop {
        match op() {
            Ok(value) => return Ok(value),
            Err(err) => {
                if attempt.saturating_add(1) >= total || !is_retryable(&err) {
                    return Err(err);
                }
                sleep(delay_for_attempt(policy, attempt));
                attempt = attempt.saturating_add(1);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::{Cell, RefCell};

    fn policy() -> RetryPolicy {
        RetryPolicy {
            max_attempts: 3,
            base_delay_ms: 100,
            max_delay_ms: 250,
            multiplier: 2.0,
        }
    }

    #[test]
    fn now_ms_is_positive_and_non_decreasing() {
        let first = now_ms();
        assert!(first > 0, "epoch millis should be positive: {first}");
        assert!(now_ms() >= first);
    }

    #[test]
    fn delay_grows_exponentially_and_caps() {
        let p = policy();
        assert_eq!(delay_for_attempt(&p, 0), 100);
        assert_eq!(delay_for_attempt(&p, 1), 200);
        assert_eq!(delay_for_attempt(&p, 2), 250, "capped at max_delay_ms");
        assert_eq!(delay_for_attempt(&p, 9), 250);
        assert_eq!(p.delay_for_attempt(1), 200);
    }

    #[test]
    fn delay_edge_policies() {
        let zero_base = RetryPolicy::new(3, 0, 1_000, 2.0);
        assert_eq!(delay_for_attempt(&zero_base, 4), 0);

        let cap_below_base = RetryPolicy::new(3, 500, 120, 2.0);
        assert_eq!(delay_for_attempt(&cap_below_base, 0), 120);

        let constant = RetryPolicy::new(3, 40, 1_000, 1.0);
        assert_eq!(delay_for_attempt(&constant, 7), 40);

        let bad_multiplier = RetryPolicy::new(3, 40, 1_000, f64::NAN);
        assert_eq!(delay_for_attempt(&bad_multiplier, 7), 40);
    }

    #[test]
    fn should_retry_boundaries() {
        let p = policy(); // max_attempts = 3
        assert!(should_retry(&p, 0, true));
        assert!(should_retry(&p, 1, true));
        assert!(!should_retry(&p, 2, true), "last attempt used up");
        assert!(!should_retry(&p, 0, false), "non-retryable");
        assert!(!should_retry(&p, 99, true));

        let once = RetryPolicy::new(1, 100, 100, 2.0);
        assert!(!should_retry(&once, 0, true));
        let never = RetryPolicy::new(0, 100, 100, 2.0);
        assert!(!should_retry(&never, 0, true));
    }

    #[test]
    fn retry_succeeds_on_third_attempt_and_sleeps_between() {
        let p = policy();
        let calls = Cell::new(0u32);
        let sleeps: RefCell<Vec<u64>> = RefCell::new(Vec::new());

        let result = run_with_retry(
            &p,
            || {
                let n = calls.get() + 1;
                calls.set(n);
                if n < 3 {
                    Err(format!("err-{n}"))
                } else {
                    Ok("done")
                }
            },
            &|_| true,
            &|ms| sleeps.borrow_mut().push(ms),
        );

        assert_eq!(result, Ok("done"));
        assert_eq!(calls.get(), 3);
        assert_eq!(*sleeps.borrow(), vec![100, 200]);
    }

    #[test]
    fn non_retryable_error_stops_immediately_without_sleep() {
        let p = policy();
        let calls = Cell::new(0u32);
        let sleeps: RefCell<Vec<u64>> = RefCell::new(Vec::new());

        let result: Result<(), String> = run_with_retry(
            &p,
            || {
                let n = calls.get() + 1;
                calls.set(n);
                Err(format!("fatal-{n}"))
            },
            &|_| false,
            &|ms| sleeps.borrow_mut().push(ms),
        );

        assert_eq!(result, Err("fatal-1".to_string()));
        assert_eq!(calls.get(), 1);
        assert!(sleeps.borrow().is_empty());
    }

    #[test]
    fn exhausts_attempts_and_returns_last_error() {
        let p = policy();
        let calls = Cell::new(0u32);
        let sleeps: RefCell<Vec<u64>> = RefCell::new(Vec::new());

        let result: Result<(), String> = run_with_retry(
            &p,
            || {
                let n = calls.get() + 1;
                calls.set(n);
                Err(format!("err-{n}"))
            },
            &|_| true,
            &|ms| sleeps.borrow_mut().push(ms),
        );

        assert_eq!(result, Err("err-3".to_string()));
        assert_eq!(calls.get(), 3);
        // Sleeps happen only between attempts: attempts 0 and 1.
        assert_eq!(*sleeps.borrow(), vec![100, 200]);
    }

    #[test]
    fn zero_max_attempts_still_calls_once() {
        let p = RetryPolicy::new(0, 100, 250, 2.0);
        let calls = Cell::new(0u32);

        let result: Result<(), String> = run_with_retry(
            &p,
            || {
                calls.set(calls.get() + 1);
                Err("only".to_string())
            },
            &|_| true,
            &|_| panic!("must not sleep"),
        );

        assert_eq!(result, Err("only".to_string()));
        assert_eq!(calls.get(), 1);
    }

    #[test]
    fn sleep_for_with_zero_delay_returns_promptly() {
        let p = RetryPolicy::new(3, 0, 0, 2.0);
        sleep_for(&p, 0);
        p.sleep_for(2);
    }
}
