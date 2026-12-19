# Android APK size

Release builds retain the complete offline Quran and worldwide city catalogue.
The original 0.4.8 test APK was 182,493,745 bytes (174.04 MiB).

The published 0.4.5 and 0.4.6 APKs were 152,052,133 and 152,057,493 bytes (about 145.01 MiB). Against those commonly installed versions, the 0.5.0 ARM64 APK is 34.1% smaller and the universal APK is 30.1% smaller.

## Current Android APK build

`npm run apk:android` generates temporary assets under `assets/packed/`. Metro uses these assets only for that Android build. Regular exports, direct Gradle builds without the packing step and the Swift port use the pinned source assets. The generated files stay out of Git.

- The 604 Quran pages total 55,121,530 bytes with Node 22.23.5, down from 70,340,492. Within each page the encoder stores repeated SVG path coordinates as references to earlier runs plus exact signed differences. Each page remains a separate Zstandard frame. The two closing sheets retain their original frames.
- The packer verifies the source frame hash and the SHA-256 of every restored SVG. If a path cannot be serialized byte for byte or the packed page would be larger, it keeps the original frame. Node builds without a Zstandard encoder also keep the original frames.
- The offline database retains every field of all 224,763 cities. It occupies 18,309,120 bytes before ZIP compression, down from 28,471,296. The first city lookup recreates the country and coordinate indexes locally before enabling read-only queries. SQLite skips existing indexes, including after upgrades. Allow extra time and disk space on first use. These savings refer to the APK download.

### Local Android test builds on 19 December 2026

The universal APK went from 113,045,884 to 92,299,662 bytes, an 18.4% reduction with both architectures retained. The ARM64 phone APK is 85,085,841 bytes and the x86_64 APK is 85,361,116 bytes. The ARM64 package contains 12,781,295 compressed bytes of native libraries, DEX and JavaScript alone.

All three APKs passed the offline content audit and ZIP alignment checks. Their signing certificate and native libraries matched the previous local test build. Their Hermes bundles were identical to each other. First-use indexing and page restoration were checked on the development host. Physical-device performance and native iOS behavior were not tested for this change.

## Earlier optimizations

- Package each of the 604 pinned original SVG pages in an independent Zstandard frame instead of gzip. The assets shrink from 95,248,101 to 70,340,492 bytes. Decoding is pure JavaScript and preserves the exact original bytes, paths and verse polygons; every page is checked against its original SHA-256.
- Enable R8 code and resource shrinking with the optimizing Android rules. Keep the Rust JNI class/method names and all six dynamically resolved Adhan sound resources explicitly.
- Compress the packaged Hermes bundle and native libraries. Android extracts native libraries at installation; the download savings do not imply the same reduction in installed native-library size.
- Package full OGG Adhan recordings on Android and the six 29-second WAV excerpts on iOS. Sound filenames, saved notification channel IDs and source recordings are unchanged.
- Import Ionicons directly, avoiding the other icon families/fonts.
- Build separate ARM64 and x86_64 APKs, plus a universal APK containing both supported Rust ABIs. The universal APK is built with splits disabled so React Native applies its ABI filters; unsupported 32-bit ABIs are excluded.

## Reproduce

Use the JDK, Android SDK and NDK documented in the README with the latest Node 22 release.

```sh
npm run check
npm run export:mobile
npm run apk:android
python3 scripts/apk-size.py dist/android/app-arm64-v8a-release.apk
```

`apk:android` checks each APK after resource shrinking. The audit decodes the bundled pages with the app's reader, verifies the original artwork hashes and both closing sheets, compares every city row with the source database, checks all 12 OGG recordings and verifies a Rust library for each ABI. The output APKs in `dist/android/` use the local test signing identity.

## Measured artifacts (14 October 2026)

- ARM64 phone APK: **100,187,037 bytes / 95.55 MiB**, **45.1% smaller**.
- x86_64 APK: **100,293,846 bytes / 95.65 MiB**, **45.0% smaller**.
- Universal ARM64 + x86_64 APK: **106,218,854 bytes / 101.30 MiB**, **41.8% smaller**.

### Historical validation and limits

`npm run check` passes TypeScript, localization, 129 JavaScript tests, Rust formatting/Clippy and 14 Rust tests. The application decoder restores every original SVG checksum and the original verse-index checksum. Android and iOS JavaScript/asset exports pass. Native Android release builds pass for both architectures. Packaging audits verify all 604 packed pages and six source-identical OGG recordings, with no iOS WAVs or unsupported ABIs. Every packaged native library matches the original build and retains 16 KB ELF LOAD alignment; APK ZIP alignment and the unchanged signing certificate are verified.

On an isolated API 36 x86_64 emulator, the smaller APK installs over the existing 0.4.8 app without clearing storage. All five saved books/location/app/audio records survive unchanged. Three cold starts pass with an empty crash log. The saved phone Home opt-out opens Adhan with native Rust prayer calculations and countdowns. With Wi-Fi and mobile data disabled, the saved Quran book opens at page 10; decoded verse polygons and labels appear in the native hierarchy, and swipes advance to page 11 and return to page 10. The ATD emulator screenshots are black, so these checks establish behavior and accessibility structure, not a visual review.

Linux iOS prebuild verifies six exact WAV excerpts, no Android OGGs and no APNs entitlement. Native iOS compilation/runtime, physical ARM64-device behavior, compass/GPS accuracy and physical notification delivery/sound remain unverified. No Quran artwork or recording was rasterized, rounded, truncated, transcoded or removed.

For version 0.5.0, direct upgrades from the commonly installed 0.4.5 and 0.4.6 releases also pass with all six books, existing preferences/location and seven source-hosted cached Sudais recordings retained. Offline reader and native cached playback checks pass. See [0.5.0 release notes](RELEASE-0.5.0.md).
