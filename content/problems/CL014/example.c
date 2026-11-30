int running_total(void) {
    int total = 2;
    for (int step = 1; step <= 3; ++step) {
        total += step;
    }
    return total;
}
