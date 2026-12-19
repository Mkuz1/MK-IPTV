// Samsung TV (Tizen) glue, loaded before the app: asks the TV for the remote's media and channel keys (Tizen only
// sends arrows, OK and Back to a web app unless it registers the others) and gives the app a way to close itself.
// In a browser (tests, screenshots) it does nothing.
(function () {
  if (!window.tizen) return;
  var keys = ["MediaPlay", "MediaPause", "MediaPlayPause", "MediaStop", "MediaFastForward", "MediaRewind", "ChannelUp", "ChannelDown"];
  try {
    var supported = tizen.tvinputdevice.getSupportedKeys().map(function (k) { return k.name; });
    keys.forEach(function (k) { if (supported.indexOf(k) >= 0) { try { tizen.tvinputdevice.registerKey(k); } catch (e) { /* not on this model */ } } });
  } catch (e) { /* no tvinputdevice: the app still works with arrows, OK and Back */ }
  window.TV_EXIT = function () {
    try { tizen.application.getCurrentApplication().exit(); } catch (e) { window.close(); }
  };
})();
