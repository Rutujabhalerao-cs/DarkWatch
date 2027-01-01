FROM alpine:3.20

RUN addgroup -g 1000 darkwatch \
    && adduser -D -u 1000 -G darkwatch darkwatch \
    && mkdir -p /data \
    && chown darkwatch:darkwatch /data
USER 1000:1000
VOLUME ["/data"]
CMD ["sh", "-c", "while :; do sleep 3600; done"]
