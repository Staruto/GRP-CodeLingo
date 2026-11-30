#include <stdio.h>

unsigned int digit_count(unsigned int n) {
    if (n == 0) {
        return 1;
    }
    return 1 + digit_count(n / 10);
}

int main(void) {
    printf("%u\n", digit_count(507));
    return 0;
}
