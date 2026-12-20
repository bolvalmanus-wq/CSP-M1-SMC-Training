# CSP Companion — Android App Launcher

This Android Studio project lists launchable apps visible to Android's package manager and opens a selected app. It can request adjacent/split-screen launch, but Android/OEM policy decides whether that request is honored.

## Important platform limit
A normal Android app cannot embed an arbitrary third-party app's Activity inside a Mises userscript/DOM panel or resize it as a web element. This companion opens apps as separate Android windows. For devices that do not support split-screen for a particular app, it falls back to normal launch.

## Build
1. Open the `android-companion` folder in Android Studio (Giraffe or newer).
2. Let Gradle sync and install Android SDK Platform 35 if prompted.
3. Connect the Android phone with USB debugging enabled.
4. Select the app configuration and Run.

## App visibility
The manifest declares `QUERY_ALL_PACKAGES` to show launchable installed apps. Android/Google Play distribution may require a permitted core use case and a declaration. For private sideloading, Android still applies device and OS restrictions.

## Mises integration
This is a standalone app launcher, not a webview overlay. It does not read or control Mises tabs or userscripts. Use Android split-screen/multi-window to keep the selected app beside Mises when supported.
