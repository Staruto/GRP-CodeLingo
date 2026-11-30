The `&&` operator requires both comparisons to be true for the same reading. A temperature below 2 cannot also be above 8, so the original condition always takes the `else` branch.

Join the comparisons with `||` so that either a cold reading such as 1 or a warm reading such as 10 triggers the alert. Keep the comparisons strict. At 2 and at 8, both comparisons are false and the monitor prints `Safe`.
