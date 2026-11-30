Trace the calls for 507. Integer division removes the last digit each time, giving 507, 50, 5, then 0. The call with 5 already has one digit. Recursing once more counts an extra digit.

Stop when `n < 10` and return 1. This covers every one-digit value, including zero. For larger values, the recursive call counts the digits left after division and the added 1 counts the digit just removed. In particular, 10 still needs that recursive step.
