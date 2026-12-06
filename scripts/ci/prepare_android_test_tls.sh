#!/usr/bin/env bash
set -euo pipefail
repo_root="$(git rev-parse --show-toplevel)"
private_dir="$RUNNER_TEMP/vyde-test-tls"
public_dir="$repo_root/artifacts/vyde/modules/vyde-media/android/src/androidTest/res/raw"
mkdir -p "$private_dir" "$public_dir"
umask 077
openssl req -x509 -newkey rsa:2048 -nodes -days 2 \
  -keyout "$private_dir/server.key" -out "$private_dir/server.crt" \
  -subj '/CN=10.0.2.2' -addext 'subjectAltName=IP:10.0.2.2' \
  -addext 'basicConstraints=critical,CA:TRUE' -addext 'extendedKeyUsage=serverAuth'
cp "$private_dir/server.crt" "$public_dir/vyde_test_ca.crt"
