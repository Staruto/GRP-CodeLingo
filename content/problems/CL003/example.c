#include <stdio.h>

int main(void) {
    int total = 0;

    for (int number = 4; number >= 1; number--) {
        total += number;
        printf("%d %d\n", number, total);
    }

    return 0;
}
