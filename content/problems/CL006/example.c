#include <stdio.h>

static int balance = 10;

static void deposit(int amount) {
    int balance = amount;
    printf("%d\n", balance);
}

int main(void) {
    deposit(3);
    deposit(2);
    printf("%d\n", balance);
    return 0;
}
