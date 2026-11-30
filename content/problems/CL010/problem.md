---
title: The Missing Base Case
difficulty: Hard
type: Find the Error
tags: [Recursion, Conditionals]
options:
  - key: a
    label: "n < 100"
  - key: b
    label: "n <= 10"
  - key: c
    label: "n < 10"
  - key: d
    label: "n <= 1"
---
The function should count the decimal digits of an unsigned integer. Zero has one digit, 10 has two, and 507 has three. The program prints `4` for 507.

Choose the condition that should replace `n == 0` in `digit_count`. Keep both return statements as written. The function must give the correct count for every unsigned integer.
