// Replaces this process with another program, so the shell, signals and exit status all belong to it.
#include <errno.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

// `s` holds NUL-ended strings: `NAME=value` entries for the environment, an empty one, then the
// program and its arguments. Returns only on failure, with -errno.
int32_t traceblood_exec(const uint8_t *s, size_t n) {
    char *all = malloc(n + 1);
    char **argv = calloc(n + 2, sizeof(char *));
    if (!all || !argv) return -ENOMEM;
    memcpy(all, s, n);
    all[n] = 0;
    char *p = all, *end = all + n;
    for (; p < end && *p; p += strlen(p) + 1) {
        if (strchr(p, '=') && putenv(p) != 0) return -errno;
    }
    int argc = 0;
    for (p++; p < end; p += strlen(p) + 1) argv[argc++] = p;
    if (argc == 0) return -EINVAL;
    execvp(argv[0], argv);
    return -errno;
}
