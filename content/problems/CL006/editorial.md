The `int` in `int balance = amount;` declares a new variable inside `deposit`. Within that block, the name `balance` refers to the local variable. The two calls print 3 and 2, while `main` still sees the original 10 coins.

Replacing the declaration with `balance += amount;` makes the name refer to the balance declared above the function. The first deposit adds 3 to 10. The next call sees the resulting 13 and adds 2, leaving 15 for `main` to print.
