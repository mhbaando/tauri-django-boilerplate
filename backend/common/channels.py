from channels_redis.core import RedisChannelLayer


class BoilerplateRedisChannelLayer(RedisChannelLayer):
    """Redis channel layer tuned for redis-py 8+ timeout behavior.

    redis-py 8 defaults socket read timeout to 5s while channels_redis blocks in
    BZPOPMIN for `brpop_timeout = 5s`. Those equal deadlines race and raise
    `redis.exceptions.TimeoutError` on every idle poll. Keep the blocking poll
    well below the socket read timeout (configured explicitly in settings).
    """

    brpop_timeout = 2
