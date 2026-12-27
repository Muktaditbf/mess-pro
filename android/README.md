# Mess Pro for Android

A small app that opens https://mess-pro-app.vercel.app full screen in the phone's Chrome. The website updates by
itself; a new APK is only needed when something in this folder changes.

## Make a new APK

1. Add 1 to `versionCode` in `app/build.gradle.kts` (and change `versionName`).
2. With JDK 21, Gradle 9.9 and the Android SDK installed:
   `MESSPRO_KEY_PROPERTIES=/path/to/key.properties gradle assembleRelease`
3. Rename `app/build/outputs/apk/release/app-release.apk` to `mess-pro.apk` and attach it to a new GitHub release.
   The download page always points to the latest release.

`key.properties` (storeFile, storePassword, keyAlias, keyPassword) and the key are never committed. Phones only accept
updates signed with the same key, and its fingerprint must match `public/.well-known/assetlinks.json`.

Running your own copy? Change `applicationId`, the site address in `strings.xml`, and the fingerprint.
