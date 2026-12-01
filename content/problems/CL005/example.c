#include <stdio.h>

int main(void) {
    const char prefix[] = "Lab";

    for (int group = 8; group <= 12; group += 2) {
        printf("%s-%02d\n", prefix, group);
    }

    return 0;
}
