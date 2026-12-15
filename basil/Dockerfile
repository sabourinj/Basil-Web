# Basil Web: nginx serving the app and, when configured, passing /api through to Grocy.
#
# The same image runs two ways (see rootfs/usr/local/bin/basil-start):
#  - As a Home Assistant add-on: HA builds it on the device from this folder, with
#    BUILD_FROM from build.yaml, and serves it through ingress with HA's login.
#  - As a plain container:  docker build -t basil-web basil/
ARG BUILD_FROM=nginx:stable-alpine
FROM ${BUILD_FROM}

RUN apk add --no-cache jq

COPY www /usr/share/basil
COPY rootfs /

RUN chmod +x /usr/local/bin/basil-start \
    && rm -f /etc/nginx/conf.d/default.conf

EXPOSE 80

ENTRYPOINT ["/usr/local/bin/basil-start"]
