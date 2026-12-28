#include <errno.h>
#include <node_api.h>
#include <stdbool.h>
#include <stdint.h>
#include <sys/file.h>

static napi_value acquire(napi_env env, napi_callback_info info) {
    size_t argc = 2;
    napi_value args[2];
    int32_t fd;
    bool wait;
    if (napi_get_cb_info(env, info, &argc, args, NULL, NULL) != napi_ok ||
        argc != 2 || napi_get_value_int32(env, args[0], &fd) != napi_ok ||
        napi_get_value_bool(env, args[1], &wait) != napi_ok) {
        napi_throw_type_error(env, NULL, "Expected an inventory lock descriptor and wait flag");
        return NULL;
    }

    const int operation = wait ? LOCK_EX : LOCK_EX | LOCK_NB;
    int result;
    do {
        result = flock(fd, operation);
    } while (result < 0 && errno == EINTR);

    if (result < 0 && (wait || errno != EWOULDBLOCK)) {
        napi_throw_error(env, NULL, "Could not lock inventory");
        return NULL;
    }
    napi_value acquired;
    napi_get_boolean(env, result == 0, &acquired);
    return acquired;
}

NAPI_MODULE_INIT() {
    napi_value function;
    if (napi_create_function(env, "acquire", NAPI_AUTO_LENGTH, acquire, NULL, &function) != napi_ok ||
        napi_set_named_property(env, exports, "acquire", function) != napi_ok) {
        napi_throw_error(env, NULL, "Could not initialize inventory locking");
        return NULL;
    }
    return exports;
}
