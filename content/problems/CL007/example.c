#include <stdio.h>

int main(void) {
    const int seats[] = {2, 1, 3};

    for (int row = 0; row < 3; row++) {
        printf("Row %d:", row + 1);
        for (int seat = 1; seat <= seats[row]; seat++) {
            printf(" %d", seat);
        }
        printf("\n");
    }

    return 0;
}
