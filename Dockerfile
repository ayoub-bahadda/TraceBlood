# Builds TraceBlood for Linux. The result is one program: docker build --output build/linux .
# An old system on purpose: a program built here also runs on newer ones, but not the other way round.
FROM ubuntu:22.04 AS build
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git gcc libc6-dev xz-utils
# Blood needs Clang 16 or newer, which this system doesn't have.
RUN curl -fsSL --retry 6 --retry-all-errors https://apt.llvm.org/llvm-snapshot.gpg.key -o /etc/apt/trusted.gpg.d/llvm.asc \
    && echo 'deb https://apt.llvm.org/jammy/ llvm-toolchain-jammy-18 main' > /etc/apt/sources.list.d/llvm.list \
    && apt-get update && apt-get install -y --no-install-recommends clang-18 lld-18 \
    && for x in clang clang++ lld ld.lld; do ln -s "../lib/llvm-18/bin/$x" "/usr/bin/$x"; done
ENV BLOOD_VERSION=0.0.21 PATH=/root/.blood/bin:$PATH
RUN curl -fsSL --retry 6 --retry-all-errors https://raw.githubusercontent.com/anomalyco/blood/v${BLOOD_VERSION}/tools/install/install.sh -o /tmp/install.sh && sh /tmp/install.sh --version ${BLOOD_VERSION}
WORKDIR /src
COPY . .
RUN blood pkg fetch && blood check && blood lint && blood test && mkdir -p build && blood build traceblood.main --release -o build/traceblood

FROM scratch
COPY --from=build /src/build/traceblood /traceblood
