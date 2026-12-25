# expo-updates (Android): an app upgrade leaves the previous binary's `android_res` path on an unchanged asset

A blank Expo app (`npx create-expo-app@latest --template blank`) plus `expo-updates`, `expo-asset` and one font file.

It reproduces the fault described in [expo/expo#54134](https://github.com/expo/expo/issues/54134) and
[expo/expo#52385](https://github.com/expo/expo/issues/52385), which
[expo/expo#52246](https://github.com/expo/expo/pull/52246) proposes to fix.

## The two binaries

| Tag | The asset | Its Android resource |
| --- | --- | --- |
| `binary-a` | `assets/a/sample.ttf` | `raw/assets_a_sample` |
| `binary-b` | `assets/b/sample.ttf`, the same bytes | `raw/assets_b_sample` |

Moving the file stands in for anything that renames an embedded resource without changing its content. In real apps
that is usually a dependency change: the resource name of an asset in `node_modules` is built from its path, which
with pnpm carries package versions, and which with npm changes when a package is installed at a different depth.

The only differences between the two tags are the file's folder, the `require()` path in `App.js` and the screen's
title. The asset's hash, which expo-updates uses as its key, is `ca4b48e04dc1ce10bfbddb262c8b835f` in both.

## Steps

Android only, release builds, npm. Use an emulator or a phone with no app called `com.example.staleassetpath` on it.
No update server is involved: `updates.url` is a placeholder and `checkAutomatically` is `NEVER`.

```sh
npm install

# Binary A
git checkout binary-a
npx expo prebuild -p android
(cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a)
adb install -r android/app/build/outputs/apk/release/app-release.apk
adb shell am start -n com.example.staleassetpath/.MainActivity
```

(Change or drop `-PreactNativeArchitectures` for a device that is not arm64.)

The screen shows `BINARY A` and `asset.uri at startup: file:///android_res/raw/assets_a_sample.ttf`.
Do not press the button. Close the app.

```sh
# Binary B, installed over A so the app keeps its data
git checkout binary-b
rm -rf android/app/build
(cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a)
adb install -r android/app/build/outputs/apk/release/app-release.apk
adb shell am start -n com.example.staleassetpath/.MainActivity
```

Press **asset.downloadAsync()**.

`rm -rf android/app/build` matters. Without it the second build still packages binary A's `raw/assets_a_sample`
beside the new resource, the old path resolves, and the fault is hidden. To check a build:

```sh
aapt2 dump resources android/app/build/outputs/apk/release/app-release.apk | grep "raw/assets"
unzip -p android/app/build/outputs/apk/release/app-release.apk assets/app.manifest
```

Binary B must list `raw/assets_b_sample` only, and its `app.manifest` must give `"resourcesFilename":"assets_b_sample"`.

## Expected

`BINARY B`, `asset.uri at startup: file:///android_res/raw/assets_b_sample.ttf`, and the button gives `OK`.

This is what a fresh install of binary B does (`adb uninstall com.example.staleassetpath`, then install and open it).

## Actual

Seen on 25 December 2026 with expo 58.1.5, expo-updates 58.0.25, expo-asset 58.0.21 and react-native 0.88.2, on an
Android 16 emulator (arm64, Google APIs image).

- The screen shows `BINARY B` and `asset.uri at startup: file:///android_res/raw/assets_a_sample.ttf`. That is
  binary A's resource. Binary B does not contain it.
- The button gives:

  ```
  FAILED
  Call to function 'ExpoAsset.downloadAsync' has been rejected.
  → Caused by: Unable to download asset from url: file:///android_res/raw/assets_a_sample.ttf
  ```

- It is the same on every later launch. The screen, after the button is pressed:

  <img src="docs/binary-b-after-upgrade.png" width="270" alt="Binary B after the upgrade: asset.uri at startup is binary A's path, and the result is FAILED, Unable to download asset from url">

- The database (`adb root`, then pull `/data/data/com.example.staleassetpath/databases/updates.db` and its `-wal`
  file) has one row for the asset. It is linked to both embedded updates and still holds binary A's path (the
  update ids are made at build time, so yours will differ):

  ```
  sqlite> select id, key, relative_path from assets;
  1|ca4b48e04dc1ce10bfbddb262c8b835f|file:///android_res/raw/assets_a_sample.ttf
  2|bundle-a181acd8-f7e5-425a-a6de-16a81bb99c49|file:///android_asset/index.android.bundle.js
  3|bundle-f69c46dd-db8c-4da9-a2d6-16b898e10b88|file:///android_asset/index.android.bundle.js
  sqlite> select hex(update_id), asset_id from updates_assets;
  A181ACD8F7E5425AA6DE16A81BB99C49|1
  A181ACD8F7E5425AA6DE16A81BB99C49|2
  F69C46DDDB8C4DA9A2D616B898E10B88|3
  F69C46DDDB8C4DA9A2D616B898E10B88|1
  ```

  After a fresh install of binary B the same row reads `file:///android_res/raw/assets_b_sample.ttf`.

## Why real apps see it late

Repeat the steps, but press the button in binary A before upgrading. expo-asset then has a copy of the file in the
app's cache folder (`cache/ExponentAsset-<hash>.ttf`), and it serves that copy without looking at the stale path:

1. Binary A, button pressed: `OK`.
2. Binary B installed over it: `asset.uri at startup` is binary A's path, yet the button gives `OK`, from the cached copy.
3. Empty the app's cache (Settings, Apps, the app, Storage, Clear cache, or `adb shell pm trim-caches 999G`, which is
   what Android does by itself when storage runs low) and open the app again: the button gives `FAILED`, as above.

So an upgraded app keeps working for a while, then loses every asset of this kind at once. With `@expo/vector-icons`
that means blank icons and no visible error.

## Where it goes wrong

`expo-updates` 58.0.25, Android. On `main` at `01bd5f1a1`, `AssetDao.kt` and `EmbeddedLoader.kt` are identical to
58.0.25, and `Loader.kt` and `DatabaseLauncher.kt` make the same calls.

- `loader/EmbeddedLoader.kt`, `loadAsset`: with `EX_UPDATES_COPY_EMBEDDED_ASSETS` off (the default) it sets
  `assetEntity.relativePath` to the new binary's resource path, in memory, and reports the asset as new.
- `loader/Loader.kt` then calls `assetDao().insertAssets(finishedAssetList, …)`.
- `db/dao/AssetDao.kt`, `insertAssets`: a row with this key exists, so `addExistingAssetToUpdate` links that row to
  the new update and returns. The new `relative_path` is never written.
- `launcher/DatabaseLauncher.kt` gives JS the row's `file:///android_res/…` path without checking that the resource
  exists.

## The sample file

`sample.ttf` is `Feather.ttf` from `@expo/vector-icons` (Feather icons, MIT licence). Nothing here draws with it.
Only this one file was tried.
