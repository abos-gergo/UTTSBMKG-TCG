# Stage 1: Compile Rust SpacetimeDB module to wasm32
FROM rust:1-bookworm AS builder
WORKDIR /app

RUN rustup target add wasm32-unknown-unknown

COPY Cargo.toml Cargo.lock* ./
COPY src ./src
RUN cargo build --release --target wasm32-unknown-unknown

# Stage 2: Publish pre-built .wasm to the running SpacetimeDB container
FROM clockworklabs/spacetime:latest
USER root
WORKDIR /module

COPY --from=builder /app/target/wasm32-unknown-unknown/release/uttsbmkg_tcg_server.wasm /module/uttsbmkg_tcg_server.wasm
COPY publish.sh /module/publish.sh
RUN chmod +x /module/publish.sh && chown -R spacetime:spacetime /module

USER spacetime
ENTRYPOINT ["/module/publish.sh"]
