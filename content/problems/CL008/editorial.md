C stores the ten decimal digit characters in consecutive order. Subtracting `'1'` measures the distance from the second digit, so `'1'` becomes 0 and `'7'` becomes 6.

Measure from `'0'` instead. The range check ensures that the character is a decimal digit, so `digit - '0'` gives a value from 0 through 9. Adding 1 would turn `'0'` into 1 and `'9'` into 10. Casting the character to `int` keeps its character code, and subtracting it from `'9'` counts the digits in reverse.
