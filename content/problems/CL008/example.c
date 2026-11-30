#include <stdio.h>

int main(void) {
    const char label[] = "R7";
    char digit = label[1];
    if (digit < '0' || digit > '9') {
        return 1;
    }

    int number = digit - '1';
    printf("%d\n", number);
    return 0;
}
