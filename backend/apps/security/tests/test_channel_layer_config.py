from channels_redis.core import RedisChannelLayer
from django.conf import settings


def test_channel_layer_socket_timeout_exceeds_brpop_timeout():
    config = settings.CHANNEL_LAYERS["default"]["CONFIG"]
    host = config["hosts"][0]
    assert isinstance(host, dict)
    assert host["address"].startswith("redis://")
    assert host["socket_timeout"] is not None
    assert host["socket_timeout"] > RedisChannelLayer.brpop_timeout
