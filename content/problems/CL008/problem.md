---
title: Numbers Hidden in Strings
difficulty: Medium
type: Find the Error
tags: [Strings, Type Conversion]
options:
  - key: a
    label: "(int)digit"
  - key: b
    label: "digit - '0'"
  - key: c
    label: "digit - '0' + 1"
  - key: d
    label: "'9' - digit"
---
The second character of a room label stores a decimal digit. This program reads `"R7"` and should print `7`, but it prints `6`.

Choose the expression that should replace `digit - '1'` in the assignment to `number`. After the range check, the conversion must give the numeric value of every digit from `'0'` through `'9'`.
