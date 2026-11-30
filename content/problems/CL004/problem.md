---
title: A Condition That Never Matches
difficulty: Easy
type: Find the Error
tags: [Conditionals, Variables]
options:
  - key: a
    label: "temperature < 2 || temperature > 8"
  - key: b
    label: "temperature <= 2 || temperature >= 8"
  - key: c
    label: "temperature >= 2 && temperature <= 8"
  - key: d
    label: "temperature > 2 || temperature < 8"
---
A fridge monitor should print `Alert` whenever the temperature is outside the safe range of 2 to 8 degrees. Both 2 and 8 are safe. The sample reading is 10 degrees, yet the monitor prints `Safe`.

Which expression should replace `temperature < 2 && temperature > 8` in the `if` statement so that the monitor classifies every integer reading correctly?
