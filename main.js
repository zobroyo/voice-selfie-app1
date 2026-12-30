(function () {
  "use strict";

  var SECONDS = 5;
  var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  var $ = function (id) { return document.getElementById(id); };
  var video = $("video"), idle = $("idle"), count = $("count"), status = $("status"),
      heard = $("heard"), voiceBtn = $("voiceBtn"), tapBtn = $("tapBtn"),
      print = $("print"), photo = $("photo"), save = $("save"), share = $("share");

  var recognition = null;
  var listening = false;
  var busy = false;   // camera opening or counting down
  var matched = false;
  var failed = false;
  var stream = null;
  var timer = null;
  var photoUrl = "";
  var photoFile = null;

  function say(text) { status.textContent = text; }

  function setBusy(value) {
    busy = value;
    voiceBtn.disabled = value;
    tapBtn.disabled = value;
  }

  function showTapFallback() {
    tapBtn.hidden = false;
  }

  // iOS only lets a page talk after it has spoken once from a tap.
  function primeSpeech() {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    var silent = new SpeechSynthesisUtterance(" ");
    silent.volume = 0;
    window.speechSynthesis.speak(silent);
  }

  function speak(text) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    window.speechSynthesis.cancel();
    var utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    window.speechSynthesis.speak(utterance);
  }

  function isCommand(text) {
    var words = text.toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
    return /\btake my (selfie|selfy|selfies)\b/.test(words);
  }

  function stopCamera() {
    if (stream) stream.getTracks().forEach(function (track) { track.stop(); });
    stream = null;
    video.srcObject = null;
    video.hidden = true;
    count.hidden = true;
    idle.hidden = false;
  }

  function cameraError(error) {
    var name = error && error.name;
    if (name === "NotAllowedError" || name === "SecurityError") {
      return "Camera access is blocked. Allow the camera for this site and try again.";
    }
    if (name === "NotFoundError" || name === "OverconstrainedError") return "No camera was found.";
    if (name === "NotReadableError") return "The camera is being used by another app.";
    return "The camera could not be started.";
  }

  function openCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return Promise.reject(new Error("unsupported"));
    }
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } }
    }).then(function (media) {
      stream = media;
      video.srcObject = media;
      video.hidden = false;
      idle.hidden = true;
      return video.play();
    }).then(function () {
      if (video.videoWidth) return;
      return new Promise(function (resolve) {
        video.addEventListener("loadeddata", resolve, { once: true });
      });
    });
  }

  function takeSelfie() {
    if (busy) return;
    setBusy(true);
    print.hidden = true;
    say("Starting the camera…");

    openCamera().then(function () {
      var left = SECONDS;
      speak("Taking your selfie in 5 seconds");
      say("Taking your selfie in 5 seconds");
      count.textContent = left;
      count.hidden = false;
      timer = setInterval(function () {
        left -= 1;
        if (left > 0) {
          count.textContent = left;
          return;
        }
        clearInterval(timer);
        snap();
      }, 1000);
    }).catch(function (error) {
      stopCamera();
      setBusy(false);
      say(cameraError(error));
    });
  }

  function snap() {
    var canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    if (!canvas.width || !canvas.height) {
      stopCamera();
      setBusy(false);
      say("The camera gave no picture. Please try again.");
      return;
    }
    canvas.getContext("2d").drawImage(video, 0, 0);
    stopCamera();

    canvas.toBlob(function (blob) {
      setBusy(false);
      if (!blob) {
        say("The photo could not be created. Please try again.");
        return;
      }
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      photoUrl = URL.createObjectURL(blob);
      photo.src = photoUrl;
      save.href = photoUrl;
      print.hidden = false;
      say("Done. Your selfie is downloading. If it did not, tap Save photo.");

      photoFile = null;
      if (window.File && navigator.canShare) {
        var file = new File([blob], "myselfie.png", { type: "image/png" });
        if (navigator.canShare({ files: [file] })) photoFile = file;
      }
      share.hidden = !photoFile;

      save.click();
      print.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, "image/png");
  }

  share.addEventListener("click", function () {
    navigator.share({ files: [photoFile] }).catch(function () { /* cancelled */ });
  });

  tapBtn.addEventListener("click", function () {
    primeSpeech();
    if (listening) {
      matched = true;
      recognition.abort();
    }
    takeSelfie();
  });

  if (!Recognition) {
    voiceBtn.hidden = true;
    tapBtn.classList.add("primary");
    showTapFallback();
    say("Voice commands are not supported in this browser. Tap Take selfie instead.");
    return;
  }

  recognition = new Recognition();
  recognition.lang = "en-US";
  recognition.interimResults = false;
  recognition.maxAlternatives = 3;

  recognition.onresult = function (event) {
    var result = event.results[event.resultIndex || 0];
    var command = false;
    for (var i = 0; i < result.length; i++) {
      if (isCommand(result[i].transcript)) command = true;
    }
    heard.textContent = result[0].transcript;
    matched = true;
    recognition.stop();
    if (command) takeSelfie();
    else say("That was not the command. Press Start and say “take my selfie”.");
  };

  recognition.onerror = function (event) {
    if (event.error === "aborted") return;
    failed = true;
    if (event.error === "no-speech") {
      say("I did not hear anything. Press Start and try again.");
      return;
    }
    showTapFallback();
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      say("Voice recognition is blocked or unavailable. Tap Take selfie instead.");
    } else if (event.error === "audio-capture") {
      say("No microphone was found. Tap Take selfie instead.");
    } else {
      say("Voice recognition did not work. Try again, or tap Take selfie.");
    }
  };

  recognition.onend = function () {
    listening = false;
    voiceBtn.textContent = "Start";
    if (!matched && !failed && !busy) say("I did not catch that. Press Start and try again.");
  };

  voiceBtn.addEventListener("click", function () {
    if (busy) return;
    if (listening) {
      matched = true;
      recognition.abort();
      say("Stopped listening.");
      return;
    }
    primeSpeech();
    matched = false;
    failed = false;
    heard.textContent = "–";
    try {
      recognition.start();
    } catch (error) {
      showTapFallback();
      say("Voice recognition could not start. Tap Take selfie instead.");
      return;
    }
    listening = true;
    voiceBtn.textContent = "Stop listening";
    say("Listening… say “take my selfie”.");
  });

  window.addEventListener("pagehide", function () {
    clearInterval(timer);
    if (listening) recognition.abort();
    stopCamera();
    setBusy(false);
  });
})();
