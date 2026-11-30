#include <stdio.h>

int main(void) {
    int temperature = 10;
    if (temperature < 2 && temperature > 8) {
        puts("Alert");
    } else {
        puts("Safe");
    }
    return 0;
}
