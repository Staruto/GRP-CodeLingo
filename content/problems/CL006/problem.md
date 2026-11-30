---
title: Where Did the Variable Go?
difficulty: Medium
type: Find the Error
tags: [Variables, Scope, Functions]
options:
  - key: a
    label: "balance = amount;"
  - key: b
    label: "amount += balance;"
  - key: c
    label: "balance -= amount;"
  - key: d
    label: "balance += amount;"
---
A savings jar starts with 10 coins. Each call to `deposit` should add its argument to the shared balance and print the updated balance. Deposits of 3 and 2 coins should print 13 and 15, and the final balance in `main` should also be 15.

Which statement should replace `int balance = amount;` inside `deposit` so that both functions see the running balance?
