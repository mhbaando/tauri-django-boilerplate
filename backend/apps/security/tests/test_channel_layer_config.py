from channels_redis.core import RedisChannelLayer
from django.conf import settings
from django.utils.module_loading import import_string


def test_channel_layer_socket_timeout_exceeds_brpop_timeout():
    config = settings.CHANNEL_LAYERS["default"]
    layer_class = import_string(config["BACKEND"])
    host = config["CONFIG"]["hosts"][0]
    assert isinstance(host, dict)
    assert host["address"].startswith("redis://")
    assert host["socket_timeout"] is not None
    assert host["retry_on_timeout"] is True
    assert host["socket_timeout"] > layer_class.brpop_timeout
    assert layer_class.brpop_timeout < RedisChannelLayer.brpop_timeout
