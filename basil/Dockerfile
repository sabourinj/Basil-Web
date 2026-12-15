# Basil Web: nginx serving the app and, when configured, passing /api through to Grocy.
#
# The same image runs two ways (see rootfs/usr/local/bin/basil-start):
#  - As a Home Assistant add-on: HA builds it on the device from this folder and serves
#    it through ingress with HA's login.
#  - As a plain container:  docker build -t basil-web basil/
#
# The base is named here, not taken from BUILD_FROM: Home Assistant may pass its own
# Alpine base image, which has no nginx.
FROM nginx:stable-alpine

RUN apk add --no-cache jq

COPY www /usr/share/basil
COPY rootfs /

RUN chmod +x /usr/local/bin/basil-start

EXPOSE 80

ENTRYPOINT ["/usr/local/bin/basil-start"]
