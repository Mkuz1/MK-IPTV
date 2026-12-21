#!/bin/bash
# Signs dist/ into out/MKIPTVtv01.MKIPTV_<version>.wgt with Tizen Studio's CLI and the MK Apps Samsung TV author certificate
# (security profile "mkapps"; the certificate and its password are kept with the other signing keys in ~/keys,
# never in the repo). Every update must be signed with the same certificate. Build dist/ first (README.md).
set -e
cd "$(dirname "$0")"
TIZEN=${TIZEN:-$HOME/tizen-studio/tools/ide/bin/tizen}
VERSION=$(sed -n 's/.*<widget[^>]* version="\([^"]*\)".*/\1/p' dist/config.xml)
[ -n "$VERSION" ] || { echo "build dist/ first"; exit 1; }
rm -f dist/*.wgt
"$TIZEN" package -t wgt -s "${TIZEN_PROFILE:-mkapps}" -- "$PWD/dist"
mkdir -p out
mv dist/*.wgt "out/MKIPTVtv01.MKIPTV_$VERSION.wgt"
ls -l "out/MKIPTVtv01.MKIPTV_$VERSION.wgt"
