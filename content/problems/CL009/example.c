#include <stdio.h>

static void trace(int level) {
    if (level == 0) {
        printf("base\n");
        return;
    }

    printf("down %d\n", level);
    trace(level - 1);
    printf("up %d\n", level);
}

int main(void) {
    trace(3);
    return 0;
}
