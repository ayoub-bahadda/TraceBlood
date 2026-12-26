# Builds TraceBlood for Linux. The result is one program: docker build --output build/linux .
FROM debian:trixie-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git clang lld libc6-dev xz-utils
ENV BLOOD_VERSION=0.0.21 PATH=/root/.blood/bin:$PATH
RUN curl -fsSL --retry 6 --retry-all-errors https://raw.githubusercontent.com/anomalyco/blood/v${BLOOD_VERSION}/tools/install/install.sh -o /tmp/install.sh && sh /tmp/install.sh --version ${BLOOD_VERSION}
WORKDIR /src
COPY . .
RUN blood pkg fetch && blood check && blood lint && blood test && mkdir -p build && blood build traceblood.main --release -o build/traceblood

FROM scratch
COPY --from=build /src/build/traceblood /traceblood
