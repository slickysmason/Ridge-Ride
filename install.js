'use strict';

{
  const button = document.getElementById('install-app');
  const installer = document.getElementById('install-android');
  const help = document.getElementById('install-help');
  const status = document.getElementById('install-status');
  const standalone = matchMedia('(display-mode: standalone)');
  const ua = navigator.userAgent, touch = navigator.maxTouchPoints > 0;
  // Android tablets open sites in "desktop mode" by default, which hides the word Android from
  // the browser's ID: a touch screen on Linux (not a Chromebook) is still Android.
  const android = navigator.userAgentData?.platform === 'Android' || /\bAndroid\b/.test(ua) ||
    (touch && /\bLinux\b/.test(ua) && !/CrOS/.test(ua));
  // iPads in desktop mode report themselves as a Mac with a touch screen.
  const apple = /iPad|iPhone|iPod/.test(ua) || (touch && /Macintosh/.test(ua));
  // Only the real Android app (an Android web view, "; wv)" in its ID) counts as being in the app;
  // the same address opened in Chrome still gets the Install button.
  // The packaged Ridge Ride app (Capacitor, see app/) sets window.RidgeNative before this runs.
  const nativeApp = Boolean(window.RidgeNative);
  const inAndroidApp = nativeApp || new URLSearchParams(location.search).get('android-app') === '1' && /; wv\)/.test(navigator.userAgent);
  const webInstall = typeof navigator.install === 'function';
  const hosted = isSecureContext && /^(https?):$/.test(location.protocol) && window === window.top;
  let promptEvent = null;
  let installed = false;

  function syncButton() {
    const canInstall = webInstall || Boolean(promptEvent);
    const inApp = installed || standalone.matches || inAndroidApp;
    // iPhone and iPad can't show an install prompt, so the button opens the steps instead.
    button.hidden = !hosted || inApp || android || !(canInstall || apple);
    // The Android app download works from anywhere (even if Spacefast shows the site inside a
    // frame), so it's offered on every Android device that isn't already running the app.
    installer.hidden = inApp || !android;
  }

  // The packaged app already carries every file, so it skips the offline cache (service worker).
  if (hosted && !nativeApp && navigator.serviceWorker) {
    // updateViaCache:'none' makes the phone check for a new sw.js every launch instead of
    // trusting its HTTP cache, so a fresh Spacefast upload is picked up right away.
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      .then(registration => registration.update())
      .catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    promptEvent = event;
    if (help.open) help.close();
    syncButton();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    promptEvent = null;
    syncButton();
  });
  standalone.addEventListener('change', syncButton);

  function showStatus(message) {
    status.textContent = message;
    if (!help.open) help.showModal();
  }

  button.addEventListener('click', async () => {
    if (!webInstall && !promptEvent) {
      if (apple) showStatus(/CriOS/.test(ua)
        ? 'In Chrome: tap the Share button (the square with the arrow, at the top right), then “Add to Home Screen”.'
        : 'In Safari: tap the Share button (the square with the arrow), then “Add to Home Screen”.');
      return;
    }
    button.disabled = true;
    try {
      if (webInstall) {
        await navigator.install();
        installed = true;
      } else {
        const prompt = promptEvent;
        promptEvent = null;
        await prompt.prompt();
        if ((await prompt.userChoice).outcome === 'accepted') installed = true;
      }
    } catch (error) {
      if (error.name !== 'AbortError') {
        showStatus('Chrome could not open the install prompt in this tab. Open Ridge Ride directly in a regular Chrome tab and try again.');
      }
    } finally {
      button.disabled = false;
      syncButton();
    }
  });

  syncButton();
  // Shown on the build line so we can see what this device was detected as.
  const label = document.getElementById('build-label');
  if (label) label.textContent += ' · ' + (inAndroidApp ? 'app' : standalone.matches ? 'installed' : android ? 'android' : apple ? 'apple' : 'desktop') +
    (hosted ? '' : ' · framed');
}
