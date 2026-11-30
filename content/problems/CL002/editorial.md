An array with three elements has indices 0, 1 and 2. The element count is therefore one greater than the last valid index.

Subtract one from the count before indexing `colors`. This keeps the expression valid if another color is added. Using the count directly reads past the array, where C does not guarantee any particular result.
